// LUMEN TIDE tuning: one file holds every number the game balances on, so a
// wave, an enemy or an upgrade can be retuned here without touching the rules.
'use strict';

// The playfield is fixed at 1280x800: the screenshots are taken at this size and
// the HUD is laid out for it.
const VIEW = { width: 1280, height: 800 };
const STEP = 1 / 60;
const START_LIVES = 3;
const MAX_LIVES = 5;
const BEST_KEY = 'lumen-tide-best';

// Screens the renderer draws.
const SCREEN_TITLE = 'title';
const SCREEN_PLAY = 'play';
const SCREEN_DRAFT = 'draft';
const SCREEN_PAUSED = 'paused';
const SCREEN_OVER = 'over';

// World events the step function reports as a bitmask.
const EVENT_NONE = 0;
const EVENT_HIT = 1;
const EVENT_OVER = 2;
const EVENT_WAVE_CLEAR = 4;
const EVENT_BOSS = 8;
const EVENT_PICKUP = 16;
const EVENT_GRAZE = 32;

// Player: a lantern-skiff. Speed in px/s, radius for collisions, fire interval.
const PLAYER = {
  radius: 16,
  accel: 2600,
  maxSpeed: 340,
  drag: 0.86,
  fireInterval: 0.16,
  bulletSpeed: 720,
  bulletDamage: 1,
  dashSpeed: 900,
  dashTime: 0.16,
  dashCooldown: 1.1,
  invulnTime: 1.6,
  grazeRadius: 46,
};

// Combo: kills inside the window chain the multiplier; a hit resets it.
const COMBO = { window: 2.5, maxMult: 16 };

// Eight enemy kinds. hp scales a little with the wave; score is the base value
// before the combo multiplier. behaviour names the steering in world.js.
const ENEMIES = {
  drifter:  { hp: 1, speed: 55,  radius: 20, score: 50,  color: '#ffb347', glow: '#ff8c1a', behavior: 'chase' },
  ember:    { hp: 1, speed: 95,  radius: 15, score: 80,  color: '#ffdd55', glow: '#ffb700', behavior: 'zigzag' },
  dasher:   { hp: 2, speed: 70,  radius: 18, score: 120, color: '#ff6b6b', glow: '#ff2e2e', behavior: 'lunge' },
  splitter: { hp: 3, speed: 45,  radius: 29, score: 150, color: '#c58cff', glow: '#9b30ff', behavior: 'split' },
  shielded: { hp: 6, speed: 38,  radius: 27, score: 200, color: '#7fd4ff', glow: '#2ea8ff', behavior: 'shield' },
  sniper:   { hp: 2, speed: 50,  radius: 18, score: 180, color: '#ff7ad9', glow: '#ff2ea6', behavior: 'snipe' },
  spinner:  { hp: 4, speed: 60,  radius: 22, score: 220, color: '#7dffb0', glow: '#1fd67a', behavior: 'orbit' },
  mine:     { hp: 1, speed: 30,  radius: 16, score: 100, color: '#ff9d5c', glow: '#ff5e00', behavior: 'mine' },
};

// Bosses, one per fifth wave, with their own bullet patterns and banners.
const BOSSES = {
  5:  { name: 'DREAD LANTERN', hp: 380, radius: 68, speed: 42, score: 5000,  color: '#ff5e3a', glow: '#ff2e00', pattern: 'ring' },
  10: { name: 'THE MAW OF TIDES', hp: 700, radius: 84, speed: 36, score: 12000, color: '#c44dff', glow: '#8a00ff', pattern: 'spiral' },
  15: { name: 'TIDE KING', hp: 1100, radius: 96, speed: 30, score: 25000, color: '#ff2e6b', glow: '#ff0055', pattern: 'fan' },
};

// Pickups the world drops: star-shards feed the combo clock, hearts heal,
// nova bombs clear the screen when detonated with E.
const PICKUPS = {
  shard: { radius: 9,  score: 25,  color: '#ffe27a', life: 9 },
  heart: { radius: 12, score: 0,   color: '#ff5c8a', life: 12 },
  nova:  { radius: 12, score: 0,   color: '#8affff', life: 12 },
};

