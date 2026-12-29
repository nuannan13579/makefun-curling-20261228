// Button & Broom — match flow, input and the delivery/sweep loop.
// Four ends, eight stones a side, hammer to the team that did not score.
// You skip Aurora (red); the Fjord skip (gold) plans with ai.js.

import { DIFFICULTIES, ENDS_IN_MATCH, PHYSICS, SHEET, SPEED, STONES_PER_END, TEAMS } from './config.js';
import {
  anyMoving, cloneStones, inFreeGuardZone, makeStone, removeOutOfPlay,
  scoreEnd, simulateThrow, speedOf, stepStones,
} from './physics.js';
import { planShot } from './ai.js';
import { drawScene, TITLE_BUTTONS, toWorld } from './render.js';
import {
  clack, crowdSwell, initAudio, isMuted, releaseWhoosh, scoreChime,
  setMuted, slideAudio, uiClick,
} from './audio.js';

const canvas = document.getElementById('rink');
const ctx = canvas.getContext('2d');

const game = {
  state: 'title',
  difficulty: 1,
  hoverDifficulty: 1,
  stones: [],
  scores: [],
  totals: [0, 0],
  endIndex: 0,
  hammer: 0,
  currentTeam: 0,
  thrown: [0, 0],
  pendingStone: null,
  thrownStone: null,
  aimAngle: 0,
  aimPoint: { x: SHEET.houseX, y: 0 },
  aimTurn: 1,
  aimOffset: 0,
  chargePower: 0,
  displayPower: null,
  previewOn: true,
  previewPath: null,
  trails: [],
  particles: [],
  prompt: 'Pick an opponent to start the match.',
  toast: null,
  banner: null,
  countingStones: [],
  sweepingNow: false,
  sweepVigor: 0,
  excitement: 0,
  showHelp: false,
  paused: false,
  aiTimer: 0,
  aiPlan: null,
  aiSweepFrom: null,
  settleTimer: 0,
  preShot: null,
  thrownCountBefore: 0,
};

const keys = new Set();
let mouse = { x: 900, y: 372, down: false };
let lastTime = performance.now();
let trailTimer = 0;

function toast(text, seconds = 2.6) {
  game.toast = { text, alpha: 1, t: seconds };
}
function banner(title, sub, seconds = 3.0) {
  game.banner = { title, sub, alpha: 1, t: seconds, dur: seconds };
}

function powerToSpeed(p) {
  return SPEED.min + p * (SPEED.max - SPEED.min);
}
function speedToPower(v) {
  return (v - SPEED.min) / (SPEED.max - SPEED.min);
}

// ---- match flow -------------------------------------------------------------
function startMatch(difficulty) {
  game.difficulty = difficulty;
  game.scores = [];
  game.totals = [0, 0];
  game.endIndex = 0;
  game.hammer = 0; // Aurora holds hammer in the first end
  game.trails = [];
  game.particles = [];
  startEnd();
  banner('END 1', `${DIFFICULTIES[difficulty].name} · Aurora has the hammer`, 2.4);
}

function startEnd() {
  game.stones = [];
  game.thrown = [0, 0];
  game.countingStones = [];
  game.trails = [];
  game.currentTeam = 1 - game.hammer;
  game.state = 'aim';
  game.aiTimer = 0;
  game.aiPlan = null;
  prepareDelivery();
}

function prepareDelivery() {
  game.pendingStone = makeStone(game.currentTeam, SHEET.hackX, 0);
  game.aimTurn = 1;
  game.aimOffset = 0;
  game.chargePower = 0;
  game.displayPower = speedToPower(SPEED.draw);
  game.aiTimer = 0;
  game.aiPlan = null;
  updatePrompt();
  refreshPreview();
}

function updatePrompt() {
  if (game.state === 'title') game.prompt = 'Pick an opponent to start the match.';
  else if (game.state === 'matchEnd') game.prompt = 'Match over — press ENTER for a rematch.';
  else if (game.state === 'sliding') {
    game.prompt = game.thrownStone && game.thrownStone.team === 0
      ? 'Sweep! Wiggle the mouse or hold SPACE to carry it.'
      : 'Fjord stone running — watch the line…';
  } else if (game.currentTeam === 0) {
    const left = STONES_PER_END - game.thrown[0];
    game.prompt = `Your stone (${left} left). Aim, hold to charge, release to throw.`;
  } else {
    game.prompt = 'Fjord skip is reading the house…';
  }
}

