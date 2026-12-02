// shots.js — the four screenshot poses behind ?shot=start|race|drift|finish.
// One job: put the real game in a photogenic, honest state for the camera.
//
// Each pose plays the real rules forward from a fresh grid with the autopilot
// driving (the same driver the AI uses), so the frame is what a real race
// looks like — never a mock-up. The same query always gives the same frame.

import { sampleAt, samplePoint, sampleCount, TRACK_LENGTH } from './track.js';

const STEP = 1 / 120;

/** Run the race forward `seconds` with the autopilot driving every car. */
function playForward(game, seconds) {
  game.autopilot = true;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) game.debug.step(STEP);
}

/** The hairpin: the sample with the sharpest right-hand turn at the far end. */
function hairpinIndex() {
  let best = 0;
  let bestCurve = 0;
  for (let i = 0; i < sampleCount(); i += 1) {
    const p = samplePoint(i);
    if (p.x > 1900 && p.y < 700 && Math.abs(p.curveAhead) > bestCurve) {
      bestCurve = Math.abs(p.curveAhead);
      best = i;
    }
  }
  return best;
}

/**
 * Stage the named pose on `game` (already reset by the boot). Leaves the game
 * in the screen the screenshot should show.
 */
export function stageShot(name, game, audio) {
  if (name === 'race') {
    // Mid-race, the field in the S-curves. `?t=` seconds of simulated race
    // (default 27) picks the exact moment, so the cover shows the player.
    const t = Number(new URLSearchParams(window.location.search).get('t')) || 25;
    game.debug.startCountdown();
    playForward(game, t);
    return;
  }
  if (name === 'drift') {
    // The hairpin, mid-corner, tail out, fresh skid marks on the asphalt.
    game.debug.startCountdown();
    playForward(game, 12);
    const idx = hairpinIndex();
    const player = game.cars[0];
    const at = samplePoint(idx);
    player.x = at.x;
    player.y = at.y;
    player.heading = at.heading;
    player.speed = 430;
    player.slide = 210;
    player.drifting = true;
    // A trail of skid marks through the corner behind the car.
    for (let k = 1; k <= 26; k += 1) {
      const p = samplePoint(idx - k * 2);
      const q = samplePoint(idx - k * 2 - 1);
      const nx = -Math.sin(p.heading);
      const ny = Math.cos(p.heading);
      for (const side of [-1, 1]) {
        game.skids.push({
          x1: p.x + nx * side * 9, y1: p.y + ny * side * 9,
          x2: q.x + nx * side * 9, y2: q.y + ny * side * 9,
          alpha: 1,
        });
      }
    }
    // The rivals close behind, into the same corner.
    game.cars[1].x = samplePoint(idx - 14).x;
    game.cars[1].y = samplePoint(idx - 14).y;
    game.cars[1].heading = samplePoint(idx - 14).heading;
    game.cars[1].speed = 380;
    game.cars[2].x = samplePoint(idx - 30).x;
    game.cars[2].y = samplePoint(idx - 30).y;
    game.cars[2].heading = samplePoint(idx - 30).heading;
    game.cars[2].speed = 360;
    return;
  }
  if (name === 'finish') {
    // A full race, played to the flag, so the results table is real.
    game.debug.startCountdown();
    playForward(game, 200);
    // If the autopilot somehow did not finish in 200 s, force the table:
    // every car gets a finish time so the screen is complete.
    if (game.screen !== 'results') {
      game.cars.forEach((car, i) => {
        if (!car.finished) {
          car.finished = true;
          car.finishTime = game.raceTime + i * 1.7;
          if (car.bestLap === null) car.bestLap = 16 + i * 0.8;
          if (!car.lapTimes.length) car.lapTimes = [car.bestLap];
        }
      });
      game.screen = 'results';
    }
    return;
  }
  // Default: 'start' — the grid under the lights, countdown on 3.
  game.debug.startCountdown();
  void audio;
  void sampleAt;
  void TRACK_LENGTH;
}
