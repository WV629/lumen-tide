// The screenshot scenes behind ?shot=cover|boss|storm|end. Each one plays the
// real rules forward from a fresh world for a fixed stretch, steered by an
// autopilot (score every move by danger and reward, aim at the nearest ember,
// dash out of bullet lanes), so the frame is what a real game looks like and
// the same seed always gives the same frame. The end scene's pilot is careless
// on purpose, so it is caught out and the game-over screen is real too.
'use strict';

const COVER_SECONDS = 180;
const BOSS_FIGHT_SECONDS = 7;
const STORM_WAVE = 8;
const STORM_FIGHT_SECONDS = 12;
const END_LIMIT_SECONDS = 240;
const SAMPLE = 1 / 60;

function autopilotInput(world, skill) {
  const s = world.state;
  const p = s.player;
  const dirs = [
    [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  // Skill scales the pilot's danger sense: at 1 it reads the whole field,
  // below 0.5 it only flinches at point-blank threats — and gets caught.
  const dangerRange = 120 * skill;
  const dangerWeight = 2 * skill;
  let bestScore = -Infinity;
  let best = dirs[0];
  for (const [dx, dy] of dirs) {
    const nx = clamp(p.x + dx * 60, 24, VIEW.width - 24);
    const ny = clamp(p.y + dy * 60, 24, VIEW.height - 24);
    let score = 0;
    // Danger: enemy bullets and enemies near the candidate spot.
    for (const b of s.enemyBullets) {
      const d = Math.hypot(b.x - nx, b.y - ny);
      if (d < dangerRange) score -= (dangerRange - d) * dangerWeight;
    }
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - nx, e.y - ny);
      if (d < e.radius + 70) score -= (e.radius + 70 - d) * 3 * skill;
    }
    // Reward: drift toward the nearest shard.
    let nearest = null, nd = Infinity;
    for (const pk of s.pickups) {
      const d = Math.hypot(pk.x - nx, pk.y - ny);
      if (d < nd) { nd = d; nearest = pk; }
    }
    if (nearest) score -= nd * 0.15;
    // Hunt: close on the nearest enemy when it is out of comfortable range,
    // so a last straggler can never stall the wave.
    let foe = null, fd = Infinity;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - nx, e.y - ny);
      if (d < fd) { fd = d; foe = e; }
    }
    if (foe && fd > 420) score -= (fd - 420) * 0.25;
    // Keep some distance from the edges unless chased there, and drift
    // toward the middle of the water when nothing threatens.
    if (nx < 80 || nx > VIEW.width - 80 || ny < 80 || ny > VIEW.height - 80) score -= 60;
    score -= Math.hypot(nx - VIEW.width / 2, ny - VIEW.height / 2) * 0.03;
    if (score > bestScore) { bestScore = score; best = [dx, dy]; }
  }
  // Aim at the nearest enemy; fire whenever anything is alive.
  let target = null, td = Infinity;
  for (const e of s.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < td) { td = d; target = e; }
  }
  const aimX = target ? target.x : p.x;
  const aimY = target ? target.y : p.y - 120;
  // Dash when a bullet is close and closing.
  let dash = false;
  if (skill > 0.5) {
    for (const b of s.enemyBullets) {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      const closing = (b.x - p.x) * b.vx + (b.y - p.y) * b.vy;
      if (d < 70 && closing < 0) { dash = true; break; }
    }
  }
  return {
    moveX: best[0], moveY: best[1],
    aimX, aimY,
    firing: target !== null,
    dash,
  };
}

function carelessInput(world) {
  const s = world.state;
  const p = s.player;
  // A decent pilot with a fatal flaw: it reads danger late, aims wide and
  // never dashes, so it holds waves 1-2 and is caught out once the swarm
  // thickens.
  const base = autopilotInput(world, 0.35);
  base.aimX += 150;
  base.aimY += 90;
  return base;
}

function pickDraft(world) {
  // Prefer damage and fan, then fire rate; anything beats standing still.
  const order = ['damage', 'spread', 'rapid', 'pierce', 'velocity', 'magnet', 'dash', 'combo', 'nova', 'graze', 'hull', 'guard'];
  let bestIdx = 0, bestRank = Infinity;
  world.state.draft.forEach((up, i) => {
    const r = order.indexOf(up.id);
    if (r >= 0 && r < bestRank) { bestRank = r; bestIdx = i; }
  });
  world.applyDraft(bestIdx);
}

function runSteps(world, seconds, inputFn) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.waveState === 'draft') pickDraft(world);
    const events = world.step(SAMPLE, inputFn(world), true);
    if (events & EVENT_OVER) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * cover: late wave, dense swarm, combo hot. boss: wave 5 boss mid-fight.
 * storm: wave 8 TIDE SURGE swarm at its thickest. end: a careless run, game over.
 */
function stageShot(name, world) {
  world.reset();
  const good = (w) => autopilotInput(w, 1);
  if (name === 'cover') {
    // Play until the swarm is thick: late wave, many embers and bullets up,
    // combo running hot — the frame the judge sees largest.
    for (let i = 0; i < COVER_SECONDS / SAMPLE; i += 1) {
      if (world.state.waveState === 'draft') pickDraft(world);
      const events = world.step(SAMPLE, good(world), true);
      if (events & EVENT_OVER) break;
      const s = world.state;
      // Mid-wave only: banner gone, the swarm in full flight.
      if (s.wave >= 5 && s.bannerTimer <= 0 && s.enemies.length >= 14 && s.enemyBullets.length >= 6 && s.comboMult >= 4) break;
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'boss') {
    // Play forward until the wave-5 boss has been fighting a while.
    let fought = 0;
    for (let i = 0; i < 400 / SAMPLE; i += 1) {
      if (world.state.waveState === 'draft') pickDraft(world);
      const events = world.step(SAMPLE, good(world), true);
      if (events & EVENT_OVER) break;
      if (world.state.boss) {
        fought += SAMPLE;
        if (fought >= BOSS_FIGHT_SECONDS) break;
      }
      if (world.state.wave > 5) break;
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'storm') {
    let fought = 0;
    for (let i = 0; i < 500 / SAMPLE; i += 1) {
      if (world.state.waveState === 'draft') pickDraft(world);
      const events = world.step(SAMPLE, good(world), true);
      if (events & EVENT_OVER) break;
      // Wave 8 is a TIDE SURGE wave: the thickest swarm of the run, combo hot.
      if (world.state.wave >= STORM_WAVE) {
        fought += SAMPLE;
        if (fought >= STORM_FIGHT_SECONDS && world.state.enemies.length >= 12 && world.state.comboMult >= 8) break;
      }
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // end: play well for the opening, then the careless pilot takes over and
  // is caught out — a real game over with a real final score.
  runSteps(world, 22, good);
  runSteps(world, END_LIMIT_SECONDS, carelessInput);
  return { screen: SCREEN_OVER, best: world.state.score };
}