function refreshPreview() {
  if (!game.previewOn || game.state === 'title' || game.state === 'matchEnd'
    || game.state === 'sliding') {
    if (game.state !== 'aim' && game.state !== 'charge') game.previewPath = null;
    if (!game.previewOn) game.previewPath = null;
    return;
  }
  if (game.currentTeam !== 0 && !game.aiPlan) { game.previewPath = null; return; }
  const sim = cloneStones(game.stones);
  const ghost = makeStone(game.currentTeam, SHEET.hackX, 0);
  ghost.thrown = true;
  let angle, speed, turn;
  if (game.currentTeam === 0) {
    angle = game.aimAngle + game.aimOffset;
    speed = powerToSpeed(game.displayPower ?? speedToPower(SPEED.draw));
    turn = game.aimTurn;
  } else {
    ({ angle, speed, turn } = game.aiPlan);
  }
  ghost.turn = turn;
  ghost.vx = Math.cos(angle) * speed;
  ghost.vy = Math.sin(angle) * speed;
  sim.push(ghost);
  game.previewPath = simulateThrow(sim, ghost, null).path;
}

function throwStone(team, angle, speed, turn, sweepFrom) {
  game.preShot = cloneStones(game.stones);
  game.thrownCountBefore = game.thrown[0] + game.thrown[1];
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.thrown = true;
  stone.turn = turn;
  stone.spin = turn * 0.55;
  stone.angle = turn > 0 ? -0.5 : 0.5;
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  game.stones.push(stone);
  game.thrownStone = stone;
  game.pendingStone = null;
  game.previewPath = null;
  game.aiSweepFrom = sweepFrom;
  game.state = 'sliding';
  game.sweepVigor = 0;
  releaseWhoosh();
  updatePrompt();
}

function resolveShot() {
  const stone = game.thrownStone;
  const team = stone.team;
  slideAudio(0, false);
  game.sweepingNow = false;

  // Free guard zone: early in the end an opposing guard may not be removed.
  // If it was, the stones are restored and the thrown stone is taken off.
  if (game.thrownCountBefore < 5 && game.preShot) {
    const restored = game.preShot.some((before) => {
      if (before.team === team || !inFreeGuardZone(before)) return false;
      const now = game.stones[game.preShot.indexOf(before)];
      return now && !now.active;
    });
    if (restored) {
      const thrownIndex = game.stones.indexOf(stone);
      game.stones = game.preShot;
      game.stones.splice(thrownIndex, 0, stone);
      stone.active = false;
      toast('Free guard zone — stones restored, thrown stone removed');
      crowdSwell(0.4);
    }
  }
  // Hog line: a stone that stops short without touching anything is burned.
  if (stone.active && !stone.touched && stone.x + 0.19 < SHEET.farHogX) {
    stone.active = false;
    toast(team === 0 ? 'Burned — short of the hog line!' : 'Fjord stone burned at the hog line');
  }

  game.thrown[team]++;
  const live = scoreEnd(game.stones);
  game.countingStones = live.counting;

  if (game.thrown[0] >= STONES_PER_END && game.thrown[1] >= STONES_PER_END) {
    finishEnd(live);
    return;
  }
  game.currentTeam = 1 - team;
  game.state = 'aim';
  prepareDelivery();
}

function finishEnd(result) {
  const entry = [0, 0];
  if (result.team >= 0) entry[result.team] = result.points;
  if (game.endIndex < ENDS_IN_MATCH) game.scores[game.endIndex] = entry;
  game.totals[0] += entry[0];
  game.totals[1] += entry[1];
  game.countingStones = result.counting;

  if (result.team === -1) {
    banner('BLANK END', `${TEAMS[game.hammer].club} keeps the hammer`, 3.2);
    toast('No stones in the house — blank end');
  } else {
    const scorer = TEAMS[result.team];
    banner(`${scorer.club.toUpperCase()} +${result.points}`,
      result.team === 0 ? 'Aurora scores — Fjord takes the hammer' : 'Fjord scores — Aurora takes the hammer', 3.2);
    game.hammer = 1 - result.team;
    if (result.team === 0) scoreChime(result.points);
    else crowdSwell(0.5);
    game.excitement = Math.min(1, 0.4 + result.points * 0.2);
  }
  game.state = 'endBreak';
  game.settleTimer = 3.4;
  game.prompt = 'End complete.';
}

