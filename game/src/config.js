// Button & Broom — sheet geometry, teams and tuning constants.
// World units are metres. x runs hack -> house, y is across the sheet.

export const SHEET = {
  length: 21.9,          // drawn ice, a club sheet compressed for the screen
  halfWidth: 2.375,      // 4.75 m wide sheet
  hackX: 1.4,            // delivery point
  nearHogX: 4.2,
  farHogX: 15.0,         // thrown stone must cross this line
  houseX: 18.7,          // button / tee
  backX: 20.53,          // back line (tangent to the 12-foot ring)
  rings: [1.83, 1.22, 0.61, 0.15], // 12ft, 8ft, 4ft, button
};

export const STONE_R = 0.19;        // a touch oversized so handles read from above
export const STONES_PER_END = 8;    // per team, alternating throws
export const ENDS_IN_MATCH = 4;

export const TEAMS = [
  { id: 0, name: 'YOU', club: 'Aurora', handle: '#e33e4e', handleDark: '#9c1f2e', glow: '#ff8b96' },
  { id: 1, name: 'CPU', club: 'Fjord', handle: '#f2b705', handleDark: '#a87a00', glow: '#ffd94d' },
];

export const DIFFICULTIES = [
  { name: 'ROOKIE', aiNoise: 0.045, aiSweep: 0.25, blurb: 'Fjord skip is learning the ice.' },
  { name: 'CLUB', aiNoise: 0.02, aiSweep: 0.55, blurb: 'A fair club match. Hammer matters.' },
  { name: 'CHAMPION', aiNoise: 0.008, aiSweep: 0.85, blurb: 'Fjord calls take-outs like a final.' },
];

// Throw speeds (m/s). A draw to the button needs about 1.93 on this ice.
export const SPEED = { min: 0.95, max: 4.6, guard: 1.79, draw: 1.93, hit: 2.9, peel: 4.2 };

export const PHYSICS = {
  friction: 0.108,       // m/s^2 pebble drag
  curlBase: 0.009,       // lateral accel scale, grows as the stone slows (~0.9 m of curl on a draw)
  timeScale: 2.0,        // live play runs the ice at double speed so a draw takes ~9 s
  restitution: 0.93,     // granite on granite
  sweepFriction: 0.74,   // sweeping multiplies drag by this
  sweepCurl: 0.30,       // ...and straightens the line
  stopSpeed: 0.012,
};

export const VIEW = { w: 1280, h: 720 };
