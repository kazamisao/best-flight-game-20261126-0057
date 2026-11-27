[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/kazamisao/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/kazamisao/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

# Pos Punggung Awan — a STOL cargo courier flight game

A mountain courier game about precision landings. You fly a loaded STOL
plane from Pangkalan Awan, the ridge base, to short strips on neighbouring
peaks — medicine to Puncak Kabut, a heavy load to Lembah Pinus, a fragile
one to Tebing Amber. The flying is arcade-simple; the landing is the game:
touch down on the strip, inside the speed window for your load, wings
level, nose aligned, and gently enough that the cargo — and the landing
gear — survive. Thread the marked gap between the north-west peaks for a
bonus on the way.

Everything runs from one static page: three.js for the world, a small
hand-rolled flight model for the plane, and no build step. The same
flight model runs headless in the test suite, where an autopilot flies
every mission end to end and lands it — proof each delivery is
completable with fair physics.

## Play it

Serve the `game/` folder with any static server and open `index.html`,
or run the hand-in program once and serve the copy it writes:

    MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/game + out/dossier.json
    # then serve out/game/

Controls: **W / S** throttle up/down (Shift / Ctrl work too), **arrow
keys** pitch and bank, **Space** cuts the throttle on the ground,
**R** retries a mission, **M** returns to the menu. The menu cards and
the HUD print the exact landing numbers for the load you are carrying —
stall speed, touchdown window, sink limit — so a bad landing always has
a readable cause.

## The missions

- **Obat ke Puncak Kabut** — 120 kg of medicine, a timed run to the
  cloud-peak strip.
- **Muatan Berat ke Lembah Pinus** — a heavy load: higher stall, longer
  roll, longer strip.
- **Muatan Rapuh ke Tebing Amber** — a fragile load: the sink-rate limit
  at touchdown is the whole mission.

Free flight with any cargo type is on the menu too.

## Layout

- `main.ts` — the hand-in program (Node 22, standard library only):
  copies `game/` and `screenshots/` to the output directory and writes
  `dossier.json` with the vendored make.fun library.
- `game/` — the game itself (`index.html` + `src/` modules + vendored
  three.js). `src/flight_model.js` is pure logic and runs in Node too.
- `tests/` — `node --test tests/*.test.mjs`: flight-model units,
  terrain checks, cargo/mission rules, and the end-to-end autopilot
  flights.
- `screenshots/` — four deterministic renders (`game/src/shots.js`
  freezes exact states via `?shot=...`).

## License

MIT — see `LICENSE`.
