// All drawing: the arena, pebbled ice, house, granite stones, sweepers,
// brush trails, scoreboard and overlays. Pure canvas, no image assets —
// the ice texture and crowd are generated once at boot.

import { ENDS_IN_MATCH, SHEET, SPEED, STONE_R, TEAMS, VIEW } from './config.js';
import { distanceToButton, inHouse } from './physics.js';

export const LAYOUT = {
  scale: 54.5,
  originX: 44,
  centerY: 372,
  hudH: 88,
  barY: 618,
};

export function toPx(x, y) {
  return {
    x: LAYOUT.originX + x * LAYOUT.scale,
    y: LAYOUT.centerY + y * LAYOUT.scale,
  };
}
export function toWorld(px, py) {
  return {
    x: (px - LAYOUT.originX) / LAYOUT.scale,
    y: (py - LAYOUT.centerY) / LAYOUT.scale,
  };
}

export const TITLE_BUTTONS = [0, 1, 2].map((i) => ({
  difficulty: i, x: 340 + i * 210, y: 470, w: 190, h: 64,
}));

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---- pre-rendered ice -----------------------------------------------------
let iceCanvas = null;
function buildIce() {
  const w = Math.ceil(SHEET.length * LAYOUT.scale) + 8;
  const h = Math.ceil(SHEET.halfWidth * 2 * LAYOUT.scale) + 8;
  iceCanvas = document.createElement('canvas');
  iceCanvas.width = w; iceCanvas.height = h;
  const c = iceCanvas.getContext('2d');
  const ox = 4, oy = h / 2;
  const X = (x) => ox + x * LAYOUT.scale;
  const Y = (y) => oy + y * LAYOUT.scale;

  const grad = c.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#cfe6f2');
  grad.addColorStop(0.5, '#eef7fb');
  grad.addColorStop(1, '#c3deed');
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);

  // Pebbled texture: thousands of frozen droplets catching the light.
  const rng = seededRandom(20261228);
  for (let i = 0; i < 5200; i++) {
    const x = rng() * w, y = rng() * h, r = 0.6 + rng() * 1.5;
    c.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(140,180,205,0.28)';
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  // Skate and slider scratches along the running surface.
  c.strokeStyle = 'rgba(255,255,255,0.20)';
  for (let i = 0; i < 130; i++) {
    const y = rng() * h, x = rng() * w * 0.7, len = 40 + rng() * 220;
    c.lineWidth = 0.7 + rng();
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y + (rng() - 0.5) * 6); c.stroke();
  }
  // Diagonal floodlight sheen across the running surface.
  for (let i = 0; i < 4; i++) {
    const sx = w * (0.12 + i * 0.24);
    const sheen = c.createLinearGradient(sx, 0, sx + 150, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.13)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sheen;
    c.fillRect(sx, 0, 150, h);
  }
  // Centre line and club wordmark under the ice.
  c.fillStyle = 'rgba(43,108,176,0.16)';
  c.fillRect(X(0.4), Y(0) - 1.5, X(SHEET.length - 0.4) - X(0.4), 3);
  c.save();
  c.translate(X(8.6), Y(0));
  c.font = '900 44px "Segoe UI", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(23,74,120,0.13)';
  c.fillText('A U R O R A   I C E   C L U B', 0, 0);
  c.restore();

  const line = (x, color, width) => {
    c.fillStyle = color;
    c.fillRect(X(x) - width / 2, Y(-SHEET.halfWidth), width, SHEET.halfWidth * 2 * LAYOUT.scale);
  };
  line(SHEET.nearHogX, 'rgba(213,58,74,0.75)', 5);
  line(SHEET.farHogX, 'rgba(213,58,74,0.9)', 6);
  line(SHEET.houseX, 'rgba(23,74,120,0.55)', 3);      // tee line
  line(SHEET.backX, 'rgba(23,74,120,0.7)', 4);        // back line
  // Hack: two footholds at the delivery end.
  c.fillStyle = '#274b63';
  for (const dy of [-0.16, 0.16]) {
    c.beginPath();
    c.roundRect(X(SHEET.hackX) - 16, Y(dy) - 5, 30, 10, 5);
    c.fill();
  }
  // The house: 12 / 8 / 4 foot rings and the button.
  const ringColors = ['#2b6cb0', '#f4fafd', '#d53a4a', '#f4fafd'];
  SHEET.rings.forEach((r, i) => {
    c.beginPath();
    c.arc(X(SHEET.houseX), Y(0), r * LAYOUT.scale, 0, Math.PI * 2);
    c.fillStyle = ringColors[i];
    c.fill();
    c.strokeStyle = 'rgba(18,52,84,0.35)';
    c.lineWidth = 1.5;
    c.stroke();
  });
  c.beginPath();
  c.arc(X(SHEET.houseX), Y(0), 3.2, 0, Math.PI * 2);
  c.fillStyle = '#12344f';
  c.fill();
  // Sidelines.
  c.strokeStyle = 'rgba(18,52,84,0.65)';
  c.lineWidth = 3;
  c.strokeRect(X(0.05), Y(-SHEET.halfWidth), (SHEET.length - 0.1) * LAYOUT.scale, SHEET.halfWidth * 2 * LAYOUT.scale);
}

