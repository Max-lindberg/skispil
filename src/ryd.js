/**
 * Giver hukommelsen fra et stort byggeri tilbage. V8 lader sin egen plads stå så stor, som den blev undervejs, og i en baggrundstråd falder den aldrig igen af sig selv:
 * tråden med tøjet (render/anden-traad.js) holdt på 98 MB og brugte 28. Et lager, der ikke er plads til, får den til at rydde helt op og skrumpe med det samme.
 * Det tager 20 ms, så det er kun til et sted, hvor ingen venter på et billede.
 */
export function ryd() {
  try {
    new ArrayBuffer(2 ** 34);
  } catch {
    // det var meningen
  }
}
