# best-kart-racer-game-20261222-1600-entry  [![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/gemarizkyu/best-kart-racer-game-20261222-1600-entry/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/gemarizkyu/best-kart-racer-game-20261222-1600-entry/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**EMBERFALL LANTERN GP** — a pseudo-3D kart racer around a lantern-lit
volcano at sunset. Eight karts on the grid, three laps, mystery crates,
drift-boosts, boost pads on the big downhill, confetti mines, seeker
sparks, bubble shields and a magnet bell for comebacks. You start last;
cross the checkered line first to take the Volcano Cup.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No network, no build step, no assets — every kart,
lantern and palm is drawn with canvas shapes and every sound is
synthesised with WebAudio.

- **← → / A D** or mouse — steer
- **↑ / W** — accelerate · **↓ / S** — brake
- **SHIFT** — drift through a bend, release for a boost
  (blue charge = boost, pink = mega boost)
- **SPACE** or click — use the item in your slot
- **P** pause · **M** mute · **R** restart

Items are weighted by position: leaders draw mines and shields, the
back of the pack draws ember boosts, seekers and the magnet bell.
Rivals fight back — they boost, drop mines, raise shields and fire
seekers of their own.

## Run the entry program

```sh
node main.ts
```

This copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the kit's `buildDossier`.

## Source layout

- `game/src/track.js` — the Emberfall circuit: segments, curves, hills,
  lanterns, gates, crate rows, boost pads, minimap outline
- `game/src/karts.js` — the eight racers, rival driving brains,
  rubber-banding, standings
- `game/src/items.js` — mystery-crate item pool, seeker sparks, mines
- `game/src/render.js` — pseudo-3D road projection, vector karts and
  roadside sprites, sunset volcano sky, HUD
- `game/src/audio.js` — synthesised engine and effects (WebAudio)
- `game/src/main.js` — game loop, player physics, drifting, collisions,
  race rules, input

---

<sub>Entered on [make.fun](https://make.fun/?ref=yyra59b6&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
