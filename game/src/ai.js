// The Fjord skip: plans a shot by simulating candidate deliveries on the
// real physics and scoring the resulting house, the way a skip reads an end.
// Draws, guards, freezes and take-outs all compete; hammer and stone count
// change what "best" means.

import { SHEET, SPEED, STONE_R } from './config.js';
import {
  cloneStones, distanceToButton, inFreeGuardZone, inHouse,
  makeStone, scoreEnd, simulateThrow,
} from './physics.js';

// Positional value of a settled sheet from `team`'s point of view.
export function evaluateSheet(stones, team, stonesLeft, hasHammer) {
  const foe = 1 - team;
  const result = scoreEnd(stones);
  let value = 0;
  if (result.team === team) value += 2.6 * result.points;
  if (result.team === foe) value -= 2.6 * result.points;
  for (const s of stones) {
    if (!s.active) continue;
    const d = distanceToButton(s);
    let v = 0;
    if (inHouse(s)) v = 1.15 - d * 0.42;                       // shot rock is gold
    else if (inFreeGuardZone(s)) v = 0.34 - Math.abs(s.y) * 0.09; // centre guard
    else if (s.x > SHEET.houseX) v = 0.08;                     // backing / biter cover
    value += s.team === team ? v : -v;
  }
  // A guard in front of your own shot stone is worth extra: it must be peeled.
  const shot = stones.filter(inHouse).sort((a, b) => distanceToButton(a) - distanceToButton(b))[0];
  if (shot) {
    const guarded = stones.some((s) => s.active && s.team === shot.team
      && inFreeGuardZone(s) && Math.abs(s.y - shot.y) < 0.55);
    if (guarded) value += shot.team === team ? 0.55 : -0.55;
  }
  // Last stone advantage: with hammer, a blank end is fine; without, steal.
  if (stonesLeft <= 1 && hasHammer && result.team === -1) value += 0.4;
  return value;
}

function candidateShots(stones, team, thrownCount) {
  const shots = [];
  const add = (kind, aimX, aimY, speed, turn) => shots.push({ kind, aimX, aimY, speed, turn });
  const foes = stones.filter((s) => s.active && s.team !== team);
  const mine = stones.filter((s) => s.active && s.team === team);
  const early = thrownCount < 6;

  // Draws: button, either side of the four-foot, and behind cover.
  for (const turn of [1, -1]) {
    add('draw', SHEET.houseX, 0, SPEED.draw, turn);
    add('draw', SHEET.houseX - 0.55, 0.5 * turn, SPEED.draw - 0.05, turn);
    add('draw', SHEET.houseX + 0.5, -0.45 * turn, SPEED.draw + 0.06, turn);
  }
  // Guards while the end is young.
  if (early) {
    for (const y of [0, 0.55, -0.55]) {
      add('guard', 16.3, y, SPEED.guard, y >= 0 ? -1 : 1);
      add('guard', 17.0, y * 0.7, SPEED.guard + 0.05, y >= 0 ? -1 : 1);
    }
  }
  // Take-outs and hit-and-rolls on every opposing stone that matters,
  // plus a soft freeze onto the shot stone.
  const targets = foes
    .filter((s) => inHouse(s) || inFreeGuardZone(s))
    .sort((a, b) => distanceToButton(a) - distanceToButton(b))
    .slice(0, 4);
  for (const t of targets) {
    for (const turn of [1, -1]) {
      add('takeout', t.x, t.y, SPEED.hit, turn);
      add('takeout', t.x, t.y, SPEED.hit + 0.7, turn);
    }
    add('freeze', t.x - STONE_R * 2.1, t.y, SPEED.draw + 0.1, t.y >= 0 ? -1 : 1);
    // Peel a guard that is protecting shot rock late in the end.
    if (inFreeGuardZone(t) && thrownCount >= 5) {
      add('peel', t.x, t.y, SPEED.peel, t.y >= 0 ? -1 : 1);
      add('peel', t.x, t.y, SPEED.peel - 0.45, t.y >= 0 ? 1 : -1);
    }
  }
  // Draw behind our own guard.
  for (const g of mine.filter(inFreeGuardZone).slice(0, 2)) {
    add('draw', SHEET.houseX - 0.3, g.y, SPEED.draw, g.y >= 0 ? -1 : 1);
  }
  return shots;
}

// Choose a delivery: { angle, speed, turn, kind, sweepFrom } where sweepFrom
// is the x past which the sweepers work (null = never, 0 = all the way).
export function planShot(stones, team, context) {
  const { thrownCount, stonesLeft, hasHammer, difficulty, rng } = context;
  const candidates = candidateShots(stones, team, thrownCount);
  let best = null;
  for (const c of candidates) {
    // Aim point -> launch angle, allowing for the curl the stone will take:
    // aim wide of the target by roughly the expected bend.
    const bend = c.speed < 2.2 ? 0.72 : c.speed < 3.3 ? 0.3 : 0.13;
    const aimY = c.aimY - c.turn * bend;
    const angle = Math.atan2(aimY, c.aimX - SHEET.hackX);
    for (const sweepFrom of [null, SHEET.farHogX - 2]) {
      const sim = cloneStones(stones);
      const thrown = makeStone(team, SHEET.hackX, 0);
      thrown.thrown = true;
      thrown.turn = c.turn;
      thrown.vx = Math.cos(angle) * c.speed;
      thrown.vy = Math.sin(angle) * c.speed;
      sim.push(thrown);
      simulateThrow(sim, thrown, (s) => sweepFrom !== null && s.x > sweepFrom);
      // A thrown stone that never crosses the hog line is burned: worthless.
      const burned = thrown.active && !thrown.touched && thrown.x + STONE_R < SHEET.farHogX;
      let value = burned ? -9 : evaluateSheet(sim, team, stonesLeft, hasHammer);
      // Prefer keeping the thrown stone in play on hits (roll to cover).
      if (thrown.active && inHouse(thrown)) value += 0.25;
      if (!best || value > best.value) {
        best = { ...c, angle, sweepFrom, value };
      }
    }
  }
  // Execution error by difficulty: angle and weight wobble, seeded rng.
  const wobble = () => (rng() + rng() - 1) * difficulty.aiNoise;
  best.angle += wobble() * 0.55;
  best.speed *= 1 + wobble() * 0.9;
  best.sweep = rng() < difficulty.aiSweep ? best.sweepFrom : null;
  return best;
}
