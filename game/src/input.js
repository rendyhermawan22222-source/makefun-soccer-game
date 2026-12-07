// Keyboard + mouse input, with edge detection (pressed this frame) and the
// on-screen buttons the mouse-only player uses. WASD/arrows move, Space pass,
// X shoot, C slide tackle, Shift sprint, Q switch player, P pause, M mute.
// Mouse: hold left to run toward the cursor, click to pass there, right-click to shoot.
export const ACTION_PASS = 1;
export const ACTION_SHOOT = 2;
export const ACTION_TACKLE = 4;
export const ACTION_SWITCH = 8;
export const ACTION_CONFIRM = 16;
export const ACTION_PAUSE = 32;
export const ACTION_SPRINT = 64;
export const ACTION_MUTE = 128;

const KEY_ACTIONS = {
  ' ': ACTION_PASS, z: ACTION_PASS, Z: ACTION_PASS,
  x: ACTION_SHOOT, X: ACTION_SHOOT,
  c: ACTION_TACKLE, C: ACTION_TACKLE,
  q: ACTION_SWITCH, Q: ACTION_SWITCH, Tab: ACTION_SWITCH,
  Enter: ACTION_CONFIRM,
  p: ACTION_PAUSE, P: ACTION_PAUSE, Escape: ACTION_PAUSE,
  Shift: ACTION_SPRINT,
  m: ACTION_MUTE, M: ACTION_MUTE,
};

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, rightClicked: false, moved: false };
  let scale = 1;

  function toCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / (rect.width / canvas.width),
      y: (clientY - rect.top) / (rect.height / canvas.height),
    };
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || event.key === ' ') event.preventDefault();
    if (!event.repeat) {
      keys.add(event.key.length === 1 ? event.key.toLowerCase() : event.key);
      const action = KEY_ACTIONS[event.key];
      if (action) pressed.add(action);
    }
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  });
  canvas.addEventListener('mousemove', (event) => {
    const p = toCanvas(event.clientX, event.clientY);
    mouse.x = p.x; mouse.y = p.y; mouse.moved = true;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toCanvas(event.clientX, event.clientY);
    mouse.x = p.x; mouse.y = p.y;
    if (event.button === 0) { mouse.down = true; mouse.clicked = true; }
    if (event.button === 2) mouse.rightClicked = true;
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('touchstart', (event) => {
    const t = event.touches[0];
    const p = toCanvas(t.clientX, t.clientY);
    mouse.x = p.x; mouse.y = p.y; mouse.down = true; mouse.clicked = true;
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', () => { mouse.down = false; });

  function moveDirection() {
    let x = 0; let y = 0;
    if (keys.has('a') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('d') || keys.has('ArrowRight')) x += 1;
    if (keys.has('w') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('s') || keys.has('ArrowDown')) y += 1;
    if (x === 0 && y === 0 && mouse.down) {
      // Hold the mouse to run toward the cursor (mouse-only play).
      return { mx: mouse.x, my: mouse.y, mouse: true };
    }
    const len = Math.hypot(x, y) || 1;
    return { mx: x / len, my: y / len, mouse: false };
  }

  return {
    mouse,
    moveDirection,
    sprinting() { return keys.has('Shift'); },
    takeActions() {
      let actions = 0;
      for (const a of pressed) actions |= a;
      pressed.clear();
      if (mouse.clicked) { actions |= ACTION_PASS; mouse.clicked = false; }
      if (mouse.rightClicked) { actions |= ACTION_SHOOT; mouse.rightClicked = false; }
      if (keys.has('Shift')) actions |= ACTION_SPRINT;
      return actions;
    },
    /** True while the M key is held (mute toggle is read once per press in main). */
    isDown(key) { return keys.has(key); },
  };
}
