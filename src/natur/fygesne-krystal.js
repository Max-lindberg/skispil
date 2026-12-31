import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { SKARPT, SKARPT_U, SKJULT } from '../render/spray-korn.js';
import { SNELYS_GLSL, SNELYS_U } from '../render/spray-lys.js';

/**
 * Diamantstøv: i klar frost svæver der flade iskrystaller i luften. Hver af dem er et spejl på en halv millimeter, der vender sig langsomt, og den kan kun
 * ses i det øjeblik, den sender solen lige i øjet. Så det meste af tiden er der ingenting, og så et glimt. I skygge er de væk.
 */
export function krystaller(n) {
  const g = new InstancedBufferGeometry(),
    s = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) s[i] = Math.random();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('s', new InstancedBufferAttribute(s, 4));
  g.instanceCount = n;
  const m = new Mesh(
    g,
    new ShaderMaterial({
      ...SKARPT,
      uniforms: { ...SNELYS_U, ...SKARPT_U, uW: { value: new Vector3() } },
      vertexShader: `attribute vec4 s; uniform float uT, uPx; uniform vec3 uW, uKV; varying vec2 q; varying vec4 ko;
${SNELYS_GLSL}
${SKJULT}
void main(){
  q = position.xy; gl_Position = vec4(0.0, 0.0, 2.0, 1.0); float f = fract(s.w * 17.0), g = fract(s.w * 71.3);
  // glimtet: krystallen vipper, og kun i en tyvendedel af tiden rammer spejlbilledet øjet
  float a = 0.5 + 0.5 * sin(uT * (2.2 + 5.0 * f) + s.w * 400.0), gl = pow(a, 60.0); if (gl < 0.03) return;
  vec3 B = s.w < 0.3 ? vec3(9.0, 6.0, 9.0) : vec3(30.0, 15.0, 30.0), v = vec3(uW.x * 0.6, -0.12 - 0.15 * g, uW.z * 0.6), P = mod(s.xyz * B + v * uT + 0.2 * sin(uT * 0.5 + s.yzx * 30.0) - cameraPosition, B) - B * 0.5 + cameraPosition;
  vec4 c = viewMatrix * vec4(P, 1.0); float z = -c.z; if (z < 0.5) return; vec4 G = projectionMatrix * c; if (skjult(G, z, 0.0)) return;
  vec3 d = normalize(P - cameraPosition); float co = dot(d, uSun), sol = solEn(P), mod_ = 0.12 + 0.88 * smoothstep(0.1, 0.98, co);
  float m = projectionMatrix[1][1] * uPx / z, hw = clamp(0.0011 * m * (0.6 + g), 0.7, 2.2), ny = min(1.0, 0.0013 * m); vec3 vv = mat3(viewMatrix) * (v - uKV); vec2 w = (vv.xy + c.xy * vv.z / z) * m; float L = length(w), hl = hw + min(L * 0.0012, 9.0); w = L > 1.0 ? w / L : vec2(0.0, 1.0);
  c.xy += (w * position.y * hl + vec2(w.y, -w.x) * position.x * hw) / m; gl_Position = projectionMatrix * c;
  float b = gl * ny * smoothstep(0.5, 1.3, z) * smoothstep(0.5, 0.3, z / B.x) * hw / hl; vec2 la = uLampN > 0 ? lampelys(P, d) * 0.35 : vec2(0.0); if (uLampN > 0) sol *= 0.25;
  // is bryder lyset en anelse, så et glimt kan være lidt rødt eller lidt blåt
  vec3 farve = mix(vec3(1.0), 0.75 + 0.5 * cos(6.283 * (g + vec3(0.0, 0.33, 0.67))), 0.35);
  ko = vec4(farve * (uE * sol * mod_ * 2.6 * uSpids + vec3(1.0, 0.94, 0.84) * (la.x * 1.6 + la.y * 4.0)) * b, b * 0.6);
}`,
      fragmentShader:
        'varying vec2 q; varying vec4 ko; void main(){ float r = dot(q, q); if (r > 1.0) discard; gl_FragColor = ko * (1.0 - r) * (1.0 - r); }',
    }),
  );
  m.frustumCulled = false;
  return m;
}
