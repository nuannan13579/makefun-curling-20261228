// Pure stone physics: sliding, curl, sweeping and granite collisions.
// No DOM here, so the AI and the aim preview run the exact same simulation
// as the live throw, and the whole end can be simulated headlessly.

import { PHYSICS, SHEET, STONE_R } from './config.js';

export function makeStone(team, x, y) {
  return {
    team, x, y, vx: 0, vy: 0,
    turn: 1,            // +1 curls left of travel, -1 curls right
    angle: Math.random() * Math.PI * 2, // handle rotation, visual
    spin: 0, active: true, thrown: false, touched: false,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function speedOf(s) {
  return Math.hypot(s.vx, s.vy);
}

export function anyMoving(stones) {
  return stones.some((s) => s.active && speedOf(s) > PHYSICS.stopSpeed);
}

// One fixed step. `sweeping` is true while brooms work the thrown stone's path:
// drag drops and the curl straightens, which is how a draw is carried farther
// and held on line. Returns collision events for sound and sparks.
export function stepStones(stones, dt, sweeping, thrown) {
  const events = [];
  for (const s of stones) {
    if (!s.active) continue;
    const sp = speedOf(s);
    if (sp <= 0) continue;
    const ux = s.vx / sp, uy = s.vy / sp;
    const isThrown = thrown && s === thrown;
    let drag = PHYSICS.friction;
    let curlScale = 1;
    if (isThrown && sweeping) {
      drag *= PHYSICS.sweepFriction;
      curlScale = PHYSICS.sweepCurl;
    }
    // Curl: lateral acceleration that bites harder as the stone slows down,
    // so the last metres bend the most — the signature of a real delivery.
    const curl = s.turn * PHYSICS.curlBase * (2.1 / (sp + 0.85)) * curlScale;
    const ax = -drag * ux - curl * uy;
    const ay = -drag * uy + curl * ux;
    s.vx += ax * dt;
    s.vy += ay * dt;
    if (speedOf(s) < PHYSICS.stopSpeed && sp < 0.05) { s.vx = 0; s.vy = 0; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt;
    s.spin *= Math.max(0, 1 - 0.25 * dt);
  }
  // Equal-mass elastic collisions with a whisper of energy loss.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = STONE_R * 2;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      const overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const along = rvx * nx + rvy * ny;
      if (along < 0) {
        const impulse = -(1 + PHYSICS.restitution) * along / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        a.touched = b.touched = true;
        // A glancing hit spins both stones; the striker keeps some curl.
        const tangent = rvx * -ny + rvy * nx;
        a.spin += tangent * 1.4;
        b.spin -= tangent * 1.4;
        events.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, power: Math.abs(along) });
      }
    }
  }
  return events;
}

// Stones that leave the sheet are removed from play.
export function removeOutOfPlay(stones) {
  const removed = [];
  for (const s of stones) {
    if (!s.active) continue;
    const outSide = Math.abs(s.y) > SHEET.halfWidth + STONE_R * 0.4;
    const outBack = s.x - STONE_R > SHEET.backX;
    const outFront = s.x + STONE_R < 0;
    if (outSide || outBack || outFront) {
      s.active = false; s.vx = 0; s.vy = 0;
      removed.push(s);
    }
  }
  return removed;
}

// Run a throw to rest on a cloned set. Used by the AI planner and preview.
export function simulateThrow(stones, thrown, sweepPlan, maxSeconds = 40) {
  const dt = 1 / 90;
  const path = [];
  let t = 0;
  while (t < maxSeconds && anyMoving(stones)) {
    const sweeping = sweepPlan ? sweepPlan(thrown, t) : false;
    stepStones(stones, dt, sweeping, thrown);
    removeOutOfPlay(stones);
    t += dt;
    if (path.length === 0 || Math.hypot(thrown.x - path[path.length - 1].x, thrown.y - path[path.length - 1].y) > 0.55) {
      path.push({ x: thrown.x, y: thrown.y });
    }
  }
  for (const s of stones) { s.vx = 0; s.vy = 0; }
  return { stones, path, seconds: t };
}

export function distanceToButton(s) {
  return Math.hypot(s.x - SHEET.houseX, s.y);
}

export function inHouse(s) {
  return s.active && distanceToButton(s) <= SHEET.rings[0] + STONE_R;
}

export function inFreeGuardZone(s) {
  return s.active && s.x > SHEET.farHogX && s.x < SHEET.houseX && !inHouse(s)
    && Math.abs(s.y) <= SHEET.halfWidth;
}

// Real scoring: only the team closest to the button scores, one point per
// stone closer than the opponent's best.
export function scoreEnd(stones) {
  const inPlay = stones.filter(inHouse).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  if (inPlay.length === 0) return { team: -1, points: 0, counting: [] };
  const winner = inPlay[0].team;
  const counting = [];
  for (const s of inPlay) {
    if (s.team !== winner) break;
    counting.push(s);
  }
  return { team: winner, points: counting.length, counting };
}
