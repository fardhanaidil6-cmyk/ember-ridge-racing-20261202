// input.js — keyboard and mouse. One job: turn what the player's hands do
// into { throttle, steer, handbrake } plus the one-shot keys (pause, restart,
// mute, start).
//
// Keyboard: arrows or WASD to drive, Space for the handbrake, P pause,
// R restart, M mute, Enter to start. Mouse: hold the left button to drive
// and steer toward the pointer — the car chases where you point, which is
// how a mouse-only player races.

export function makeInput(canvas) {
  const keys = new Set();
  const state = {
    mouseDown: false,
    mouseX: 0,
    mouseY: 0,
    mouseActive: false,
    pressed: new Set(), // one-shot keys, consumed by the game loop
  };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'brake',
  };

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    const mapped = KEYMAP[e.code];
    if (mapped) keys.add(mapped);
    if (['KeyP', 'KeyR', 'KeyM', 'Enter'].includes(e.code) && !e.repeat) {
      state.pressed.add(e.code);
    }
  });
  window.addEventListener('keyup', (e) => {
    const mapped = KEYMAP[e.code];
    if (mapped) keys.delete(mapped);
  });
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    state.mouseDown = true;
    state.mouseActive = true;
    state.mouseX = e.clientX;
    state.mouseY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    state.mouseX = e.clientX;
    state.mouseY = e.clientY;
  });
  const release = () => { state.mouseDown = false; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  /** Poll the driving input for this frame. `carScreen` is the player's car in screen px (for mouse steering). */
  function poll(carScreen) {
    let throttle = 0;
    let steer = 0;
    if (keys.has('up')) throttle += 1;
    if (keys.has('down')) throttle -= 1;
    if (keys.has('left')) steer -= 1;
    if (keys.has('right')) steer += 1;
    const handbrake = keys.has('brake');

    if (state.mouseDown && carScreen) {
      const dx = state.mouseX - carScreen.x;
      const dy = state.mouseY - carScreen.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 30) {
        // Steer toward the pointer, relative to the car's heading on screen.
        const angle = Math.atan2(dy, dx) - carScreen.heading;
        let rel = angle;
        while (rel > Math.PI) rel -= 2 * Math.PI;
        while (rel < -Math.PI) rel += 2 * Math.PI;
        steer = Math.max(-1, Math.min(1, rel * 1.6));
        throttle = 1;
      }
    }
    return { throttle, steer, handbrake };
  }

  /** True once when the key was pressed since the last call; consumes it. */
  function consume(code) {
    if (state.pressed.has(code)) { state.pressed.delete(code); return true; }
    return false;
  }

  return { poll, consume, state };
}