// ---- crowd ----------------------------------------------------------------
let crowd = null;
function buildCrowd() {
  const rng = seededRandom(1128);
  const palette = ['#b98a90', '#7d9cba', '#c9ae72', '#8fae8c', '#a893bd', '#c4b9a4', '#7496a4', '#bd8a76'];
  crowd = [];
  for (const band of [{ y0: 104, y1: 228 }, { y0: 516, y1: 604 }]) {
    for (let row = 0; row < 5; row++) {
      const y = band.y0 + row * ((band.y1 - band.y0) / 5) + rng() * 6;
      for (let x = 26 + rng() * 14; x < VIEW.w - 20; x += 17 + rng() * 9) {
        crowd.push({
          x, y: y + (rng() - 0.5) * 5,
          r: 3.9 + rng() * 1.4,
          color: palette[Math.floor(rng() * palette.length)],
          phase: rng() * Math.PI * 2,
          dark: rng() > 0.72,
        });
      }
    }
  }
}

function drawArena(ctx, t, excitement) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  bg.addColorStop(0, '#0a1626');
  bg.addColorStop(0.5, '#12283f');
  bg.addColorStop(1, '#0a1626');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Floodlight glow over the sheet.
  const glow = ctx.createRadialGradient(640, 372, 80, 640, 372, 760);
  glow.addColorStop(0, 'rgba(190,225,250,0.20)');
  glow.addColorStop(1, 'rgba(190,225,250,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  if (!crowd) buildCrowd();
  for (const fan of crowd) {
    const bob = Math.sin(t * (2 + excitement * 5) + fan.phase) * (0.8 + excitement * 2.6);
    ctx.fillStyle = fan.dark ? '#23374d' : fan.color;
    ctx.beginPath();
    ctx.arc(fan.x, fan.y + bob, fan.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(240,205,170,0.9)';
    ctx.beginPath();
    ctx.arc(fan.x, fan.y + bob - fan.r * 0.55, fan.r * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }
  // Advertising boards between stands and ice (all invented brands).
  const boards = ['BUTTON & BROOM', 'PEBBLE+', 'NORTHLIGHT', 'FJORD COLA', 'AURORA ICE', 'HAMMER TIME'];
  ctx.font = '800 17px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  boards.forEach((text, i) => {
    const x = 24 + i * 208;
    for (const y of [232, 502]) {
      ctx.fillStyle = i % 2 ? '#14506e' : '#7a1f2b';
      ctx.beginPath(); ctx.roundRect(x, y, 196, 26, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(text, x + 98, y + 14);
    }
  });
}

// ---- stones, trails, people ------------------------------------------------
export function drawStone(ctx, s, opts = {}) {
  const p = toPx(s.x, s.y);
  const r = STONE_R * LAYOUT.scale;
  const team = TEAMS[s.team];
  ctx.save();
  ctx.translate(p.x, p.y);
  // Shadow
  ctx.fillStyle = 'rgba(20,50,80,0.30)';
  ctx.beginPath(); ctx.ellipse(2.5, 4, r * 1.02, r * 0.92, 0, 0, Math.PI * 2); ctx.fill();
  // Granite body
  const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r);
  body.addColorStop(0, '#9fb2bd');
  body.addColorStop(0.55, '#5d707c');
  body.addColorStop(1, '#33424c');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // Running band
  ctx.strokeStyle = 'rgba(230,242,248,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.stroke();
  // Top cap in team colour
  const cap = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r * 0.72);
  cap.addColorStop(0, team.glow);
  cap.addColorStop(1, team.handleDark);
  ctx.fillStyle = cap;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.fill();
  // Handle: two posts and a grip, rotating with the stone's spin.
  ctx.rotate(s.angle);
  ctx.fillStyle = team.handleDark;
  ctx.beginPath(); ctx.roundRect(-r * 0.62, -r * 0.14, r * 0.24, r * 0.28, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(r * 0.38, -r * 0.14, r * 0.24, r * 0.28, 3); ctx.fill();
  const grip = ctx.createLinearGradient(0, -r * 0.2, 0, r * 0.2);
  grip.addColorStop(0, team.glow);
  grip.addColorStop(1, team.handle);
  ctx.fillStyle = grip;
  ctx.beginPath(); ctx.roundRect(-r * 0.66, -r * 0.19, r * 1.32, r * 0.38, r * 0.18); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.roundRect(-r * 0.6, -r * 0.17, r * 1.2, r * 0.12, r * 0.06); ctx.fill();
  ctx.restore();
  if (opts.counting) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,64,0.95)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (opts.shotRock) {
    ctx.save();
    ctx.font = '900 13px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(10,30,50,0.85)';
    ctx.strokeText('SHOT', p.x, p.y - r - 11);
    ctx.fillStyle = '#ffd640';
    ctx.fillText('SHOT', p.x, p.y - r - 11);
    ctx.restore();
  }
}

