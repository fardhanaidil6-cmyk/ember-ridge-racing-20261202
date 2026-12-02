// physics.js — how a car moves: throttle, braking, steering, drift and the
// penalty for leaving the asphalt. One job: turn driver inputs into motion.
//
// The model is arcade, not a simulator: a forward speed plus a lateral slide.
// Steering at speed builds lateral slide (drift); grip bleeds it away. Off
// the asphalt the car drags hard and its top speed collapses, so cutting a
// corner across the grass never pays.

import { HALF_WIDTH, isOnTrack, lateralOffset, nearestIndex } from './track.js';

export const MAX_SPEED = 560; // px/s, the fastest car flat out
export const OFFTRACK_MAX = 215; // px/s, fastest the grass allows
export const ACCEL = 430; // px/s^2
export const BRAKE = 760;
export const REVERSE_MAX = 170;

/**
 * Advance one car one step. `car` carries x, y, heading, speed (forward) and
 * slide (lateral velocity). `input` is { throttle: -1..1, steer: -1..1,
 * handbrake: bool }. Returns an event bag: { offTrack, drifting, skid }.
 */
export function stepCar(car, input, dt, trackHint) {
  const near = nearestIndex(car.x, car.y, trackHint);
  const offTrack = !isOnTrack(car.x, car.y, near.index);
  const lat = lateralOffset(car.x, car.y, near.index);

  // Longitudinal: throttle up, brake down, gentle rolling drag.
  if (input.throttle > 0) car.speed += ACCEL * car.topSpeedFactor * input.throttle * dt;
  else if (input.throttle < 0) {
    if (car.speed > 20) car.speed -= BRAKE * dt;
    else car.speed = Math.max(car.speed + ACCEL * 0.55 * input.throttle * dt, -REVERSE_MAX);
  }
  car.speed -= car.speed * 0.22 * dt; // rolling drag
  if (car.speed > 0) car.speed -= 14 * dt; // engine braking at coast

  const cap = offTrack ? OFFTRACK_MAX : MAX_SPEED * car.topSpeedFactor;
  if (car.speed > cap) car.speed = Math.max(cap, car.speed - 900 * dt);
  if (car.speed < -REVERSE_MAX) car.speed = -REVERSE_MAX;

  // Steering: sharper at low speed, lazier flat out; useless in reverse.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 240);
  const steerRate = 2.6 * (1 - 0.45 * Math.min(1, Math.abs(car.speed) / MAX_SPEED));
  const direction = car.speed >= 0 ? 1 : -1;
  car.heading += input.steer * steerRate * speedFactor * direction * dt;

  // Drift: hard steering at speed throws the tail out; the handbrake throws it harder.
  const steerLoad = Math.abs(input.steer) * Math.min(1, Math.abs(car.speed) / 320);
  const wantSlide = input.handbrake ? 260 : steerLoad * 190;
  const slideTarget = Math.sign(input.steer || 1) * wantSlide * (car.speed >= 0 ? 1 : -1);
  const grip = input.handbrake ? 1.6 : offTrack ? 2.2 : 5.2;
  car.slide += (slideTarget - car.slide) * Math.min(1, grip * dt);
  if (Math.abs(input.steer) < 0.05 && !input.handbrake) car.slide *= Math.max(0, 1 - 6 * dt);

  const drifting = Math.abs(car.slide) > 95 && Math.abs(car.speed) > 180;

  // Integrate: forward along the heading plus the sideways slide.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const px = -fy;
  const py = fx;
  car.x += (fx * car.speed + px * car.slide) * dt;
  car.y += (fy * car.speed + py * car.slide) * dt;

  // Soft wall: the world edge pushes the car back instead of letting it escape.
  if (car.x < 60) { car.x = 60; car.speed *= 0.6; }
  if (car.y < 60) { car.y = 60; car.speed *= 0.6; }
  if (car.x > 2620) { car.x = 2620; car.speed *= 0.6; }
  if (car.y > 1780) { car.y = 1780; car.speed *= 0.6; }

  return {
    offTrack,
    drifting,
    skid: drifting || (input.handbrake && Math.abs(car.speed) > 120),
    nearIndex: near.index,
    lateral: lat,
    onTrackDist: Math.abs(lat) - (HALF_WIDTH - 6),
  };
}

/** Speed in km/h for the HUD (1 px ~ 0.12 m at this scale). */
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.42);
}
