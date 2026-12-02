// game.js — the race itself. One job: run the loop and own the screen state.
//
// States: title → countdown (3-2-1-GO) → racing ⇄ paused → results.
// The loop steps physics at a fixed 1/120 s, draws every animation frame,
// records skid marks where cars drift, and keeps the lap clock honest.

import { GRID, makeCar } from './car.js';
import { stepCar } from './physics.js';
import { driveAI, driveAutopilot } from './ai.js';
import { drawFrame } from './render.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { TOTAL_LAPS, allFinished, rankCars, resetRaceBookkeeping, updateProgress } from './ui.js';
import { stageShot } from './shots.js';

const STEP = 1 / 120;
const MAX_SKIDS = 900;

export function createGame(canvas, statusEl) {
  const ctx = canvas.getContext('2d');
  const input = makeInput(canvas);
  const audio = makeAudio();
  let view = { width: canvas.width, height: canvas.height };
  const params = new URLSearchParams(window.location.search);
  const shotName = params.get('shot');
  const autotest = params.get('autotest') === '1';

  const game = {
    screen: 'title',
    cars: [],
    skids: [],
    raceTime: 0,
    countdown: 3,
    countdownT: 0,
    flash: null,
    flashT: 0,
    time: 0,
    errors: 0,
    maxSpeedKmh: 0,
    autopilot: autotest,
  };

  function reset() {
    game.cars = GRID.map((def, i) => makeCar(def, i));
    game.cars.forEach((c) => resetRaceBookkeeping(c));
    rankCars(game.cars); // places are set from the grid, not null, even before GO
    game.skids = [];
    game.raceTime = 0;
    game.flash = null;
    game.flashT = 0;
    game.countdown = 3;
    game.countdownT = 0;
  }

  function startCountdown() {
    reset();
    game.screen = 'countdown';
    audio.unlock();
    audio.countdown(false);
    announce('Race starting. Three, two, one, go.');
  }

  function announce(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function addSkid(car) {
    // Two short marks from the rear wheels, in the direction of travel.
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    const px = -fy;
    const py = fx;
    const backX = car.x - fx * (car.length / 2 - 6);
    const backY = car.y - fy * (car.length / 2 - 6);
    for (const side of [-1, 1]) {
      const ox = px * side * (car.width / 2 - 3);
      const oy = py * side * (car.width / 2 - 3);
      const x1 = backX + ox;
      const y1 = backY + oy;
      const x2 = x1 - fx * car.speed * STEP * 2 - px * car.slide * STEP * 2;
      const y2 = y1 - fy * car.speed * STEP * 2 - py * car.slide * STEP * 2;
      game.skids.push({ x1, y1, x2, y2, alpha: 1 });
    }
    if (game.skids.length > MAX_SKIDS) game.skids.splice(0, game.skids.length - MAX_SKIDS);
  }

  function step(dt) {
    game.time += dt;
    if (game.screen === 'countdown') {
      game.countdownT += dt;
      const next = 3 - Math.floor(game.countdownT);
      if (next !== game.countdown && next >= 0) {
        game.countdown = next;
        audio.countdown(next === 0);
      }
      if (game.countdownT >= 3) {
        game.screen = 'racing';
        game.cars.forEach((c) => { c.lapStart = 0; });
        announce('Go! Lap 1 of 3.');
      }
      return;
    }
    if (game.screen !== 'racing') return;
    game.raceTime += dt;
    if (game.flashT > 0) {
      game.flashT -= dt;
      if (game.flashT <= 0) game.flash = null;
    }
    const player = game.cars[0];
    // Player input (or the autopilot in autotest / shot poses).
    const screenPos = { x: player.x, y: player.y, heading: player.heading };
    // Mouse steering needs screen coords; the renderer returns them each frame.
    const driving = game.autopilot
      ? driveAutopilot(player, game.time)
      : input.poll(game.lastScreenPos || screenPos);
    const pEvent = stepCar(player, driving, dt, player.nearIndex);
    player.offTrack = pEvent.offTrack;
    player.drifting = pEvent.drifting;
    if (pEvent.skid) addSkid(player);
    const lapEvent = updateProgress(player, pEvent.nearIndex, game.raceTime);
    if (lapEvent === 'lap') {
      announce(`Lap ${player.lap} of ${TOTAL_LAPS}.`);
      if (player.lap === TOTAL_LAPS) { game.flash = 'FINAL LAP'; game.flashT = 2.5; }
    } else if (lapEvent === 'finish') {
      game.flash = 'FINISH!';
      game.flashT = 3;
      announce('You finished the race.');
    }
    game.maxSpeedKmh = Math.max(game.maxSpeedKmh, Math.abs(player.speed) * 0.42);

    // The three rivals.
    for (let i = 1; i < game.cars.length; i += 1) {
      const car = game.cars[i];
      if (car.finished) continue;
      const aiInput = driveAI(car, player.totalProgress, game.time);
      const ev = stepCar(car, aiInput, dt, car.nearIndex);
      car.offTrack = ev.offTrack;
      car.drifting = ev.drifting;
      if (ev.skid) addSkid(car);
      updateProgress(car, ev.nearIndex, game.raceTime);
    }
    rankCars(game.cars);
    // Fade old skid marks.
    for (const mark of game.skids) mark.alpha = Math.max(0, mark.alpha - dt * 0.02);
    // Engine + tyre audio follow the player.
    audio.setEngine(Math.min(1, Math.abs(player.speed) / 560), driving.throttle);
    audio.setSkid(player.drifting || player.offTrack);
    if (player.finished && allFinished(game.cars)) {
      game.screen = 'results';
      audio.setEngine(0, 0);
      audio.setSkid(false);
      announce('Race complete. Results on screen.');
    }
  }

  function frame(now) {
    // Resize the canvas to the window (the game fills the desktop window).
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      view = { width: w, height: h };
    }
    // One-shot keys.
    if (input.consume('Enter')) {
      audio.unlock();
      if (game.screen === 'title' || game.screen === 'results') startCountdown();
    }
    if (input.consume('KeyP')) {
      if (game.screen === 'racing') { game.screen = 'paused'; announce('Paused.'); }
      else if (game.screen === 'paused') { game.screen = 'racing'; announce('Resumed.'); }
    }
    if (input.consume('KeyR')) {
      if (game.screen !== 'title') startCountdown();
    }
    if (input.consume('KeyM')) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound muted.' : 'Sound on.');
    }
    if (game.screen === 'racing' || game.screen === 'countdown') {
      let acc = frame._acc || 0;
      const dt = Math.min(0.1, (now - (frame._last || now)) / 1000);
      frame._last = now;
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard < 40) { step(STEP); acc -= STEP; guard += 1; }
      frame._acc = acc;
    } else {
      frame._last = now;
    }
    const screenPos = drawFrame(ctx, view, game);
    game.lastScreenPos = { x: screenPos.carScreenX, y: screenPos.carScreenY, heading: screenPos.heading };
    requestAnimationFrame(frame);
  }

  window.addEventListener('error', () => { game.errors += 1; });

  // Debug hooks for the screenshot poses (shots.js) and the autotest: they
  // step the same rules the live loop steps, nothing else.
  game.debug = { step, startCountdown, reset };

  // Boot.
  reset();
  rankCars(game.cars);
  canvas.addEventListener('pointerdown', () => {
    if (game.screen === 'title') { audio.unlock(); startCountdown(); }
  });
  if (shotName) {
    stageShot(shotName, game, audio);
  } else if (autotest) {
    startCountdown();
    // Autotest: fast-forward the race in virtual time, then report via <title>.
    const t0 = performance.now();
    const report = () => {
      const player = game.cars[0];
      document.title = JSON.stringify({
        laps: player.lap,
        lapTimes: player.lapTimes.length,
        maxSpeedKmh: Math.round(game.maxSpeedKmh),
        aiMoved: game.cars.slice(1).some((c) => c.totalProgress > 500),
        state: game.screen,
        errors: game.errors,
        raceTime: Math.round(game.raceTime),
        elapsedMs: Math.round(performance.now() - t0),
      });
    };
    // Report after the race has had time to run (virtual-time budget drives rAF).
    setTimeout(report, 40000);
    setInterval(report, 5000);
  }
  requestAnimationFrame(frame);
  return game;
}