// Glossy polished streaks the brooms leave ahead of a swept stone.
function drawBrushTrail(ctx, trails) {
  for (const seg of trails) {
    const p = toPx(seg.x, seg.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(seg.angle);
    const a = Math.max(0, Math.min(0.78, seg.life * 0.34));
    const g = ctx.createLinearGradient(-26, 0, 26, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(235,248,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Broom bristle lines inside the polish.
    ctx.strokeStyle = `rgba(120,170,200,${a * 0.8})`;
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-22, i * 4.5);
      ctx.lineTo(22, i * 4.5 + (i % 2 ? 2 : -2));
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPerson(ctx, x, y, color, broomAngle, scrub) {
  const p = toPx(x, y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(20,50,80,0.25)';
  ctx.beginPath(); ctx.ellipse(2, 4, 13, 10, 0, 0, Math.PI * 2); ctx.fill();
  // Body (team jacket) seen from above, head, cap.
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(0, 0, 11, 13.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-11, -2.5, 22, 4);
  ctx.fillStyle = '#f0cdaa';
  ctx.beginPath(); ctx.arc(0, -3, 6.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, -4.5, 6.6, Math.PI, Math.PI * 2); ctx.fill();
  if (broomAngle !== null) {
    ctx.rotate(broomAngle);
    const scrubOffset = Math.sin(scrub) * 7;
    ctx.strokeStyle = '#8a6b45';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(6, 6); ctx.lineTo(30, 16 + scrubOffset * 0.4); ctx.stroke();
    ctx.save();
    ctx.translate(34, 18 + scrubOffset);
    ctx.rotate(0.5);
    ctx.fillStyle = '#e8e2d2';
    ctx.beginPath(); ctx.roundRect(-4, -15, 9, 30, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(120,110,90,0.7)';
    ctx.lineWidth = 1;
    for (let i = -12; i <= 12; i += 4) {
      ctx.beginPath(); ctx.moveTo(4, i); ctx.lineTo(9, i + 2); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const pt of particles) {
    const p = toPx(pt.x, pt.y);
    ctx.fillStyle = `rgba(255,255,255,${Math.max(0, Math.min(0.9, pt.life))})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- HUD --------------------------------------------------------------------
function drawScoreboard(ctx, game) {
  ctx.fillStyle = 'rgba(7,18,32,0.88)';
  ctx.fillRect(0, 0, VIEW.w, LAYOUT.hudH);
  ctx.fillStyle = '#ffd640';
  ctx.fillRect(0, LAYOUT.hudH - 3, VIEW.w, 3);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 25px "Segoe UI", Arial, sans-serif';
  ctx.fillText('BUTTON & BROOM', 26, 30);
  ctx.font = '600 14px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#9fc6de';
  ctx.fillText('Aurora Ice Club · club championship', 27, 58);

  // End-by-end table.
  const tx = 392, colW = 52, rowH = 27;
  ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fc6de';
  for (let e = 0; e < ENDS_IN_MATCH; e++) ctx.fillText(String(e + 1), tx + 92 + e * colW, 17);
  ctx.fillText('TOTAL', tx + 92 + ENDS_IN_MATCH * colW + 16, 17);
  TEAMS.forEach((team, ti) => {
    const y = 42 + ti * rowH;
    ctx.fillStyle = team.handle;
    ctx.beginPath(); ctx.arc(tx + 8, y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 18px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(team.name, tx + 24, y + 1);
    ctx.textAlign = 'center';
    ctx.font = '800 19px "Segoe UI", Arial, sans-serif';
    for (let e = 0; e < ENDS_IN_MATCH; e++) {
      const v = game.scores[e] ? game.scores[e][ti] : null;
      ctx.fillStyle = e === game.endIndex && game.state !== 'matchEnd' ? '#ffd640' : '#e8f2f8';
      ctx.fillText(v === null || v === undefined ? '·' : String(v), tx + 92 + e * colW, y + 1);
    }
    ctx.fillStyle = '#ffd640';
    ctx.font = '900 23px "Segoe UI", Arial, sans-serif';
    ctx.fillText(String(game.totals[ti]), tx + 92 + ENDS_IN_MATCH * colW + 16, y + 1);
    if (game.hammer === ti) {
      const hx = tx + 92 + (ENDS_IN_MATCH + 1) * colW + 26;
      ctx.fillStyle = '#ffd640';
      ctx.beginPath(); ctx.roundRect(hx - 42, y - 11, 84, 22, 11); ctx.fill();
      ctx.fillStyle = '#20303f';
      ctx.font = '900 12.5px "Segoe UI", Arial, sans-serif';
      ctx.fillText('🔨 HAMMER', hx, y + 1);
    }
  });

  // End + stones remaining, right side.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px "Segoe UI", Arial, sans-serif';
  const endLabel = game.endIndex < ENDS_IN_MATCH ? `END ${game.endIndex + 1} / ${ENDS_IN_MATCH}` : 'EXTRA END';
  ctx.fillText(endLabel, VIEW.w - 26, 30);
  ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#9fc6de';
  const toThrow = TEAMS[game.currentTeam];
  ctx.fillText(game.state === 'matchEnd' ? 'match complete' : `${toThrow.club} to throw`, VIEW.w - 26, 58);
  TEAMS.forEach((team, ti) => {
    const left = 8 - game.thrown[ti];
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i < left ? team.handle : 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(VIEW.w - 150 + i * 16, 74, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function drawBottomBar(ctx, game) {
  ctx.fillStyle = 'rgba(7,18,32,0.92)';
  ctx.fillRect(0, LAYOUT.barY, VIEW.w, VIEW.h - LAYOUT.barY);
  ctx.fillStyle = '#ffd640';
  ctx.fillRect(0, LAYOUT.barY, VIEW.w, 3);
  ctx.textBaseline = 'middle';

  // Power / weight bar with curling weight zones.
  const bx = 356, bw = 568, by = LAYOUT.barY + 34, bh = 24;
  const speedToX = (v) => bx + ((v - SPEED.min) / (SPEED.max - SPEED.min)) * bw;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill();
  const zones = [
    { to: SPEED.guard + 0.07, color: '#3f9db8', label: 'GUARD' },
    { to: SPEED.draw + 0.1, color: '#43b581', label: 'DRAW' },
    { to: SPEED.hit + 0.45, color: '#e8a33d', label: 'HIT' },
    { to: SPEED.max, color: '#d53a4a', label: 'PEEL' },
  ];
  let from = SPEED.min;
  ctx.font = '800 12px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  for (const z of zones) {
    ctx.fillStyle = z.color;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(speedToX(from), by + 2, speedToX(z.to) - speedToX(from), bh - 4);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#eaf4fa';
    ctx.fillText(z.label, (speedToX(from) + speedToX(z.to)) / 2, by + bh + 16);
    from = z.to;
  }
  const power = game.displayPower;
  if (power !== null && power !== undefined) {
    const v = SPEED.min + power * (SPEED.max - SPEED.min);
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    ctx.beginPath(); ctx.roundRect(bx, by, speedToX(v) - bx, bh, 8); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(speedToX(v) - 2, by - 4, 4, bh + 8);
    ctx.font = '900 15px "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(10,30,50,0.8)';
    ctx.strokeText(`${v.toFixed(2)} m/s`, bx + bw / 2, by + bh / 2 + 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${v.toFixed(2)} m/s`, bx + bw / 2, by + bh / 2 + 1);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fc6de';
  ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
  ctx.fillText('WEIGHT', bx, by - 14);

  // Left: contextual prompt. Right: turn + help hints.
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 19px "Segoe UI", Arial, sans-serif';
  wrapText(ctx, game.prompt, 26, LAYOUT.barY + 30, 310, 24, 2);
  ctx.textAlign = 'right';
  ctx.font = '700 14.5px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#cfe6f2';
  const turnText = game.aimTurn > 0 ? '↩ in-turn (curls left)' : '↪ out-turn (curls right)';
  ctx.fillText(turnText, VIEW.w - 26, LAYOUT.barY + 30);
  ctx.fillStyle = '#9fc6de';
  ctx.font = '600 13.5px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Q/E turn · T preview · H help · M sound · P pause', VIEW.w - 26, LAYOUT.barY + 56);
  if (game.sweepingNow) {
    ctx.fillStyle = '#ffd640';
    ctx.font = '900 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText('SWEEP! SWEEP!', VIEW.w - 26, LAYOUT.barY + 84);
  }
}

function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
  const words = String(text).split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      lines++; line = word;
      if (lines >= maxLines) return;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineH);
}

// ---- overlays ---------------------------------------------------------------
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,22,38,0.90)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,64,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.stroke();
}

function drawTitle(ctx, game, t) {
  ctx.fillStyle = 'rgba(6,16,30,0.55)';
  ctx.fillRect(0, LAYOUT.hudH, VIEW.w, LAYOUT.barY - LAYOUT.hudH);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd640';
  ctx.font = '900 74px "Segoe UI", Arial, sans-serif';
  ctx.fillText('BUTTON & BROOM', 640, 212);
  ctx.fillStyle = '#eaf4fa';
  ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
  ctx.fillText('A curling duel at the Aurora Ice Club — four ends, hammer to the loser of each end.', 640, 264);
  ctx.font = '600 19px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#b9d9ea';
  ctx.fillText('Aim with the mouse · hold & release to set the weight · sweep to carry the stone and hold its line.', 640, 300);
  ctx.fillText('Closest to the button scores. Guards, draws, freezes and take-outs all count.', 640, 328);
  // Two hero stones flanking the title.
  drawStone(ctx, { x: 2.6, y: 1.62, team: 0, angle: 0.6 + Math.sin(t * 0.8) * 0.2 });
  drawStone(ctx, { x: 18.7, y: 0, team: 1, angle: -0.5 });
  drawStone(ctx, { x: 18.15, y: 0.62, team: 0, angle: 1.2 });
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 21px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Choose your opponent', 640, 428);
  const names = ['ROOKIE', 'CLUB', 'CHAMPION'];
  TITLE_BUTTONS.forEach((b, i) => {
    const hover = game.hoverDifficulty === i;
    ctx.fillStyle = hover ? '#ffd640' : 'rgba(20,58,92,0.95)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.fillStyle = hover ? '#20303f' : '#ffffff';
    ctx.font = '900 23px "Segoe UI", Arial, sans-serif';
    ctx.fillText(names[i], b.x + b.w / 2, b.y + 24);
    ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`press ${i + 1}`, b.x + b.w / 2, b.y + 47);
  });
}

function drawHelp(ctx) {
  panel(ctx, 300, 128, 680, 452);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd640';
  ctx.font = '900 30px "Segoe UI", Arial, sans-serif';
  ctx.fillText('How to curl', 340, 168);
  const rows = [
    ['Mouse', 'aim the delivery line (the dotted path previews the curl)'],
    ['Hold + release', 'charge the weight, let go to throw — watch the zones'],
    ['A / D or ← →', 'fine aim adjustment'],
    ['Q / E', 'in-turn / out-turn: which way the stone curls'],
    ['Sweep!', 'wiggle the mouse fast, or hold SPACE, while your stone slides'],
    ['Sweeping', 'carries the stone farther and straightens its line'],
    ['T / H / M / P', 'preview on-off · help · sound · pause'],
    ['Scoring', 'only the closest team scores, 1 per stone inside the rival best'],
    ['Hammer', 'last stone of the end; the team that scores loses it next end'],
    ['Free guard zone', 'guards between hog line and house are safe early in the end'],
    ['Hog line', 'a stone that stops short of the far hog line is burned'],
  ];
  ctx.font = '600 17.5px "Segoe UI", Arial, sans-serif';
  rows.forEach(([key, text], i) => {
    const y = 212 + i * 31;
    ctx.fillStyle = '#ffd640';
    ctx.font = '800 17.5px "Segoe UI", Arial, sans-serif';
    ctx.fillText(key, 340, y);
    ctx.fillStyle = '#eaf4fa';
    ctx.font = '600 17.5px "Segoe UI", Arial, sans-serif';
    ctx.fillText(text, 520, y);
  });
  ctx.fillStyle = '#9fc6de';
  ctx.font = '700 16px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Press H or click to close', 340, 556);
}