function afterEndBreak() {
  const tied = game.totals[0] === game.totals[1];
  if (game.endIndex >= ENDS_IN_MATCH - 1 && !tied) {
    game.state = 'matchEnd';
    game.pendingStone = null;
    game.previewPath = null;
    if (game.totals[0] > game.totals[1]) { scoreChime(3); game.excitement = 1; }
    updatePrompt();
    return;
  }
  game.endIndex++;
  startEnd();
  const label = game.endIndex < ENDS_IN_MATCH ? `END ${game.endIndex + 1}` : 'EXTRA END';
  banner(label, `${TEAMS[game.hammer].club} has the hammer · ${game.totals[0]}–${game.totals[1]}`, 2.4);
}

// ---- per-frame update ---------------------------------------------------------
function updateSliding(dt) {
  const stone = game.thrownStone;
  // Sweeping: the player's brooms answer to mouse vigour or held SPACE;
  // Fjord's sweepers work to the skip's plan.
  game.sweepVigor = Math.max(0, game.sweepVigor - dt * 1.9);
  if (keys.has(' ')) game.sweepVigor = Math.max(game.sweepVigor, 0.9);
  let sweeping = false;
  if (stone && stone.active) {
    if (stone.team === 0) sweeping = game.sweepVigor > 0.32;
    else sweeping = game.aiSweepFrom !== null && stone.x > game.aiSweepFrom;
  }
  game.sweepingNow = sweeping && stone && speedOf(stone) > 0.08;

  let simTime = dt * PHYSICS.timeScale;
  const step = 1 / 120;
  while (simTime > 0) {
    const h = Math.min(step, simTime);
    const events = stepStones(game.stones, h, sweeping, stone);
    for (const ev of events) {
      clack(ev.power);
      game.excitement = Math.min(1, game.excitement + ev.power * 0.25);
      spawnSpray(ev.x, ev.y, Math.min(16, 4 + ev.power * 8));
    }
    removeOutOfPlay(game.stones);
    simTime -= h;
  }
  if (stone) slideAudio(speedOf(stone), game.sweepingNow);

  // Brush trail + ice spray while the brooms work.
  trailTimer -= dt;
  if (game.sweepingNow && trailTimer <= 0) {
    trailTimer = 0.045;
    const sp = speedOf(stone) || 1;
    game.trails.push({
      x: stone.x + (stone.vx / sp) * 0.42,
      y: stone.y + (stone.vy / sp) * 0.42,
      angle: Math.atan2(stone.vy, stone.vx),
      life: 2.4,
    });
    if (game.trails.length > 90) game.trails.shift();
    spawnSpray(stone.x + (stone.vx / sp) * 0.4, stone.y + (stone.vy / sp) * 0.4, 3);
  }
  if (!anyMoving(game.stones)) resolveShot();
}

function spawnSpray(x, y, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 0.25 + Math.random() * 0.9;
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: 1 + Math.random() * 2.2, life: 0.5 + Math.random() * 0.6,
    });
  }
  if (game.particles.length > 260) game.particles.splice(0, game.particles.length - 260);
}

function updateAI(dt) {
  game.aiTimer += dt;
  if (!game.aiPlan && game.aiTimer > 0.85) {
    game.aiPlan = planShot(game.stones, 1, {
      thrownCount: game.thrown[0] + game.thrown[1],
      stonesLeft: STONES_PER_END - game.thrown[1],
      hasHammer: game.hammer === 1,
      difficulty: DIFFICULTIES[game.difficulty],
      rng: Math.random,
    });
    const kindText = {
      draw: 'Fjord calls a draw', guard: 'Fjord calls a guard',
      takeout: 'Fjord calls the take-out!', freeze: 'Fjord calls a freeze',
      peel: 'Fjord peels the guard!',
    }[game.aiPlan.kind] || 'Fjord delivers';
    toast(kindText, 1.8);
    game.displayPower = speedToPower(game.aiPlan.speed);
    game.aimTurn = game.aiPlan.turn;
    refreshPreview();
  }
  if (game.aiPlan && game.aiTimer > 1.75) {
    const plan = game.aiPlan;
    game.aiPlan = null;
    throwStone(1, plan.angle, plan.speed, plan.turn, plan.sweep);
  }
}

