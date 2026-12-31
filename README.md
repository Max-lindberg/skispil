<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo.svg" alt="Crab Park" width="220">
  </picture>
</p>

<p align="center">
  <b>Freestyle skiing in your browser, where the body has to do the trick.</b><br>
  There are no trick buttons and no animation clips. You wind up, throw at the lip, and land it if you can.
</p>

<p align="center">
  <a href="https://max-lindberg.github.io/skispil/"><b>▶ Play now</b></a> &nbsp;·&nbsp;
  <a href="#controls">Controls</a> &nbsp;·&nbsp;
  <a href="#run-it-yourself">Run it yourself</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="https://max-lindberg.github.io/skispil/">
    <img src="docs/crabpark.webp" alt="A 270 onto a long red tube, then an off-axis backflip with a grab" width="880">
  </a>
</p>

## The game

A whole mountain: 1.5 km from the top to the lodge, with five lines side by side and more than 150 features. Drop in at the top, or open the map and pick any of 33 starts.

- **Pro Line:** nine big jumps with 12-19 metre tables, and rails in between.
- **Medium Line:** mid-size jumps, rollers and jibs.
- **Pro Rail Line:** long rails, kinks and rainbows, and a halfpipe at the end.
- **Medium Rail Line:** boxes and wide tubes, one after the other.
- **Easy Line:** small jumps, wide boxes and a banked slalom.
- **Jib Park:** every line ends here, with a stair set, an S-rail, a doghouse and two hips you can send straight or out over the side.

- **The rider is a real body.** Fourteen parts held together by muscles. How hard you throw your upper body at the lip decides whether it becomes a 180 or a double backflip.
- **Grabs are physical.** The hand has to reach the ski, and it slips off if the pull gets too strong.
- **The skis bend.** Lean out over the noses for a butter, or press your way along a rail.
- **Tuck to flip faster, stretch out to spin faster.** You change your shape, and the rotation follows.
- **Film it afterwards.** Every run can be replayed with your own camera moves and saved as a video.
- **Or let the game cut it.** *Urban film* in the replay turns your run into a street edit: a city at night, a real fisheye right behind you, slow motion, and cuts on the beat. Add your own song if you like. It never leaves your browser.
- **You are not alone.** Everyone who plays is on the same hill, and you can see each other ride. There is no server: the browsers find each other and talk directly, so other players could find your IP address. You can turn it off in the menu.
- **Write together.** Press Enter, or tap the speech bubble on a phone, and everyone online can read it. You can mute people or turn the chat off.
- **Make it yours.** Build a map, put together an outfit, tune the physics or write your own shader inside the game.

| | |
|---|---|
| ![An off-axis flip with a grab at sunset](docs/sunset.webp) | ![The same trick at night under northern lights](docs/night.webp) |
| ![The clothes menu with ready-made outfits](docs/clothes.webp) | ![Crab Park on a phone, played with two thumbs](docs/phone.webp) |

Snow, sky, clothes and sound are all computed while you play. There are no textures, 3D models or sound files in this repo.

## Controls

It plays best with a PS4, PS5 or Xbox controller, but a keyboard or a phone works too.

| | Controller | Keyboard |
|---|---|---|
| Lean and turn. In the air: pick and tweak your grab | Left stick | <kbd>A</kbd> <kbd>D</kbd> <kbd>W</kbd> <kbd>S</kbd> |
| Upper body: wind up and throw | Right stick | Arrow keys |
| Grab with your left / right hand | L2 / R2 | <kbd>Q</kbd> / <kbd>E</kbd> |
| Compress your legs, release to pop | L1 or ✕ | <kbd>Space</kbd> |
| Butter or press: weight on the noses / tails | Left stick forward / back | <kbd>W</kbd> / <kbd>S</kbd> |
| In the air: tuck | Left stick down + right stick up | <kbd>S</kbd> + <kbd>↑</kbd> |
| In the air: stretch out | Left stick up + right stick down | <kbd>W</kbd> + <kbd>↓</kbd> |
| Brake | ○ or R1 | <kbd>Shift</kbd> |
| Try again | △ | <kbd>R</kbd> |
| Set a marker / go back to it | ↓ / ↑ | <kbd>M</kbd> / <kbd>B</kbd> |
| Map: pick where to drop in | Touchpad | <kbd>Tab</kbd> |
| Next / previous start on the line | ← → | <kbd>1</kbd>–<kbd>9</kbd> |
| Camera / look | R3 / in the menu | <kbd>C</kbd> / <kbd>F</kbd> |
| Chat with everyone online | Keyboard | <kbd>Enter</kbd> |
| Replay / menu | Share / Options | <kbd>T</kbd> / <kbd>Esc</kbd> |

**Full screen:** turn it on in the menu under Sound & graphics. <kbd>Esc</kbd> still opens the menu there, and holding it down takes you out of full screen. In Safari a short press does.

**Your first trick:** on the way up the jump, hold the right stick to one side. Just before the lip, throw it to the other side, and you spin. Forward and then back gives a backflip, back and then forward gives a frontflip, and diagonally gives a cork. A small throw gives a small trick.

**On a phone:** hold it sideways. The left thumb steers, the right thumb is your upper body, and the mittens grab. On an iPhone, tap Share and *Add to Home Screen* to play in full screen.

## Run it yourself

You need [Node](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/Max-lindberg/skispil.git
cd skispil
npm install
npm start
```

The game opens on http://127.0.0.1:3400 and reloads when you save a file.

`npm run build` packs everything into `dist/index.html`. That one file is the whole game, about 5 MB, and it opens straight from your disk.

## How it is put together

| Folder | What is in it |
|---|---|
| [`src/core/`](src/core) | The simulation: rider, skis, snow, rails and tricks. No graphics, so it runs the same in Node and in the browser |
| [`src/render/`](src/render) | Snow, sky, clothes, cameras and film looks |
| [`src/ui/`](src/ui) | Menus, HUD, map editor, replay and touch controls |
| [`tests/sim/`](tests/sim) | Robot skiers that throw hundreds of tricks without opening a browser |
| [`tests/`](tests) | The finished game in real Chrome |
| [`tools/`](tools) | Helpers for building maps and drawing the logo |

The physics run 480 steps a second in [Jolt](https://github.com/jrouwe/JoltPhysics.js), and [three.js](https://threejs.org) draws the picture. [`NOTER.md`](NOTER.md) explains why the skiing works the way it does. It is in Danish, like the comments in the code.

## This is ours

Crab Park belongs to everyone who helps build it. Fix a bug, build a rail, design an outfit or make it run better on your phone, and send a pull request. Once it is merged, it goes live on the link everyone plays on.

Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GPL-3.0-or-later](LICENSE), © 2026 Max Lindberg and the Crab Park contributors. You can play it, copy it, change it and share it, as long as your version stays open too.

The packages inside the game keep their own licenses. They are listed in [LICENSES.txt](https://max-lindberg.github.io/skispil/LICENSES.txt) next to the game.

Inspired by Jibbers.
