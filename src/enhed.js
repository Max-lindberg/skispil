/**
 * Hvad sidder spilleren med? Læses én gang, når siden åbnes.
 * Uden for en browser (prøverne i Node) er svaret en computer uden fingre.
 */
const W = globalThis,
  N = W.navigator ?? {},
  er = (q) => !!W.matchMedia?.(q).matches;

/** Telefoner og tablets. En bærbar med touchskærm tæller ikke, for dér er musen det første. */
export const FINGRE = (N.maxTouchPoints ?? 0) > 0 && er('(pointer: coarse)');
export const TELEFON = FINGRE && Math.min(W.screen.width, W.screen.height) < 600;
/** iPhone og iPad. Safari på iPhone har ingen fuldskærm til sider, og på iPad lukker et strøg nedad den igen. Dér lægges spillet på hjemmeskærmen i stedet. */
export const APPLE = FINGRE && 'standalone' in N;
/** Er spillet åbnet fra hjemmeskærmen? Så er der ingen browser omkring det. */
export const HJEMME = APPLE ? N.standalone === true : er('(display-mode: standalone)');
export const KAN_FULD = !APPLE && !!W.document?.fullscreenEnabled;
