import { Brug } from './brug.js';
import { Fygesne } from './fygesne.js';
import { Liv } from './liv.js';
import { Luftrum } from './luftrum.js';
import { Skovliv } from './skovliv.js';

/** Bjergets dele i den rækkefølge, de tegnes. */
export const DELE = [
  ['brug', Brug],
  ['luftrum', Luftrum],
  ['skovliv', Skovliv],
  ['fygesne', Fygesne],
  ['liv', Liv],
];
