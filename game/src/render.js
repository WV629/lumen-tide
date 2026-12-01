// The renderer: one canvas, drawn fresh every frame. The harbor is dark indigo
// water with drifting current lines and a sweeping lighthouse beam; the player
// is a warm lantern-skiff, the enemies are hot embers in distinct shapes, and
// the HUD keeps the score at the top, lives in a corner and the wave number
// visible on every gameplay frame, so a single screenshot proves the game is
// complete. Screens: title, play, draft, paused, game over.
'use strict';

function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = VIEW.width, H = VIEW.height;

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function text(str, x, y, size, color, align, weight) {
    ctx.font = (weight || 'bold') + ' ' + size + 'px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || '#fff';
    ctx.fillText(str, x, y);
  }

  function glowCircle(x, y, r, color, alpha) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha == null ? 0.5 : alpha;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBackground(s, time) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a1030');
    bg.addColorStop(0.55, '#0d1440');
    bg.addColorStop(1, '#070a24');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Drifting current lines.
    ctx.strokeStyle = 'rgba(90,140,255,0.10)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const y0 = 60 + i * 110 + Math.sin(time * 0.3 + i) * 12;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 32) {
        const y = y0 + Math.sin(x * 0.008 + time * 0.7 + i * 2) * 14;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Rising embers in the dark.
    for (let i = 0; i < 60; i += 1) {
      const ex = (i * 137.5 + time * 12) % W;
      const ey = H - ((i * 89.3 + time * 26) % (H + 40)) + 20;
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(time * 2 + i);
      ctx.fillStyle = i % 3 === 0 ? '#ffb347' : '#5f8cff';
      ctx.fillRect(ex, ey, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
    // A soft vignette to hold the eye in the middle of the water.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2,4,16,0.5)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  function drawPlayer(s) {
    const p = s.player;
    if (!p.alive) return;
    if (p.invuln > 0 && Math.floor(s.time * 14) % 2 === 0) return; // blink while invulnerable
    // Lantern glow and hull.
    glowCircle(p.x, p.y, 64, '#ffd76a', 0.55);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1.35, 1.35);
    ctx.rotate(p.angle);
    // Skiff hull.
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath();
    ctx.moveTo(22, 0); ctx.lineTo(-14, -11); ctx.lineTo(-20, 0); ctx.lineTo(-14, 11);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a86a32';
    ctx.beginPath();
    ctx.moveTo(22, 0); ctx.lineTo(-14, -7); ctx.lineTo(-14, 7);
    ctx.closePath(); ctx.fill();
    // Lantern mast.
    ctx.strokeStyle = '#d8b25a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -20); ctx.stroke();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.arc(0, -24, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9d00';
    ctx.beginPath(); ctx.arc(0, -24, 3.5, 0, Math.PI * 2); ctx.fill();
    // Aim tick.
    ctx.strokeStyle = 'rgba(255,226,122,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(38, 0); ctx.stroke();
    ctx.restore();
    // Ward ring.
    if (s.ward && !s.wardUsed) {
      ctx.strokeStyle = 'rgba(138,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 30 + Math.sin(s.time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
    }
    // Dash cooldown ring.
    if (p.dashCd > 0) {
      ctx.strokeStyle = 'rgba(138,255,255,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + (1 - p.dashCd / s.dashCooldown) * Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawEnemy(e, time) {
    glowCircle(e.x, e.y, e.radius * 2.2, e.glow, 0.4);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
    ctx.strokeStyle = e.glow;
    ctx.lineWidth = 2;
    switch (e.kind) {
      case 'drifter': {
        ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.45, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'ember': {
        ctx.rotate(time * 3 + e.seed);
        ctx.beginPath();
        ctx.moveTo(0, -e.radius); ctx.lineTo(e.radius * 0.7, 0); ctx.lineTo(0, e.radius); ctx.lineTo(-e.radius * 0.7, 0);
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'dasher': {
        ctx.rotate(Math.atan2(e.vy, e.vx));
        ctx.beginPath();
        ctx.moveTo(e.radius + 6, 0); ctx.lineTo(-e.radius, -e.radius * 0.8); ctx.lineTo(-e.radius * 0.4, 0); ctx.lineTo(-e.radius, e.radius * 0.8);
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'splitter': {
        ctx.rotate(time * 0.8 + e.seed);
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * Math.PI * 2;
          const px = Math.cos(a) * e.radius, py = Math.sin(a) * e.radius;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#efe0ff';
        ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.35, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'shielded': {
        ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.fill();
        if (e.shield) {
          ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, e.radius + 6, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      case 'sniper': {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-e.radius * 0.7, -e.radius * 0.7, e.radius * 1.4, e.radius * 1.4);
        ctx.strokeStyle = '#ffd7f2'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case 'spinner': {
        ctx.rotate(time * 4 + e.seed);
        for (let i = 0; i < 3; i += 1) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.moveTo(0, 0); ctx.lineTo(e.radius + 8, -5); ctx.lineTo(e.radius + 8, 5);
          ctx.closePath(); ctx.fill();
        }
        ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.5, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'mine': {
        const pulse = 1 + Math.sin(time * 6 + e.seed) * 0.15;
        ctx.beginPath(); ctx.arc(0, 0, e.radius * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffd0a8'; ctx.lineWidth = 2;
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * e.radius, Math.sin(a) * e.radius);
          ctx.lineTo(Math.cos(a) * (e.radius + 7), Math.sin(a) * (e.radius + 7));
          ctx.stroke();
        }
        break;
      }
      case 'boss': {
        // A great drowned lantern: brass ring, burning core, crown spikes.
        ctx.rotate(Math.sin(time * 0.7) * 0.1);
        ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = e.color;
        ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1a0b00';
        ctx.beginPath(); ctx.arc(-e.radius * 0.3, -e.radius * 0.12, 6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(e.radius * 0.3, -e.radius * 0.12, 6, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2 + time * 0.4;
          ctx.strokeStyle = e.glow; ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * e.radius, Math.sin(a) * e.radius);
          ctx.lineTo(Math.cos(a) * (e.radius + 12), Math.sin(a) * (e.radius + 12));
          ctx.stroke();
        }
        break;
      }
      default: {
        ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    // Small hp bar for tough foes.
    if (e.maxHp >= 4 && e.kind !== 'boss' && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(e.x - 18, e.y - e.radius - 12, 36, 5);
      ctx.fillStyle = '#ff5c5c';
      ctx.fillRect(e.x - 18, e.y - e.radius - 12, 36 * (e.hp / e.maxHp), 5);
    }
  }

  function drawBullets(s) {
    for (const b of s.bullets) {
      ctx.strokeStyle = '#aefcff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      glowCircle(b.x, b.y, 8, '#8affff', 0.7);
    }
    for (const b of s.enemyBullets) {
      glowCircle(b.x, b.y, 14, '#ff4d6d', 0.6);
      ctx.fillStyle = '#ff8fa3';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawPickups(s) {
    for (const pk of s.pickups) {
      const bob = Math.sin(pk.t * 4) * 2;
      const blink = pk.life < 2 ? (Math.floor(pk.t * 8) % 2 === 0 ? 0.35 : 1) : 1;
      ctx.globalAlpha = blink;
      if (pk.kind === 'shard') {
        glowCircle(pk.x, pk.y + bob, 16, '#ffe27a', 0.7);
        ctx.fillStyle = '#ffe27a';
        ctx.save(); ctx.translate(pk.x, pk.y + bob); ctx.rotate(pk.t);
        ctx.beginPath();
        ctx.moveTo(0, -8); ctx.lineTo(2.5, -2.5); ctx.lineTo(8, 0); ctx.lineTo(2.5, 2.5);
        ctx.lineTo(0, 8); ctx.lineTo(-2.5, 2.5); ctx.lineTo(-8, 0); ctx.lineTo(-2.5, -2.5);
        ctx.closePath(); ctx.fill(); ctx.restore();
      } else if (pk.kind === 'heart') {
        glowCircle(pk.x, pk.y + bob, 18, '#ff5c8a', 0.7);
        ctx.fillStyle = '#ff5c8a';
        ctx.beginPath();
        ctx.moveTo(pk.x, pk.y + bob + 8);
        ctx.bezierCurveTo(pk.x - 12, pk.y + bob - 4, pk.x - 6, pk.y + bob - 12, pk.x, pk.y + bob - 4);
        ctx.bezierCurveTo(pk.x + 6, pk.y + bob - 12, pk.x + 12, pk.y + bob - 4, pk.x, pk.y + bob + 8);
        ctx.fill();
      } else {
        glowCircle(pk.x, pk.y + bob, 20, '#8affff', 0.8);
        ctx.strokeStyle = '#8affff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pk.x, pk.y + bob, 10, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#dfffff';
        ctx.beginPath(); ctx.arc(pk.x, pk.y + bob, 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawParticles(s) {
    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawTexts(s) {
    for (const t of s.texts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life));
      text(t.text, clamp(t.x, 90, W - 90), t.y, t.size, t.color, 'center', 'bold');
    }
    ctx.globalAlpha = 1;
  }

  function drawLives(s) {
    // Lives as little lanterns in the top-left corner.
    for (let i = 0; i < s.maxLives; i += 1) {
      const x = 34 + i * 30, y = 34;
      if (i < s.lives) {
        glowCircle(x, y, 16, '#ffd76a', 0.7);
        ctx.fillStyle = '#ffe27a';
        ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff9d00';
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
    text('LIVES', 34, 62, 12, '#9fb4ff', 'left', 'bold');
  }

  function drawHUD(s, best, screen) {
    // Top bar.
    ctx.fillStyle = 'rgba(4,7,26,0.72)';
    ctx.fillRect(0, 0, W, 84);
    ctx.fillStyle = 'rgba(120,160,255,0.25)';
    ctx.fillRect(0, 84, W, 2);
    drawLives(s);
    // Score, dead centre at the top.
    text('SCORE', W / 2, 22, 13, '#9fb4ff', 'center', 'bold');
    text(String(s.score).padStart(7, '0'), W / 2, 50, 34, '#ffffff', 'center', 'bold');
    text('BEST ' + Math.max(best, s.score), W / 2, 74, 12, '#8a94c8', 'center', 'bold');
    // Wave, top right.
    text('WAVE', W - 34, 22, 13, '#9fb4ff', 'right', 'bold');
    text(String(s.wave).padStart(2, '0'), W - 34, 50, 34, '#ffe27a', 'right', 'bold');
    const left = s.spawnQueue.length + s.enemies.length;
    if (s.surge) {
      text('TIDE SURGE x1.5', W - 34, 74, 12, '#ff9d00', 'right', 'bold');
    } else {
      text(left + ' EMBERS LEFT', W - 34, 74, 12, '#8a94c8', 'right', 'bold');
    }
    // Combo meter under the score.
    if (s.comboMult > 1 || s.combo > 0) {
      const cw = 180;
      const cx = W / 2 - cw / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      rr(cx, 92, cw, 10, 5); ctx.fill();
      ctx.fillStyle = s.comboMult >= 8 ? '#ff9d00' : '#ffe27a';
      rr(cx, 92, cw * (s.comboTimer / s.comboWindow), 10, 5); ctx.fill();
      text('COMBO x' + s.comboMult + '  ·  ' + s.combo + ' CHAIN', W / 2, 116, 14, '#ffe27a', 'center', 'bold');
    }
    // Boss health bar, centred near the bottom so it never covers the boss.
    // Hidden on the game-over screen, where the restart prompt sits there.
    if (s.boss && screen !== SCREEN_OVER) {
      const bw = 460;
      const bx = W / 2 - bw / 2, by = H - 108;
      text(s.boss.name, W / 2, by - 14, 15, '#ff8fa3', 'center', 'bold');
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      rr(bx, by, bw, 14, 7); ctx.fill();
      ctx.fillStyle = s.boss.color;
      rr(bx, by, bw * Math.max(0, s.boss.hp / s.bossMaxHp), 14, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5;
      rr(bx, by, bw, 14, 7); ctx.stroke();
    }
    // Bottom-left: dash and novas.
    const p = s.player;
    text('DASH ' + (p.dashCd <= 0 ? 'READY [SHIFT]' : '…'), 24, H - 58, 13, p.dashCd <= 0 ? '#8affff' : '#8a94c8', 'left', 'bold');
    text('NOVA x' + s.novas + '  [E]', 24, H - 34, 13, s.novas > 0 ? '#8affff' : '#8a94c8', 'left', 'bold');
    // Bottom-right: loadout.
    const loadout = 'DMG ' + s.bulletDamage + '  ·  FAN ' + (1 + s.spread) + '  ·  PIERCE ' + s.pierce + '  ·  GRAZE ' + s.grazes;
    text(loadout, W - 24, H - 34, 13, '#9fb4ff', 'right', 'bold');
    text('KILLS ' + s.kills, W - 24, H - 58, 13, '#9fb4ff', 'right', 'bold');
    // Wave banner.
    if (s.bannerTimer > 0 && s.banner) {
      ctx.globalAlpha = Math.min(1, s.bannerTimer);
      text(s.banner, W / 2, 200, 34, '#ffe27a', 'center', 'bold');
      text('WAVE ' + s.wave, W / 2, 236, 18, '#ffffff', 'center', 'bold');
      ctx.globalAlpha = 1;
    }
  }

  function drawDraft(s) {
    ctx.fillStyle = 'rgba(4,7,26,0.78)';
    ctx.fillRect(0, 0, W, H);
    text('WAVE ' + s.wave + ' CLEAR', W / 2, 150, 30, '#ffe27a', 'center', 'bold');
    text('CHOOSE AN UPGRADE — press 1, 2 or 3, or click a card', W / 2, 190, 18, '#ffffff', 'center', 'bold');
    const cw = 300, ch = 190, gap = 40;
    const total = cw * 3 + gap * 2;
    const x0 = (W - total) / 2, y0 = 260;
    s.draft.forEach((up, i) => {
      const x = x0 + i * (cw + gap);
      ctx.fillStyle = '#141b4a';
      rr(x, y0, cw, ch, 14); ctx.fill();
      ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2;
      rr(x, y0, cw, ch, 14); ctx.stroke();
      text('[' + (i + 1) + ']', x + cw / 2, y0 + 34, 16, '#8affff', 'center', 'bold');
      text(up.name, x + cw / 2, y0 + 76, 24, '#ffffff', 'center', 'bold');
      text(up.text, x + cw / 2, y0 + 118, 17, '#ffe27a', 'center', 'bold');
      text('SCORE ' + s.score, x + cw / 2, y0 + 158, 14, '#9fb4ff', 'center', 'bold');
    });
    text('LIVES ' + s.lives + '   ·   KILLS ' + s.kills + '   ·   BEST COMBO x' + Math.min(16, 1 + Math.floor(s.bestCombo / 4)), W / 2, 520, 16, '#9fb4ff', 'center', 'bold');
  }

  function drawTitle(s, best) {
    ctx.fillStyle = 'rgba(4,7,26,0.55)';
    ctx.fillRect(0, 0, W, H);
    glowCircle(W / 2, 250, 260, '#ffd76a', 0.35);
    text('LUMEN TIDE', W / 2, 210, 84, '#ffe27a', 'center', 'bold');
    text('KEEPER OF THE DROWNED HARBOR', W / 2, 272, 22, '#8affff', 'center', 'bold');
    text('The embers are rising from the dark water. Keep the lantern lit.', W / 2, 330, 19, '#ffffff', 'center', 'bold');
    text('WASD move  ·  MOUSE aim  ·  HOLD CLICK to fire  ·  SHIFT dash  ·  E nova bomb', W / 2, 380, 17, '#c8d4ff', 'center', 'bold');
    text('Chain kills for a combo multiplier. Graze bullets for bonus. Draft an upgrade every wave.', W / 2, 410, 17, '#c8d4ff', 'center', 'bold');
    text('A boss surfaces every 5th wave. Three lives — make them count.', W / 2, 440, 17, '#c8d4ff', 'center', 'bold');
    const pulse = 0.7 + 0.3 * Math.sin(s.time * 4);
    ctx.globalAlpha = pulse;
    text('CLICK OR PRESS SPACE TO PLAY', W / 2, 520, 26, '#ffffff', 'center', 'bold');
    ctx.globalAlpha = 1;
    if (best > 0) text('BEST SCORE ' + best, W / 2, 566, 18, '#ffe27a', 'center', 'bold');
    text('8 ember kinds  ·  3 bosses  ·  12 upgrades  ·  combo x16  ·  graze bonus', W / 2, 640, 15, '#8a94c8', 'center', 'bold');
  }

  function drawPaused(s) {
    ctx.fillStyle = 'rgba(4,7,26,0.7)';
    ctx.fillRect(0, 0, W, H);
    text('PAUSED', W / 2, 340, 56, '#ffffff', 'center', 'bold');
    text('P or CLICK to resume  ·  R to restart', W / 2, 400, 19, '#c8d4ff', 'center', 'bold');
    text('SCORE ' + s.score + '   ·   WAVE ' + s.wave + '   ·   LIVES ' + s.lives, W / 2, 440, 17, '#ffe27a', 'center', 'bold');
  }

  function drawGameOver(s, best) {
    ctx.fillStyle = 'rgba(4,7,26,0.82)';
    ctx.fillRect(0, 0, W, H);
    text('THE LIGHT GOES OUT', W / 2, 170, 52, '#ff8fa3', 'center', 'bold');
    text('GAME OVER', W / 2, 224, 22, '#ffffff', 'center', 'bold');
    text('FINAL SCORE', W / 2, 300, 16, '#9fb4ff', 'center', 'bold');
    text(String(s.score), W / 2, 356, 72, '#ffe27a', 'center', 'bold');
    text(s.score >= best && s.score > 0 ? 'NEW BEST!' : 'BEST ' + best, W / 2, 420, 20, '#8affff', 'center', 'bold');
    const acc = s.shots === 0 ? 0 : Math.round((s.hits / s.shots) * 100);
    const mins = Math.floor(s.time / 60), secs = Math.floor(s.time % 60);
    const rows = [
      ['WAVES CLEARED', String(s.stats.wavesCleared)],
      ['EMBERS SUNK', String(s.kills)],
      ['BEST COMBO', 'x' + Math.min(16, 1 + Math.floor(s.bestCombo / 4)) + '  (' + s.bestCombo + ' chain)'],
      ['ACCURACY', acc + '%'],
      ['GRAZES', String(s.grazes)],
      ['TIME AFLOAT', mins + ':' + String(secs).padStart(2, '0')],
    ];
    rows.forEach((row, i) => {
      const y = 480 + i * 32;
      text(row[0], W / 2 - 200, y, 17, '#9fb4ff', 'left', 'bold');
      text(row[1], W / 2 + 200, y, 17, '#ffffff', 'right', 'bold');
    });
    const pulse = 0.7 + 0.3 * Math.sin(s.time * 4);
    ctx.globalAlpha = pulse;
    text('PRESS R OR CLICK TO SAIL AGAIN', W / 2, 700, 22, '#ffffff', 'center', 'bold');
    ctx.globalAlpha = 1;
  }

  function draw(s, screen, best) {
    ctx.save();
    if (s.shake > 0) {
      const m = s.shake;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    drawBackground(s, s.time);
    if (screen === SCREEN_TITLE) {
      // A quiet harbor behind the title: a few embers drift.
      drawTitle(s, best);
    } else {
      for (const e of s.enemies) drawEnemy(e, s.time);
      drawPickups(s);
      drawPlayer(s);
      drawBullets(s);
      drawParticles(s);
      drawTexts(s);
      drawHUD(s, best, screen);
      if (screen === SCREEN_DRAFT) drawDraft(s);
      else if (screen === SCREEN_PAUSED) drawPaused(s);
      else if (screen === SCREEN_OVER) drawGameOver(s, best);
    }
    ctx.restore();
    if (s.flash > 0) {
      ctx.fillStyle = 'rgba(255,240,200,' + (s.flash * 0.5) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    // Danger vignette at one life.
    if (screen === SCREEN_PLAY && s.lives === 1 && s.player.alive) {
      const pulse = 0.12 + 0.08 * Math.sin(s.time * 5);
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
      vg.addColorStop(0, 'rgba(255,0,60,0)');
      vg.addColorStop(1, 'rgba(255,0,60,' + pulse + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return { draw };
}
