import { makeSkeleton } from './pose.js';
import { CORK, alleGreb, loesAlt, pak } from './reach.js';

/**
 * Baggrundstråd: finder alle grebsstillinger på forhånd, så spillet aldrig skal vente på dem midt i et hop.
 * Akserne tages i den rækkefølge, der oftest er brug for: spin, lige luft, flips, corks og så de skæve.
 */
let nu = 0;
onmessage = async ({ data: D }) => {
  const nr = (nu = D.nr),
    rider = {
      ...D,
      stance: { goofy: D.goofy, setback: D.setback },
      sk: makeSkeleton(D.body),
      grabCache: {},
      grabOut: [null, null],
    },
    L = alleGreb(D.gear, D.grabs, D.goofy),
    akser = [2, 0, ...(D.gear === 'board' ? [3, 1, CORK] : [1, CORK, 3]), 4, 5],
    sendt = new Set();
  // én hånd først: begge på én gang er sjældent
  for (const par of [undefined, 1])
    for (const akse of akser)
      for (const g of L) {
        if (g[1].par !== par) continue;
        loesAlt(rider, g, akse);
        const ud = [];
        for (const k in rider.grabCache) if (!sendt.has(k)) (sendt.add(k), ud.push([k, pak(rider.grabCache[k])]));
        postMessage({ nr, ud });
        await new Promise((r) => setTimeout(r));
        if (nu !== nr) return;
      }
  postMessage({ nr, ud: [], slut: true });
};
