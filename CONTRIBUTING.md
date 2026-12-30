# Contributing to Crab Park

Crab Park is ours, so you don't need to ask first. Small fixes, big ideas and half-finished experiments are all welcome. If you plan something large, open an [issue](https://github.com/Max-lindberg/skispil/issues) before you start, so two people don't build the same thing.

You can write in English or Danish.

## Get going

1. Fork the repo and clone your fork.
2. Run `npm install` and `npm start`. You need [Node](https://nodejs.org) 22.12 or newer.
3. Make your change on a new branch.
4. Run `npm run format`, and the tests that fit your change (see below).
5. Open a pull request. Say what is different when you play, and add a clip or a screenshot if it can be seen.

GitHub builds the game, starts it in Chrome and runs the physics tests on every pull request. The first time you contribute, the checks wait until a maintainer approves them. You will also find the built game under the checks as `crab-park`: download it, open `index.html`, and you are playing your version.

Once a pull request is merged, it goes live on https://max-lindberg.github.io/skispil/ within a few minutes.

## Good places to start

- **Outfits:** `OUTFITS` in [`src/render/looks.js`](src/render/looks.js). An outfit is just a set of numbers and colours.
- **Maps, jumps and rails:** [`src/core/baner.js`](src/core/baner.js). `node tools/linje.mjs` works out the speed down a whole map in a second.
- **Film looks:** `EGNE` in [`src/render/post.js`](src/render/post.js). Write the shader in the game first (Menu → Sound & graphics → Custom shader), then move it here.
- **Phones:** tell us which phone you have, and how it runs.
- **A known bug:** with gravity turned far down or up, a few starts from the marker go wrong. See it with `npm run sim -- --gear=ski --kun=mærket`.

## What makes it Crab Park

These are the choices that hold the game together. A change that breaks one of them needs a really good reason.

- **No trick buttons and no animation clips.** Spins and flips come from the speed the body takes off with, and a grab is a hand that reaches the ski.
- **Help must never feel like a pull.** The game may steady you when you are clearly aiming for a rail, but the left stick always wins.
- **Keep it smooth.** At least 60 frames a second in 2560 × 1440. Today an M1 Pro runs it at 104 to 135, and night is the slowest.
- **Everything is computed.** No textures, 3D models or sound files.
- **No servers, accounts or keys.** The whole game is one file that also works offline. Players find each other through public relays and then talk directly, and your own game never waits for them.
- **Everything the player reads is in English.**

## Tests

| Command | What it does | Time |
|---|---|---|
| `npm run sim -- --gear=ski --kun=rails,grabs` | The physics tests whose names begin with those words | seconds to minutes |
| `npm run sim -- --gear=ski` | All physics tests on skis | 5–15 minutes on an M1 Pro |
| `npm run build && npm run smoke` | Starts the finished game in Chrome and rides from every start | half a minute |
| `npm test` | Everything, including frame rate and video export | 20 minutes or more |

The physics tests run anywhere Node runs. The ones in Chrome are made on a Mac, and `npm test` also needs `ffmpeg`. If Chrome is not found, point to it with `CHROME_BIN=/path/to/chrome`.

`KENDT` in the output is a known fault that has not got worse. `FEJL` means something broke.

If you change how the skiing feels, write what you measured before and after. Most files in `tests/sim/` measure one thing, and the first lines say how to use them.

## Reading the code

The simulation in `src/core/` never touches graphics or the DOM. Graphics, sound and replays only read from it, and that is why the same run looks the same in a test, in the game and in a video.

Names and comments are partly in Danish. You are welcome to write yours in English. The words you will meet most:

| Danish | English | | Danish | English |
|---|---|---|---|---|
| rytter | rider | | bane | map |
| kast, vrid | throw, wind-up | | hop, kant | jump, lip |
| greb | grab | | knæk | knuckle |
| styrt | crash | | rør | tube |
| fart | speed | | mærke | marker (or logo) |
| tøj, stof | clothes, fabric | | sne, himmel | snow, sky |
| tryk | pressure (or print) | | prøve, krav | test, requirement |

[`NOTER.md`](NOTER.md) is the long version: how the physics work, and what was tried before.

`src/render/logo.js` and `src/render/cloth-kernel.js` are written by tools, so don't edit them by hand. Change `tools/logo/` or `src/render/cloth.c`, and run the tool again.

Never commit `dist/`. GitHub builds the game itself.

## Whose code is it?

You keep the copyright to what you write. By sending a pull request, you share it under the same license as the rest of the game, [GPL-3.0-or-later](LICENSE). That way nobody can take the game and close it, and it stays ours.

Only send things you made yourself or are allowed to share, and please leave out other brands' logos.
