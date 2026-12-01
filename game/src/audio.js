// Synthesised sound: every effect is an oscillator or a noise burst made in
// WebAudio, so the game ships no audio files and loads nothing over the net.
// All calls are safe before any user gesture: the context is created lazily
// and every method guards on it, so a headless screenshot run stays silent.
'use strict';

function createAudio() {
  let ctx = null;
  let master = null;
  let musicTimer = null;
  let muted = false;
  let step = 0;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const c = ensure();
    if (!c || c.state === 'suspended') return;
    try {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), c.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.12, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g); g.connect(master);
      o.start(); o.stop(c.currentTime + dur);
    } catch (e) { /* audio is cosmetic; never break the game */ }
  }

  function noise(dur, vol, low) {
    if (muted) return;
    const c = ensure();
    if (!c || c.state === 'suspended') return;
    try {
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = low || 1200;
      const g = c.createGain();
      g.gain.value = vol || 0.2;
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
    } catch (e) { /* cosmetic */ }
  }

  // A slow minor arpeggio underneath the game; one quiet note per beat.
  const BASS = [110, 130.8, 98, 146.8, 110, 164.8, 98, 123.5];
  function startMusic() {
    if (musicTimer || muted) return;
    musicTimer = setInterval(() => {
      if (muted) return;
      const c = ensure();
      if (!c || c.state === 'suspended') return;
      tone(BASS[step % BASS.length], 0.5, 'triangle', 0.05);
      if (step % 4 === 2) tone(BASS[step % BASS.length] * 2, 0.3, 'sine', 0.03);
      step += 1;
    }, 320);
  }

  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); startMusic(); },
    shoot() { tone(880, 0.07, 'square', 0.05, 320); },
    explode() { noise(0.25, 0.25, 900); tone(160, 0.2, 'sawtooth', 0.1, 40); },
    hit() { noise(0.3, 0.3, 500); tone(90, 0.35, 'sawtooth', 0.16, 30); },
    pickup() { tone(660, 0.08, 'sine', 0.1, 990); },
    graze() { tone(1320, 0.05, 'sine', 0.06, 1760); },
    waveClear() { tone(523, 0.15, 'triangle', 0.12); setTimeout(() => tone(784, 0.2, 'triangle', 0.12), 120); },
    boss() { tone(220, 0.4, 'sawtooth', 0.14, 110); tone(233, 0.4, 'sawtooth', 0.14, 116); },
    dash() { noise(0.12, 0.1, 2400); },
    nova() { noise(0.6, 0.3, 600); tone(440, 0.5, 'sine', 0.12, 55); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
  };
}