function drawBanner(ctx, game) {
  if (!game.banner) return;
  const { title, sub, alpha } = game.banner;
  ctx.save();
  ctx.globalAlpha = alpha;
  panel(ctx, 415, 140, 450, 112);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd640';
  ctx.font = '900 40px "Segoe UI", Arial, sans-serif';
  ctx.fillText(title, 640, 182);
  ctx.fillStyle = '#eaf4fa';
  ctx.font = '700 21px "Segoe UI", Arial, sans-serif';
  ctx.fillText(sub, 640, 222);
  ctx.restore();
}

function drawMatchEnd(ctx, game) {
  ctx.fillStyle = 'rgba(6,16,30,0.62)';
  ctx.fillRect(0, LAYOUT.hudH, VIEW.w, LAYOUT.barY - LAYOUT.hudH);
  panel(ctx, 360, 196, 560, 320);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const won = game.totals[0] > game.totals[1];
  ctx.fillStyle = '#ffd640';
  ctx.font = '900 52px "Segoe UI", Arial, sans-serif';
  ctx.fillText(won ? 'AURORA WINS!' : 'FJORD WINS', 640, 262);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${game.totals[0]} — ${game.totals[1]}`, 640, 340);
  ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#b9d9ea';
  ctx.fillText(won ? 'The club trophy stays home. Handshakes all round.' : 'Fjord takes the trophy. The rematch is yours to call.', 640, 398);
  ctx.fillStyle = '#ffd640';
  ctx.font = '900 23px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Press ENTER or click for a rematch', 640, 462);
}

// ---- scene ------------------------------------------------------------------
export function drawScene(ctx, game, t) {
  drawArena(ctx, t, game.excitement);
  if (!iceCanvas) buildIce();
  const sheetTop = LAYOUT.centerY - SHEET.halfWidth * LAYOUT.scale;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 6;
  ctx.drawImage(iceCanvas, LAYOUT.originX - 4, sheetTop - 4);
  ctx.restore();

  drawBrushTrail(ctx, game.trails);

  // Aim preview: simulated path of the delivery, dots fading with distance.
  if (game.previewPath && game.previewPath.length > 1) {
    game.previewPath.forEach((pt, i) => {
      const p = toPx(pt.x, pt.y);
      const fade = 1 - i / game.previewPath.length;
      ctx.fillStyle = `rgba(255,196,0,${0.45 + fade * 0.55})`;
      ctx.strokeStyle = 'rgba(90,55,0,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.6 - fade * 1.1, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    });
    const rest = game.previewPath[game.previewPath.length - 1];
    const rp = toPx(rest.x, rest.y);
    ctx.strokeStyle = 'rgba(255,214,64,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(rp.x, rp.y, STONE_R * LAYOUT.scale, 0, Math.PI * 2); ctx.stroke();
  }

  // Skip's broom target marker while aiming.
  if (game.state === 'aim' && game.currentTeam === 0) {
    const p = toPx(game.aimPoint.x, game.aimPoint.y);
    ctx.strokeStyle = 'rgba(227,62,78,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(p.x - 11, p.y); ctx.lineTo(p.x + 11, p.y);
    ctx.moveTo(p.x, p.y - 11); ctx.lineTo(p.x, p.y + 11);
    ctx.stroke();
  }

  const counting = new Set(game.countingStones || []);
  const houseStones = game.stones.filter(inHouse)
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const shotRock = houseStones[0] || null;
  for (const s of game.stones) {
    if (!s.active) continue;
    drawStone(ctx, s, {
      counting: counting.has(s),
      shotRock: game.state !== 'title' && s === shotRock && counting.size > 0,
    });
  }

  // Delivery stone waiting in the hack, thrower behind it.
  if ((game.state === 'aim' || game.state === 'charge') && game.pendingStone) {
    drawStone(ctx, game.pendingStone);
    drawPerson(ctx, SHEET.hackX - 0.72, 0.58, TEAMS[game.currentTeam].handle, null, 0);
  }
  // Sweepers working the thrown stone.
  if (game.state === 'sliding' && game.thrownStone && game.thrownStone.active) {
    const s = game.thrownStone;
    const sp = Math.hypot(s.vx, s.vy);
    if (sp > 0.05) {
      const ux = s.vx / sp, uy = s.vy / sp;
      for (const side of [-1, 1]) {
        const px = s.x + ux * 0.55 - uy * side * 0.62;
        const py = s.y + uy * 0.55 + ux * side * 0.62;
        if (Math.abs(py) < SHEET.halfWidth + 0.3) {
          drawPerson(ctx, px, py, TEAMS[s.team].handle,
            Math.atan2(uy, ux) - 0.7, t * 26 + side * 2);
        }
      }
    }
  }
  drawParticles(ctx, game.particles);

  // Toast message over the sheet.
  if (game.toast && game.toast.alpha > 0) {
    ctx.save();
    ctx.globalAlpha = game.toast.alpha;
    ctx.font = '900 27px "Segoe UI", Arial, sans-serif';
    const w = ctx.measureText(game.toast.text).width + 44;
    ctx.fillStyle = 'rgba(8,22,38,0.88)';
    ctx.beginPath(); ctx.roundRect(640 - w / 2, 150, w, 48, 24); ctx.fill();
    ctx.fillStyle = '#ffd640';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(game.toast.text, 640, 175);
    ctx.restore();
  }

  drawScoreboard(ctx, game);
  drawBottomBar(ctx, game);
  if (game.state === 'title') drawTitle(ctx, game, t);
  if (game.state === 'matchEnd') drawMatchEnd(ctx, game);
  drawBanner(ctx, game);
  if (game.showHelp) drawHelp(ctx);
  if (game.paused) {
    ctx.fillStyle = 'rgba(6,16,30,0.55)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED — press P to resume', 640, 360);
  }
}