function update(dt) {
  game.excitement = Math.max(0, game.excitement - dt * 0.25);
  for (const seg of game.trails) seg.life -= dt;
  game.trails = game.trails.filter((s) => s.life > 0);
  for (const pt of game.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vx *= 0.92; pt.vy *= 0.92; pt.life -= dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.toast) {
    game.toast.t -= dt;
    game.toast.alpha = Math.max(0, Math.min(1, game.toast.t / 0.5));
    if (game.toast.t <= 0) game.toast = null;
  }
  if (game.banner) {
    game.banner.t -= dt;
    game.banner.alpha = Math.max(0, Math.min(1, game.banner.t / 0.45,
      (game.banner.dur - game.banner.t) / 0.3));
    if (game.banner.t <= 0) game.banner = null;
  }
  if (game.paused || game.showHelp) return;

  if (game.state === 'aim' && game.currentTeam === 1) updateAI(dt);
  else if (game.state === 'charge') {
    game.chargePower = Math.min(1, game.chargePower + dt / 1.55);
    game.displayPower = game.chargePower;
    refreshPreview();
  } else if (game.state === 'sliding') updateSliding(dt);
  else if (game.state === 'endBreak') {
    game.settleTimer -= dt;
    if (game.settleTimer <= 0) afterEndBreak();
  }
  // Fine aim keys.
  if ((game.state === 'aim') && game.currentTeam === 0) {
    let changed = false;
    if (keys.has('a') || keys.has('arrowleft')) { game.aimOffset -= dt * 0.02; changed = true; }
    if (keys.has('d') || keys.has('arrowright')) { game.aimOffset += dt * 0.02; changed = true; }
    if (changed) refreshPreview();
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  drawScene(ctx, game, now / 1000);
  requestAnimationFrame(frame);
}

// ---- input --------------------------------------------------------------------
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
  };
}

canvas.addEventListener('mousemove', (event) => {
  const pos = canvasPos(event);
  const moved = Math.hypot(pos.x - mouse.x, pos.y - mouse.y);
  mouse.x = pos.x; mouse.y = pos.y;
  if (game.state === 'sliding' && game.thrownStone && game.thrownStone.team === 0) {
    game.sweepVigor = Math.min(1, game.sweepVigor + moved / 620);
  }
  if (game.state === 'title') {
    game.hoverDifficulty = TITLE_BUTTONS.findIndex((b) =>
      pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h);
    if (game.hoverDifficulty < 0) game.hoverDifficulty = game.difficulty;
  }
  if ((game.state === 'aim' || game.state === 'charge') && game.currentTeam === 0) {
    const world = toWorld(pos.x, pos.y);
    game.aimPoint = {
      x: Math.max(SHEET.hackX + 1, Math.min(SHEET.length, world.x)),
      y: Math.max(-SHEET.halfWidth, Math.min(SHEET.halfWidth, world.y)),
    };
    game.aimAngle = Math.atan2(game.aimPoint.y, game.aimPoint.x - SHEET.hackX);
    refreshPreview();
  }
});

canvas.addEventListener('mousedown', (event) => {
  initAudio();
  const pos = canvasPos(event);
  mouse.down = true;
  if (game.showHelp) { game.showHelp = false; return; }
  if (game.state === 'title') {
    const hit = TITLE_BUTTONS.find((b) =>
      pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h);
    if (hit) { uiClick(); startMatch(hit.difficulty); }
    return;
  }
  if (game.state === 'matchEnd') { uiClick(); game.state = 'title'; updatePrompt(); return; }
  if (game.state === 'aim' && game.currentTeam === 0 && !game.paused) {
    game.state = 'charge';
    game.chargePower = 0.08;
    game.prompt = 'Release to throw — green is draw weight, red is the peel.';
  }
});

window.addEventListener('mouseup', () => {
  mouse.down = false;
  if (game.state === 'charge') releaseThrow();
});

function releaseThrow() {
  const speed = powerToSpeed(Math.max(0.08, game.chargePower));
  throwStone(0, game.aimAngle + game.aimOffset, speed, game.aimTurn, null);
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === ' ') event.preventDefault();
  if (keys.has(key)) return;
  keys.add(key);
  initAudio();
  if (key === 'h') game.showHelp = !game.showHelp;
  if (key === 'm') toast(setMuted(!isMuted()) ? 'Sound off' : 'Sound on', 1.4);
  if (key === 'p' && game.state !== 'title') game.paused = !game.paused;
  if (key === 't') {
    game.previewOn = !game.previewOn;
    toast(game.previewOn ? 'Line preview on' : 'Line preview off — trust the broom', 1.6);
    refreshPreview();
  }
  if (game.state === 'title' && ['1', '2', '3'].includes(key)) {
    startMatch(Number(key) - 1);
  }
  if (game.state === 'matchEnd' && key === 'enter') {
    game.state = 'title';
    updatePrompt();
  }
  if ((game.state === 'aim') && game.currentTeam === 0) {
    if (key === 'q') { game.aimTurn = 1; refreshPreview(); }
    if (key === 'e') { game.aimTurn = -1; refreshPreview(); }
    if (key === ' ') {
      game.state = 'charge';
      game.chargePower = 0.08;
      game.prompt = 'Release SPACE to throw.';
    }
  }
});
window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key);
  if (key === ' ' && game.state === 'charge') releaseThrow();
});

