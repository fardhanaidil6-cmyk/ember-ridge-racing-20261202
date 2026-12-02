// ai.js — the three rivals. One job: drive the racing line like a driver who
// can see the corner coming, and keep the field close for a whole race.
//
// Each AI looks ahead along the centreline, brakes for the corner it can see
// coming, and steers toward a point ahead of it. Rubber-banding is light and
// honest: an AI far ahead of the player eases off a little, one far behind
// finds a little extra, so the field stays a fight to the finish line instead
// of spreading out in the first minute. It never teleports or cheats speed
// beyond its car's own top speed.

import { sampleAt, samplePoint, TRACK_LENGTH } from './track.js';

/** Per-AI tuning: lookahead, corner caution and how much they wobble. */
const TUNING = {
  moss: { lookahead: 1.0, caution: 1.05, wobble: 0.05 },
  dune: { lookahead: 0.9, caution: 0.92, wobble: 0.07 },
  frost: { lookahead: 1.1, caution: 1.0, wobble: 0.04 },
};

/**
 * Drive `car` for one step. `playerProgress` is the player's total progress
 * (for rubber-banding). `time` feeds the wobble so rivals feel human.
 * Returns { throttle, steer, handbrake }.
 */
export function driveAI(car, playerProgress, time) {
  const tune = TUNING[car.id] || TUNING.moss;
  const speed = Math.abs(car.speed);

  // Target point ahead on the racing line, farther when faster — shifted
  // sideways by this car's own line, so the field spreads across the road
  // instead of queuing nose-to-tail on one line.
  const lookDist = 70 + speed * 0.42 * tune.lookahead;
  const target = sampleAt(car.progress + lookDist);
  const off = car.lineOffset || 0;
  const tx = target.x + -Math.sin(target.heading) * off;
  const ty = target.y + Math.cos(target.heading) * off;

  // Steer toward the target, with a small human wobble.
  const dx = tx - car.x;
  const dy = ty - car.y;
  let want = Math.atan2(dy, dx) - car.heading;
  while (want > Math.PI) want -= 2 * Math.PI;
  while (want < -Math.PI) want += 2 * Math.PI;
  const wobble = Math.sin(time * 1.7 + car.number * 2.3) * tune.wobble;
  const steer = Math.max(-1, Math.min(1, want * 2.2 + wobble));

  // Corner speed: read the curvature ahead and brake early for it.
  const ahead = sampleAt(car.progress + 150 + speed * 0.35);
  const corner = Math.abs(ahead.curveAhead);
  let targetSpeed = 560 * car.topSpeedFactor;
  if (corner > 0.18) targetSpeed = 560 * (0.72 - (corner - 0.18) * 0.9) * tune.caution;
  if (corner > 0.45) targetSpeed = 560 * 0.5 * tune.caution;
  targetSpeed = Math.max(210, targetSpeed);

  // Rubber-band: stay within a few seconds of the player.
  const gap = playerProgress - car.totalProgress; // + means player ahead
  if (gap > 500) car.rubberBand = 1.07;
  else if (gap > 220) car.rubberBand = 1.03;
  else if (gap < -500) car.rubberBand = 0.94;
  else if (gap < -220) car.rubberBand = 0.97;
  else car.rubberBand = 1;
  targetSpeed *= car.rubberBand;

  const throttle = speed < targetSpeed ? 1 : (speed > targetSpeed + 40 ? -0.9 : 0);
  // Hard steer at speed + a tight corner: a dab of handbrake to rotate.
  const handbrake = corner > 0.5 && Math.abs(steer) > 0.75 && speed > 300;
  return { throttle, steer, handbrake };
}

/** A simple autopilot for the player in autotest/screenshot poses. */
export function driveAutopilot(car, time) {
  // The autopilot runs its own line (wide of the centre), not MOSS's, so it
  // does not glue itself to the green car in screenshots.
  return driveAI({ ...car, id: 'moss', lineOffset: 18 }, car.totalProgress, time);
}

/** Where the car sits on the lap, in sample-index terms (0..SAMPLE_COUNT). */
export function progressIndex(car) {
  return car.nearIndex;
}

export { samplePoint, TRACK_LENGTH };
