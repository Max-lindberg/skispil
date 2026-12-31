import { BufferAttribute, BufferGeometry, Camera, Mesh, Scene } from 'three';

/**
 * Pas, der dækker hele billedet: stoffets regnestykker, skygge i kroge, luften, udjævningen, gløden. Der er omkring 30 af dem i hvert billede.
 * three's render() leder scenen igennem, sorterer, regner matricer og sætter lys op for hvert eneste af dem, og det kostede processoren mere end selve tegnekaldet.
 * renderBufferDirect springer det over, men den virker kun, mens en render() er i gang. Derfor pakkes en stribe pas ind i en tom én (`samlet`). Det tegnede er det samme.
 */
const kam = new Camera(),
  tom = new Scene(),
  scene = new Scene(),
  trekant = new BufferGeometry();
trekant.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const flade = new Mesh(trekant);
flade.frustumCulled = false;
scene.add(flade);
let inde = false, // er den tomme render() i gang?
  kendt = null, // three's egne noter fra dengang, grafikkortet fik trekanten. De laves om, hvis kortet har været væk, og så skal den sendes igen
  sidst = null;

/** Kører f, så alle dens pas går den korte vej. */
export function samlet(r, f) {
  if (inde) return f();
  const auto = r.autoClear;
  let fejl = null;
  r.autoClear = false; // den tomme må ikke rydde det billede, der er sat
  tom.onAfterRender = () => {
    r.autoClear = auto;
    inde = true;
    try {
      f();
    } catch (e) {
      fejl = e; // three skal nå at rydde op efter sig, før fejlen går videre
    }
    inde = false;
  };
  r.render(tom, kam);
  r.autoClear = auto;
  if (fejl) throw fejl;
}

/** Tegner materialet m over hele målet `til` (lag = laget i et rumligt mål). */
export function tegnPas(r, m, til, lag = 0) {
  r.setRenderTarget(til, lag);
  // three laver selv de mindre udgaver af et billede bagefter, men kun i render()
  if (!inde || kendt !== r.properties || til?.texture.generateMipmaps) {
    flade.material = m;
    r.render(scene, kam);
    kendt = r.properties;
    return;
  }
  if (r.autoClear) r.clear();
  if (m === sidst) m.uniformsNeedUpdate = true; // samme materiale to gange i træk: ellers sendes de nye værdier ikke
  sidst = m;
  r.renderBufferDirect(kam, null, trekant, m, flade, null);
}

/**
 * three deler pladserne til billeder ud i den rækkefølge, de står i shaderen. Så fik det samme skyggekort en ny plads for hvert materiale og skulle sættes på igen, over hundrede gange pr. billede.
 * Her kommer de fælles først i alle materialer og beholder deres plads. M = materialerne, der er oversat.
 */
const FAELLES = ['uSkF', 'uSkN', 'uSkR', 'uLHim', 'envMap', 'dfgLUT', 'tLaRum', 'tLaFelt', 'uSkFast', 'uSnow'],
  rang = (u) => (FAELLES.includes(u.id) ? FAELLES.indexOf(u.id) : FAELLES.length);
export function fastePladser(r, M) {
  for (const p of r.info.programs) p.getUniforms().seq.sort((a, b) => rang(a) - rang(b));
  for (const m of M) r.properties.get(m).uniformsList = null; // den gamle rækkefølge
}
