// Keyboard and mouse: WASD/arrows move, the mouse aims, holding click or
// Space fires, Shift dashes, E detonates a nova, P pauses, R restarts, M mutes.
// The world reads one plain input object per step, so the screenshot autopilot
// can drive the same interface as a human.
'use strict';

const ACTION_NONE = 0;
const ACTION_CONFIRM = 1;
const ACTION_PAUSE = 2;
const ACTION_RESTART = 4;
const ACTION_NOVA = 8;
const ACTION_MUTE = 16;

function createInput(canvas, audio) {
  const keys = {};
  let mouseX = VIEW.width / 2;
  let mouseY = VIEW.height / 2 - 120;
  let mouseDown = false;
  let actions = ACTION_NONE;

  function keyDown(e) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    if (e.repeat) return;
    keys[k] = true;
    if (k === ' ' || k === 'Enter') actions |= ACTION_CONFIRM;
    if (k === 'p' || k === 'Escape') actions |= ACTION_PAUSE;
    if (k === 'r') actions |= ACTION_RESTART;
    if (k === 'e') actions |= ACTION_NOVA;
    if (k === 'm' && audio) audio.toggleMute();
    if (audio) audio.unlock();
  }
  function keyUp(e) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = false;
  }
  function mouseMove(e) {
    const r = canvas.getBoundingClientRect();
    mouseX = (e.clientX - r.left) * (VIEW.width / r.width);
    mouseY = (e.clientY - r.top) * (VIEW.height / r.height);
  }
  function mouseDownFn(e) {
    if (e.button === 0) { mouseDown = true; actions |= ACTION_CONFIRM; }
    if (audio) audio.unlock();
  }
  function mouseUpFn(e) { if (e.button === 0) mouseDown = false; }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('mousemove', mouseMove);
  canvas.addEventListener('mousedown', mouseDownFn);
  window.addEventListener('mouseup', mouseUpFn);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function direction() {
    let x = 0, y = 0;
    if (keys['a'] || keys['ArrowLeft']) x -= 1;
    if (keys['d'] || keys['ArrowRight']) x += 1;
    if (keys['w'] || keys['ArrowUp']) y -= 1;
    if (keys['s'] || keys['ArrowDown']) y += 1;
    if (x !== 0 && y !== 0) { x *= 0.7071; y *= 0.7071; }
    return { x, y };
  }

  return {
    // The per-step input the world consumes.
    read() {
      const d = direction();
      return {
        moveX: d.x, moveY: d.y,
        aimX: mouseX, aimY: mouseY,
        firing: mouseDown || !!keys[' '],
        dash: !!(keys['Shift'] || keys['shift']),
      };
    },
    takeActions() { const a = actions; actions = ACTION_NONE; return a; },
  };
}
