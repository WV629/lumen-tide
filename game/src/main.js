// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// play, draft, paused and game over. Restart is instant: R or a click on the
// game-over screen starts a fresh run at once.
//
// ?seed=N fixes the spawn pattern. ?shot=cover|boss|storm|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
'use strict';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
const input = createInput(canvas, audio);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch (e) {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch (e) {
    // Storage can be off (private windows): the best score lasts this visit.
  }
}

let best = readBest();
let screen = SCREEN_TITLE;
let accumulator = 0;

function announce(message) {
  status.textContent = message;
}

function startGame() {
  world.reset();
  accumulator = 0;
  screen = SCREEN_PLAY;
  announce('Playing. ' + START_LIVES + ' lives. Wave 1.');
}

function endGame() {
  screen = SCREEN_OVER;
  if (world.state.score > best) {
    best = world.state.score;
    saveBest(best);
  }
  announce('Game over. Score ' + world.state.score + '. Best ' + best + '.');
}

function handleActions() {
  const actions = input.takeActions();
  if (actions & ACTION_NOVA) {
    if (screen === SCREEN_PLAY) world.detonateNova();
  }
  if (actions & ACTION_RESTART) {
    if (screen !== SCREEN_TITLE) startGame();
    return;
  }
  if (actions & ACTION_CONFIRM) {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
    else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
    return;
  }
  if (actions & ACTION_PAUSE) {
    if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
    else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
  }
}

// Draft cards: keys 1/2/3, or a click on a card.
window.addEventListener('keydown', (e) => {
  if (screen !== SCREEN_DRAFT) return;
  const n = Number.parseInt(e.key, 10);
  if (n >= 1 && n <= 3 && world.state.draft[n - 1]) {
    world.applyDraft(n - 1);
    screen = SCREEN_PLAY;
  }
});
canvas.addEventListener('click', () => {
  if (screen !== SCREEN_DRAFT) return;
  // The click position is read from the last mouse position the input saw.
  const rect = canvas.getBoundingClientRect();
  // Recompute from the event's coordinates via a stored point: input tracks
  // the mouse, so use its last aim as the click point.
  const aim = input.read();
  const cw = 300, ch = 190, gap = 40;
  const total = cw * 3 + gap * 2;
  const x0 = (VIEW.width - total) / 2, y0 = 260;
  for (let i = 0; i < 3; i += 1) {
    const x = x0 + i * (cw + gap);
    if (aim.aimX >= x && aim.aimX <= x + cw && aim.aimY >= y0 && aim.aimY <= y0 + ch) {
      world.applyDraft(i);
      screen = SCREEN_PLAY;
      return;
    }
  }
  void rect;
});

function step() {
  if (screen === SCREEN_TITLE) return;
  const inp = input.read();
  const events = world.step(STEP, inp, false);
  if (events & EVENT_HIT) audio.hit();
  if (events & EVENT_PICKUP) audio.pickup();
  if (events & EVENT_GRAZE) audio.graze();
  if (events & EVENT_BOSS) audio.boss();
  if (events & EVENT_WAVE_CLEAR) audio.waveClear();
  if (world.state.waveState === 'draft' && screen === SCREEN_PLAY) {
    screen = SCREEN_DRAFT;
    announce('Wave clear. Choose an upgrade.');
  }
  if (events & EVENT_OVER) endGame();
  else if (events & EVENT_HIT) {
    announce(world.state.lives === 1 ? 'Hit. 1 life left.' : 'Hit. ' + world.state.lives + ' lives left.');
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const last = frame.last ?? now;
  frame.last = now;
  const dt = Math.min((now - last) / 1000, MAX_FRAME);
  accumulator += dt;
  handleActions();
  if (screen === SCREEN_PLAY) {
    while (accumulator >= STEP && screen === SCREEN_PLAY) {
      step();
      accumulator -= STEP;
    }
  } else {
    // Ambient animation keeps running on title, draft, pause and game over.
    world.state.time += dt;
    accumulator = 0;
  }
  renderer.draw(world.state, screen, best);
}

// Leaving the tab pauses a running game rather than letting embers close in unseen.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === SCREEN_PLAY) {
    screen = SCREEN_PAUSED;
    announce('Paused.');
  }
});

function runShot(name) {
  const staged = stageShot(name, world);
  best = Math.max(best, staged.best);
  screen = staged.screen;
  renderer.draw(world.state, screen, best);
  renderer.draw(world.state, screen, best);
  window.__shotReady = true;
}

if (shot) {
  runShot(shot);
} else {
  announce('Lumen Tide. Press Space or click to start.');
  requestAnimationFrame(frame);
}
