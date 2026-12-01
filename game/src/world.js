// The rules: one fixed-step world. Enemies spawn from the dark edges in
// escalating waves, the lantern-skiff shoots where the mouse points, kills
// chain a combo multiplier, near misses pay graze, every fourth wave is a
// TIDE SURGE (faster spawns, x1.5 score), and every fifth wave a boss
// arrives with its own bullet pattern. Between waves the player drafts one of
// three upgrades. Everything here is deterministic given the seed: the same
// seed and the same inputs replay the same game, which is how the screenshots
// are staged.
'use strict';

function createWorld(rng) {
  const state = {
    time: 0, score: 0, best: 0,
    lives: START_LIVES, maxLives: START_LIVES,
    wave: 0, waveState: 'idle', waveTimer: 0, banner: '', bannerTimer: 0, surge: false,
    kills: 0, shots: 0, hits: 0, grazes: 0,
    combo: 0, comboMult: 1, comboTimer: 0, bestCombo: 0,
    shake: 0, flash: 0, slowmo: 0,
    player: null, bullets: [], enemyBullets: [], enemies: [],
    particles: [], texts: [], pickups: [], spawnQueue: [],
    boss: null, bossMaxHp: 0,
    draft: [], draftPick: -1,
    fireInterval: PLAYER.fireInterval, bulletDamage: PLAYER.bulletDamage,
    spread: 0, pierce: 0, bulletSpeed: PLAYER.bulletSpeed,
    magnetRadius: 90, dashCooldown: PLAYER.dashCooldown,
    comboWindow: COMBO.window, grazePay: 25, novas: 1, ward: false, wardUsed: false,
    stats: { wavesCleared: 0, novasUsed: 0, dashes: 0, damageDealt: 0 },
  };

  function resetPlayer() {
    state.player = {
      x: VIEW.width / 2, y: VIEW.height / 2 + 140, vx: 0, vy: 0,
      angle: -Math.PI / 2, fireTimer: 0, dashTimer: 0, dashCd: 0,
      invuln: 0, dashDirX: 0, dashDirY: -1, alive: true,
    };
  }

  function reset() {
    state.time = 0; state.score = 0;
    state.lives = START_LIVES; state.maxLives = START_LIVES;
    state.wave = 0; state.waveState = 'idle'; state.waveTimer = 0;
    state.banner = ''; state.bannerTimer = 0; state.surge = false;
    state.kills = 0; state.shots = 0; state.hits = 0; state.grazes = 0;
    state.combo = 0; state.comboMult = 1; state.comboTimer = 0; state.bestCombo = 0;
    state.shake = 0; state.flash = 0; state.slowmo = 0;
    state.bullets = []; state.enemyBullets = []; state.enemies = [];
    state.particles = []; state.texts = []; state.pickups = []; state.spawnQueue = [];
    state.boss = null; state.bossMaxHp = 0;
    state.draft = []; state.draftPick = -1;
    state.fireInterval = PLAYER.fireInterval; state.bulletDamage = PLAYER.bulletDamage;
    state.spread = 0; state.pierce = 0; state.bulletSpeed = PLAYER.bulletSpeed;
    state.magnetRadius = 90; state.dashCooldown = PLAYER.dashCooldown;
    state.comboWindow = COMBO.window; state.grazePay = 25; state.novas = 1;
    state.ward = false; state.wardUsed = false;
    state.stats = { wavesCleared: 0, novasUsed: 0, dashes: 0, damageDealt: 0 };
    resetPlayer();
  }

  function addText(x, y, text, color, size) {
    state.texts.push({ x, y, text, color: color || '#fff', size: size || 16, life: 1 });
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i += 1) {
      const a = rng.next() * Math.PI * 2;
      const s = (speed || 220) * (0.3 + rng.next() * 0.9);
      state.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 0.5 + rng.next() * 0.5, maxLife: 1, size: 2 + rng.next() * 3,
        color, drag: 0.92,
      });
    }
  }

  function spawnEnemy(kind, x, y) {
    const def = ENEMIES[kind];
    const hpScale = 1 + Math.floor((state.wave - 1) / 4);
    const e = {
      kind, x, y, vx: 0, vy: 0, angle: rng.next() * Math.PI * 2,
      hp: def.hp * hpScale, maxHp: def.hp * hpScale,
      radius: def.radius, speed: def.speed * (1 + state.wave * 0.02),
      score: def.score, color: def.color, glow: def.glow,
      behavior: def.behavior, t: rng.next() * 10, fireTimer: 2 + rng.next() * 2,
      shield: kind === 'shielded', hitFlash: 0, seed: rng.next() * 100,
    };
    state.enemies.push(e);
    return e;
  }

  function spawnBoss(def) {
    const boss = {
      kind: 'boss', name: def.name, x: VIEW.width / 2, y: -80,
      vx: 0, vy: 0, angle: Math.PI / 2,
      hp: def.hp, maxHp: def.hp, radius: def.radius,
      speed: def.speed, score: def.score, color: def.color, glow: def.glow,
      behavior: 'boss', pattern: def.pattern, t: 0, fireTimer: 1.5,
      shield: false, hitFlash: 0, seed: 0, entering: true,
    };
    state.enemies.push(boss);
    state.boss = boss;
    state.bossMaxHp = def.hp;
    return boss;
  }

  function edgePoint() {
    const side = rng.int(0, 3);
    const m = 30;
    if (side === 0) return { x: rng.range(m, VIEW.width - m), y: -m };
    if (side === 1) return { x: rng.range(m, VIEW.width - m), y: VIEW.height + m };
    if (side === 2) return { x: -m, y: rng.range(m, VIEW.height - m) };
    return { x: VIEW.width + m, y: rng.range(m, VIEW.height - m) };
  }

  function startWave(n) {
    state.wave = n;
    state.waveState = 'fight';
    state.waveTimer = 0;
    state.wardUsed = false;
    const comp = waveComp(n);
    state.banner = comp.banner;
    state.bannerTimer = 2.6;
    state.surge = !!comp.surge;
    state.spawnQueue = [];
    for (const [kind, count] of comp.list) {
      if (kind === 'boss') continue; // the boss enters via the __boss__ marker
      for (let i = 0; i < count; i += 1) state.spawnQueue.push(kind);
    }
    // Shuffle the queue so the wave arrives mixed, boss last.
    for (let i = state.spawnQueue.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = state.spawnQueue[i]; state.spawnQueue[i] = state.spawnQueue[j]; state.spawnQueue[j] = tmp;
    }
    if (comp.boss) {
      state.spawnQueue.push('__boss__');
      state.pendingBoss = comp.boss;
    }
    return EVENT_NONE;
  }

  function offerDraft() {
    const pool = UPGRADES.slice();
    const picks = [];
    while (picks.length < 3 && pool.length > 0) {
      picks.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
    }
    state.draft = picks;
    state.draftPick = -1;
    state.waveState = 'draft';
  }

  function applyDraft(index) {
    const up = state.draft[index];
    if (!up) return;
    up.apply(state);
    state.draftPick = index;
    addText(state.player.x, state.player.y - 40, up.name + '!', '#8affff', 22);
    startWave(state.wave + 1);
  }

  function dropPickup(x, y, forceKind) {
    const roll = rng.next();
    const kind = forceKind || (roll < 0.72 ? 'shard' : roll < 0.88 ? 'heart' : 'nova');
    state.pickups.push({
      kind, x, y, vx: rng.range(-30, 30), vy: rng.range(10, 50),
      radius: PICKUPS[kind].radius, life: PICKUPS[kind].life, t: rng.next() * 10,
    });
  }

  function awardScore(base, x, y, label) {
    const gained = Math.round(base * state.comboMult * (state.surge ? 1.5 : 1));
    state.score += gained;
    if (label) addText(x, y, '+' + gained + (label ? ' ' + label : ''), '#ffe27a', 15);
    return gained;
  }

  function registerKill(e) {
    state.kills += 1;
    state.combo += 1;
    state.comboTimer = state.comboWindow;
    state.comboMult = Math.min(COMBO.maxMult, 1 + Math.floor(state.combo / 4));
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    awardScore(e.score, e.x, e.y, state.comboMult > 1 ? 'x' + state.comboMult : '');
    burst(e.x, e.y, e.glow, e.kind === 'boss' ? 60 : 16, 260);
    if (e.kind === 'splitter') {
      for (let i = 0; i < 3; i += 1) {
        const m = spawnEnemy('ember', e.x + rng.range(-20, 20), e.y + rng.range(-20, 20));
        m.hp = 1; m.maxHp = 1;
      }
    }
    if (e.kind === 'boss') {
      state.boss = null;
      state.flash = 0.5;
      state.shake = 18;
      awardScore(0, e.x, e.y, '');
      for (let i = 0; i < 5; i += 1) dropPickup(e.x + rng.range(-60, 60), e.y + rng.range(-40, 40), 'shard');
      dropPickup(e.x, e.y, 'nova');
    } else if (rng.chance(0.16)) {
      dropPickup(e.x, e.y);
    }
  }

  function damagePlayer() {
    const p = state.player;
    if (p.invuln > 0 || p.dashTimer > 0) return EVENT_NONE;
    if (state.ward && !state.wardUsed) {
      state.wardUsed = true;
      p.invuln = 1.2;
      addText(p.x, p.y - 34, 'WARD HELD!', '#8affff', 20);
      burst(p.x, p.y, '#8affff', 24, 300);
      return EVENT_HIT;
    }
    state.lives -= 1;
    state.combo = 0; state.comboMult = 1; state.comboTimer = 0;
    state.shake = 14; state.flash = 0.35;
    burst(p.x, p.y, '#ff5c5c', 30, 320);
    if (state.lives <= 0) {
      p.alive = false;
      return EVENT_HIT | EVENT_OVER;
    }
    p.invuln = PLAYER.invulnTime;
    return EVENT_HIT;
  }

  function detonateNova() {
    if (state.novas <= 0 || state.waveState !== 'fight') return;
    state.novas -= 1;
    state.stats.novasUsed += 1;
    state.flash = 0.6;
    state.shake = 12;
    state.enemyBullets = [];
    for (const e of state.enemies.slice()) {
      e.hp -= 8;
      burst(e.x, e.y, '#8affff', 8, 200);
      if (e.hp <= 0) registerKill(e);
    }
    state.enemies = state.enemies.filter((e) => e.hp > 0);
    addText(state.player.x, state.player.y - 50, 'NOVA!', '#8affff', 26);
  }

  function fireBullet(angle) {
    const p = state.player;
    const n = 1 + state.spread;
    const spreadStep = 0.11;
    for (let i = 0; i < n; i += 1) {
      const off = (i - (n - 1) / 2) * spreadStep;
      state.bullets.push({
        x: p.x + Math.cos(angle) * 22, y: p.y + Math.sin(angle) * 22,
        vx: Math.cos(angle + off) * state.bulletSpeed,
        vy: Math.sin(angle + off) * state.bulletSpeed,
        damage: state.bulletDamage, pierce: state.pierce, radius: 4, life: 2.1,
      });
    }
    state.shots += n;
  }

  function enemyShoot(e, speed, count, spread) {
    const p = state.player;
    const base = Math.atan2(p.y - e.y, p.x - e.x);
    for (let i = 0; i < count; i += 1) {
      const off = count === 1 ? 0 : (i - (count - 1) / 2) * (spread || 0.3);
      state.enemyBullets.push({
        x: e.x, y: e.y,
        vx: Math.cos(base + off) * speed, vy: Math.sin(base + off) * speed,
        radius: 6, life: 6, grazed: false,
      });
    }
  }

  function stepEnemy(e, dt) {
    const p = state.player;
    e.t += dt;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    switch (e.behavior) {
      case 'chase': {
        e.vx = (dx / d) * e.speed; e.vy = (dy / d) * e.speed;
        break;
      }
      case 'zigzag': {
        const wob = Math.sin(e.t * 5 + e.seed) * 120;
        e.vx = (dx / d) * e.speed + (-dy / d) * wob * 0.4;
        e.vy = (dy / d) * e.speed + (dx / d) * wob * 0.4;
        break;
      }
      case 'lunge': {
        if (e.t % 2.4 < 0.5) { e.vx = (dx / d) * e.speed * 3.2; e.vy = (dy / d) * e.speed * 3.2; }
        else { e.vx = (dx / d) * e.speed * 0.4; e.vy = (dy / d) * e.speed * 0.4; }
        break;
      }
      case 'split': case 'shield': {
        e.vx = (dx / d) * e.speed; e.vy = (dy / d) * e.speed;
        break;
      }
      case 'snipe': {
        // Keeps its distance, fires aimed shots on a timer.
        const want = 380;
        const radial = d > want + 40 ? 1 : d < want - 40 ? -1 : 0;
        e.vx = (dx / d) * e.speed * radial;
        e.vy = (dy / d) * e.speed * radial;
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && d < 700) { enemyShoot(e, 300, 1, 0); e.fireTimer = 2.2; }
        break;
      }
      case 'orbit': {
        const tang = e.t * 1.4 + e.seed;
        const cx = VIEW.width / 2, cy = VIEW.height / 2;
        const ox = e.x - cx, oy = e.y - cy;
        const od = Math.hypot(ox, oy) || 1;
        e.vx = (-oy / od) * e.speed + (ox / od) * 20;
        e.vy = (ox / od) * e.speed + (oy / od) * 20;
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          for (let i = 0; i < 3; i += 1) {
            const a = tang + (i * Math.PI * 2) / 3;
            state.enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, radius: 6, life: 6, grazed: false });
          }
          e.fireTimer = 2.8;
        }
        break;
      }
      case 'mine': {
        // Drifts toward the player, slowly from afar, fast up close — a mine
        // left alone is a threat that comes to you, never a stalemate.
        const pull = d < 220 ? 2.4 : 0.9;
        e.vx = (dx / d) * e.speed * pull;
        e.vy = (dy / d) * e.speed * pull;
        break;
      }
      case 'boss': {
        if (e.entering) {
          e.y += 60 * dt;
          if (e.y >= 230) e.entering = false;
          break;
        }
        e.x = VIEW.width / 2 + Math.sin(e.t * 0.5) * 380;
        e.y = 230 + Math.sin(e.t * 0.9) * 35;
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          if (e.pattern === 'ring') {
            for (let i = 0; i < 14; i += 1) {
              const a = (i / 14) * Math.PI * 2 + e.t;
              state.enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, radius: 7, life: 7, grazed: false });
            }
            e.fireTimer = 2.6;
          } else if (e.pattern === 'spiral') {
            for (let i = 0; i < 5; i += 1) {
              const a = e.t * 2 + (i * Math.PI * 2) / 5;
              state.enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, radius: 7, life: 7, grazed: false });
            }
            e.fireTimer = 0.55;
          } else {
            enemyShoot(e, 260, 5, 0.28);
            e.fireTimer = 1.9;
          }
        }
        break;
      }
      default: break;
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    // Soft walls keep enemies on screen except while entering.
    if (e.behavior !== 'boss') {
      e.x = clamp(e.x, -40, VIEW.width + 40);
      e.y = clamp(e.y, -40, VIEW.height + 40);
    }
  }

  function step(dt, input, demo) {
    let events = EVENT_NONE;
    state.time += dt;
    if (state.bannerTimer > 0) state.bannerTimer -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 30);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.combo = 0; state.comboMult = 1; }
    }

    if (state.waveState === 'idle') {
      startWave(1);
    }

    const p = state.player;
    if (state.waveState === 'fight' && p.alive) {
      // Spawning: a steady trickle from the queue, in bursts while it is long,
      // so a wave arrives as a swarm rather than a queue. Surge waves arrive
      // twice as fast, in threes.
      state.waveTimer += dt;
      const spawnInterval = state.surge ? 0.09 : 0.18;
      if (state.spawnQueue.length > 0 && state.waveTimer > spawnInterval) {
        state.waveTimer = 0;
        const burst = state.surge ? 3 : state.spawnQueue.length > 10 ? 2 : 1;
        for (let n = 0; n < burst && state.spawnQueue.length > 0; n += 1) {
          const next = state.spawnQueue.shift();
          if (next === '__boss__') {
            spawnBoss(state.pendingBoss);
            events |= EVENT_BOSS;
          } else {
            const pt = edgePoint();
            spawnEnemy(next, pt.x, pt.y);
          }
        }
      }

      // Movement and dash.
      if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        p.x += p.dashDirX * PLAYER.dashSpeed * dt;
        p.y += p.dashDirY * PLAYER.dashSpeed * dt;
        if (rng.chance(0.6)) state.particles.push({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.3, maxLife: 0.3, size: 5, color: '#8affff', drag: 1 });
      } else {
        p.vx += input.moveX * PLAYER.accel * dt;
        p.vy += input.moveY * PLAYER.accel * dt;
        p.vx *= Math.pow(PLAYER.drag, dt * 60);
        p.vy *= Math.pow(PLAYER.drag, dt * 60);
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > PLAYER.maxSpeed) { p.vx *= PLAYER.maxSpeed / sp; p.vy *= PLAYER.maxSpeed / sp; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (input.dash && p.dashCd <= 0 && (input.moveX !== 0 || input.moveY !== 0)) {
        p.dashCd = state.dashCooldown;
        p.dashTimer = PLAYER.dashTime;
        const len = Math.hypot(input.moveX, input.moveY) || 1;
        p.dashDirX = input.moveX / len; p.dashDirY = input.moveY / len;
        state.stats.dashes += 1;
      }
      p.x = clamp(p.x, 24, VIEW.width - 24);
      p.y = clamp(p.y, 24, VIEW.height - 24);
      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.invuln > 0) p.invuln -= dt;
      p.angle = Math.atan2(input.aimY - p.y, input.aimX - p.x);

      // Firing.
      p.fireTimer -= dt;
      if (input.firing && p.fireTimer <= 0) {
        p.fireTimer = state.fireInterval;
        fireBullet(p.angle);
      }

      // Enemies.
      for (const e of state.enemies) stepEnemy(e, dt);

      // Player bullets vs enemies.
      for (const b of state.bullets) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        for (const e of state.enemies) {
          if (e.hp <= 0 || b.life <= 0) continue;
          const rr = e.radius + b.radius;
          if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
            if (e.shield) { e.shield = false; burst(e.x, e.y, '#7fd4ff', 10, 200); }
            else {
              e.hp -= b.damage;
              e.hitFlash = 0.12;
              state.hits += 1;
              state.stats.damageDealt += b.damage;
              burst(b.x, b.y, '#ffe27a', 3, 120);
              if (e.hp <= 0) registerKill(e);
            }
            if (b.pierce > 0) { b.pierce -= 1; } else { b.life = 0; }
            break;
          }
        }
      }
      state.bullets = state.bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < VIEW.width + 20 && b.y > -20 && b.y < VIEW.height + 20);
      state.enemies = state.enemies.filter((e) => e.hp > 0);

      // Enemy bullets vs player, with graze paying for near misses.
      for (const b of state.enemyBullets) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        const d2 = dist2(b.x, b.y, p.x, p.y);
        const hitR = PLAYER.radius + b.radius - 4;
        if (d2 < hitR * hitR) {
          b.life = 0;
          const ev = damagePlayer();
          events |= ev;
          if (ev & EVENT_OVER) return events;
        } else if (!b.grazed && d2 < PLAYER.grazeRadius * PLAYER.grazeRadius) {
          b.grazed = true;
          state.grazes += 1;
          state.score += state.grazePay;
          addText(b.x, b.y, '+' + state.grazePay + ' GRAZE', '#8affff', 13);
          events |= EVENT_GRAZE;
        }
      }
      state.enemyBullets = state.enemyBullets.filter((b) => b.life > 0 && b.x > -30 && b.x < VIEW.width + 30 && b.y > -30 && b.y < VIEW.height + 30);

      // Enemies touching the player.
      for (const e of state.enemies) {
        const rr = e.radius + PLAYER.radius - 4;
        if (dist2(e.x, e.y, p.x, p.y) < rr * rr) {
          if (e.kind === 'mine') { e.hp = 0; burst(e.x, e.y, '#ff9d5c', 24, 300); }
          const ev = damagePlayer();
          events |= ev;
          if (e.kind !== 'mine') { e.x += (e.x - p.x) * 0.4; e.y += (e.y - p.y) * 0.4; }
          if (ev & EVENT_OVER) return events;
          break;
        }
      }
      state.enemies = state.enemies.filter((e) => e.hp > 0);

      // Pickups drift, magnetise toward the player, and get collected.
      for (const pk of state.pickups) {
        pk.t += dt; pk.life -= dt;
        pk.x += pk.vx * dt; pk.y += pk.vy * dt;
        pk.vx *= 0.98; pk.vy *= 0.98;
        const d = Math.hypot(p.x - pk.x, p.y - pk.y) || 1;
        if (d < state.magnetRadius) {
          pk.x += ((p.x - pk.x) / d) * 320 * dt;
          pk.y += ((p.y - pk.y) / d) * 320 * dt;
        }
        if (d < PLAYER.radius + pk.radius + 6) {
          pk.life = 0;
          if (pk.kind === 'shard') {
            state.score += PICKUPS.shard.score * state.comboMult;
            state.comboTimer = Math.min(state.comboWindow, state.comboTimer + 0.4);
          } else if (pk.kind === 'heart') {
            state.lives = Math.min(state.maxLives, state.lives + 1);
            addText(p.x, p.y - 34, '+1 LIFE', '#ff5c8a', 20);
          } else if (pk.kind === 'nova') {
            state.novas = Math.min(3, state.novas + 1);
            addText(p.x, p.y - 34, '+1 NOVA', '#8affff', 20);
          }
          events |= EVENT_PICKUP;
        }
      }
      state.pickups = state.pickups.filter((pk) => pk.life > 0);

      // Wave clear: queue empty, no enemies, no boss.
      if (state.spawnQueue.length === 0 && state.enemies.length === 0) {
        const bonus = 100 * state.wave + state.lives * 50;
        state.score += bonus;
        state.stats.wavesCleared += 1;
        addText(VIEW.width / 2, VIEW.height / 2 - 60, 'WAVE ' + state.wave + ' CLEAR  +' + bonus, '#ffe27a', 26);
        state.waveState = 'clear';
        state.waveTimer = 0;
        events |= EVENT_WAVE_CLEAR;
        offerDraft();
      }
    }

    // Particles and floating texts always animate.
    for (const pt of state.particles) {
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vx *= pt.drag; pt.vy *= pt.drag;
      pt.life -= dt;
    }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const t of state.texts) { t.y -= 34 * dt; t.life -= dt * 0.8; }
    state.texts = state.texts.filter((t) => t.life > 0);

    return events;
  }

  return {
    state, reset, step, applyDraft, detonateNova, startWave,
    get accuracy() { return state.shots === 0 ? 0 : state.hits / state.shots; },
  };
}