// ---- staged scenes for screenshots (real game state, deterministic) ----------
function stageStone(team, x, y, angle) {
  const s = makeStone(team, x, y);
  s.angle = angle;
  game.stones.push(s);
  return s;
}

function stageShot(name) {
  game.scores = [[2, 0], [0, 1]];
  game.totals = [2, 1];
  game.endIndex = 2;
  game.hammer = 0;
  game.thrown = [5, 5];
  game.currentTeam = 0;
  if (name === 'title') {
    game.state = 'title';
    game.scores = []; game.totals = [0, 0]; game.endIndex = 0;
    game.thrown = [0, 0]; game.hammer = 0; game.currentTeam = 0;
    stageStone(0, SHEET.houseX - 0.55, 0.62, 1.2);
    stageStone(1, SHEET.houseX, 0, -0.5);
    updatePrompt();
    return;
  }
  if (name === 'aim') {
    game.state = 'aim';
    stageStone(1, SHEET.houseX - 0.18, 0.24, 0.4);          // Fjord shot rock
    stageStone(0, SHEET.houseX + 0.72, -0.58, 2.1);
    stageStone(1, 16.35, 0.1, 1.0);                          // centre guard
    stageStone(0, SHEET.houseX - 1.15, -0.95, -0.8);
    stageStone(1, SHEET.houseX + 1.25, 0.85, 2.8);
    game.thrown = [6, 7];
    game.pendingStone = makeStone(0, SHEET.hackX, 0);
    game.aimAngle = Math.atan2(-0.62, SHEET.houseX - SHEET.hackX);
    game.aimPoint = { x: SHEET.houseX, y: -0.62 };
    game.aimTurn = 1;
    game.displayPower = speedToPower(SPEED.draw + 0.02);
    game.countingStones = scoreEnd(game.stones).counting;
    updatePrompt();
    refreshPreview();
    return;
  }
  if (name === 'score') {
    game.state = 'endBreak';
    game.settleTimer = 999;
    game.thrown = [8, 8];
    stageStone(0, SHEET.houseX - 0.12, 0.1, 0.3);
    stageStone(0, SHEET.houseX + 0.55, -0.42, 1.9);
    stageStone(0, SHEET.houseX - 0.85, -0.72, -1.1);
    stageStone(1, SHEET.houseX + 0.95, 0.66, 2.4);
    stageStone(1, 16.5, -0.25, 0.9);
    stageStone(1, SHEET.houseX - 1.5, 0.95, -2.2);
    game.scores[2] = [3, 0];
    game.totals = [5, 1];
    game.countingStones = scoreEnd(game.stones).counting;
    banner('AURORA +3', 'Aurora scores — Fjord takes the hammer', 999);
    game.prompt = 'End complete.';
    return;
  }
  // cover: a draw running to the house, brooms working, trail polished behind.
  game.state = 'sliding';
  stageStone(1, SHEET.houseX - 0.22, 0.3, 0.4);
  stageStone(0, SHEET.houseX + 0.78, -0.62, 2.1);
  stageStone(1, 16.3, 0.05, 1.0);
  stageStone(0, SHEET.houseX - 1.2, -1.0, -0.8);
  stageStone(1, SHEET.houseX + 1.3, 0.9, 2.8);
  stageStone(0, 17.35, 1.15, 1.6);
  const runner = makeStone(0, 12.3, -0.58);
  runner.thrown = true;
  runner.turn = 1;
  runner.angle = -0.4;
  runner.vx = 1.12; runner.vy = 0.05;
  game.stones.push(runner);
  game.thrownStone = runner;
  game.sweepVigor = 1;
  game.sweepingNow = true;
  for (let i = 0; i < 30; i++) {
    game.trails.push({
      x: 12.3 - i * 0.32, y: -0.58 - i * 0.011 + Math.sin(i * 0.7) * 0.05,
      angle: 0.04, life: 2.4 - i * 0.05,
    });
  }
  game.countingStones = scoreEnd(game.stones).counting;
  game.displayPower = speedToPower(SPEED.draw);
  toast('Sweep! Carry it past the guard', 999);
  updatePrompt();
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
else updatePrompt();

// Headless self-test hook: lets a script drive a full end and read state.
window.buttonBroom = { game, startMatch, throwStone, resolveShot };

requestAnimationFrame(frame);