// The between-wave draft: twelve upgrades, three offered each wave clear.
// Each has an id, a name, a one-line effect and an apply() the world runs.
const UPGRADES = [
  { id: 'rapid',   name: 'SWIFT WICK',     text: '+25% fire rate',        apply: (w) => { w.fireInterval *= 0.8; } },
  { id: 'damage',  name: 'BRIGHT FLAME',   text: '+1 bullet damage',      apply: (w) => { w.bulletDamage += 1; } },
  { id: 'spread',  name: 'TRIPLE LANTERN', text: '+1 bullet in the fan',  apply: (w) => { w.spread += 1; } },
  { id: 'pierce',  name: 'TRUE LIGHT',     text: 'Bullets pierce +1 foe', apply: (w) => { w.pierce += 1; } },
  { id: 'magnet',  name: 'TIDE PULL',      text: '+60% pickup magnet',    apply: (w) => { w.magnetRadius *= 1.6; } },
  { id: 'hull',    name: 'OAK HULL',       text: '+1 max life, heal 1',   apply: (w) => { w.maxLives = Math.min(6, w.maxLives + 1); w.lives = Math.min(w.maxLives, w.lives + 1); } },
  { id: 'dash',    name: 'SLIPSTREAM',     text: 'Dash recharges 40% faster', apply: (w) => { w.dashCooldown *= 0.6; } },
  { id: 'velocity',name: 'GALE SHOT',      text: '+25% bullet speed',     apply: (w) => { w.bulletSpeed *= 1.25; } },
  { id: 'combo',   name: 'LONG FUSE',      text: 'Combo window +1.0s',    apply: (w) => { w.comboWindow += 1.0; } },
  { id: 'graze',   name: 'CLOSE CALL',     text: 'Graze pays double',     apply: (w) => { w.grazePay *= 2; } },
  { id: 'nova',    name: 'STAR CACHE',     text: '+1 nova bomb now',      apply: (w) => { w.novas = Math.min(3, w.novas + 1); } },
  { id: 'guard',   name: 'EMBER WARD',     text: 'Shield blocks one hit per wave', apply: (w) => { w.ward = true; } },
];

// Wave composition: budget grows with the wave; each entry is [kind, count].
// Boss waves (every 5th) add the boss on top of a smaller escort.
function waveComp(wave) {
  const budget = 8 + wave * 4;
  const comp = [];
  const push = (kind, n) => { if (n > 0) comp.push([kind, n]); };
  push('drifter', Math.min(budget, 4 + wave));
  push('ember', Math.floor(wave * 0.9));
  push('dasher', Math.floor((wave - 1) * 0.7));
  push('splitter', Math.floor((wave - 2) * 0.5));
  push('mine', Math.floor((wave - 2) * 0.6));
  push('shielded', Math.floor((wave - 3) * 0.5));
  push('sniper', Math.floor((wave - 3) * 0.6));
  push('spinner', Math.floor((wave - 4) * 0.5));
  if (wave % 5 === 0) {
    const boss = BOSSES[wave] || BOSSES[15];
    comp.push(['boss', 1]);
    return { list: comp, boss, banner: 'WARNING — ' + boss.name, surge: false };
  }
  // Every fourth wave the harbor boils: a surge wave spawns faster, in
  // bigger bursts, and pays half again on every kill.
  if (wave % 4 === 0) {
    return { list: comp, boss: null, banner: 'TIDE SURGE — THE HARBOR BOILS', surge: true };
  }
  const banners = [
    'THE EMBERS RISE', 'THE TIDE QUICKENS', 'THEY COME IN RINGS',
    'THE DARK LEARNS', 'HOLD THE LIGHT', 'THE HARBOR BURNS',
  ];
  return { list: comp, boss: null, banner: banners[(wave - 1) % banners.length], surge: false };
}
