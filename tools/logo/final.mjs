// Det, der bygges til spillet lige nu.
import { krop, oejne, ordV } from './k10.mjs';
import { saet } from './bogstaver.mjs';
import { lilleKrabbe } from './lille2.mjs';
export const tegning = () => ({
  krabbe: krop(),
  oejne: oejne(),
  ordV: ordV(),
  ord: saet('CRAB PARK').L.map((q) => q.d),
  lille: lilleKrabbe(),
});
