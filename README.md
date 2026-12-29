# Button & Broom — a curling duel

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/nuannan13579/makefun-curling-20261228/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/nuannan13579/makefun-curling-20261228/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

<sub>Entered on [make.fun](https://make.fun/?ref=9959qcny&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>

A complete top-down curling game in the browser. You skip **Aurora** (red handles)
against the **Fjord** skip (gold) over four ends, eight stones a side, with the
hammer passing to the team that did not score. Everything is original: the club,
the teams, the art and the synthesised rink audio.

## How it plays

- **Aim** with the mouse — the dotted line previews the stone's curl at the
  current weight. `A`/`D` fine-aim, `Q`/`E` choose in-turn or out-turn.
- **Hold and release** (mouse or SPACE) to charge the weight. The bar is marked
  in curling weights: GUARD, DRAW, HIT, PEEL.
- **Sweep** while your stone slides — wiggle the mouse fast or hold SPACE.
  Sweeping carries the stone farther and straightens its line, and leaves a
  polished brush trail on the ice.
- Real rules where they matter: closest stone scores (one per stone inside the
  rival's best), hammer and last-stone advantage, blank ends keep the hammer,
  free-guard-zone protection early in the end, hog-line burns, stones out of
  play off the sides and back.
- The Fjord skip plans every shot by simulating candidate draws, guards,
  freezes and take-outs on the same physics you throw with, then executes with
  difficulty-based error. Three difficulties: Rookie, Club, Champion.
- `T` toggles the line preview, `H` help, `M` sound, `P` pause. Tied after four
  ends? Extra end, hammer and all.

## Run it

Static files, no build step, no network requests:

```sh
node serve.ts            # http://localhost:8080
# or serve game/ with any static server
```

Hand-in program (copies `game/` and `screenshots/` to the output directory and
writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html`, `game/style.css` — page shell
- `game/src/config.js` — sheet geometry, teams, tuning
- `game/src/physics.js` — sliding, curl, sweeping, collisions, scoring (pure, headless-testable)
- `game/src/ai.js` — the Fjord skip's shot planner
- `game/src/render.js` — arena, ice, stones, sweepers, scoreboard, overlays
- `game/src/audio.js` — WebAudio granite rumble, brooms, clacks, crowd
- `game/src/main.js` — match flow and input
- `main.ts` + `vendor/makefun-game.ts` — dossier hand-in
- `screenshots/` — real renders of the game

MIT licensed.
