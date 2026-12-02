// ui.js — race bookkeeping: laps, checkpoints, positions and the finish.
// One job: know where every car stands in the race and when it crosses a line.
//
// A lap counts only when the car passes the three quarter-lap checkpoints in
// order and then crosses the start line — cutting across the infield cannot
// fake a lap, because the checkpoints sit on the road. Positions rank by
// total distance covered (laps × lap length + progress along the lap).

import { CHECKPOINTS, TRACK_LENGTH, sampleCount } from './track.js';

export const TOTAL_LAPS = 3;

/** Reset a car's race bookkeeping for a fresh start. */
export function resetRaceBookkeeping(car) {
  car.lap = 1;
  car.progress = 0;
  car.totalProgress = 0;
  car.checkpoints = 0;
  car.lapTimes = [];
  car.bestLap = null;
  car.finished = false;
  car.finishTime = null;
  car.place = null;
  car.lapStart = 0;
}

/**
 * Update a car's lap/progress from its nearest track sample. `now` is race
 * seconds. Returns 'lap' when a lap completed, 'finish' when the race ended
 * for this car, else null.
 */
export function updateProgress(car, nearIndex, now) {
  const prev = car.nearIndex;
  car.nearIndex = nearIndex;
  // Progress along the current lap, in px from the start line.
  car.progress = (nearIndex / sampleCount()) * TRACK_LENGTH;
  car.totalProgress = (car.lap - 1) * TRACK_LENGTH + car.progress;

  // Checkpoint passing: the next checkpoint in order, with wrap tolerance.
  const nextCp = CHECKPOINTS[car.checkpoints];
  if (nextCp !== undefined) {
    const d = (nearIndex - nextCp + sampleCount()) % sampleCount();
    if (d < 12) car.checkpoints += 1;
  }
  // Start-line crossing: index wrapped from the end of the lap to the start.
  if (prev > sampleCount() * 0.8 && nearIndex < sampleCount() * 0.2) {
    if (car.checkpoints >= CHECKPOINTS.length) {
      const lapTime = now - car.lapStart;
      car.lapTimes.push(lapTime);
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = now;
      car.checkpoints = 0;
      car.lap += 1;
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = now;
        return 'finish';
      }
      return 'lap';
    }
    // Crossed without the checkpoints: no lap, keep the old checkpoint count.
    car.checkpoints = 0;
  }
  return null;
}

/** Rank cars by total progress; assigns .place (1-based) on each car. */
export function rankCars(cars) {
  const ordered = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  ordered.forEach((car, i) => { car.place = i + 1; });
  return ordered;
}

/** True when every car has finished (or the player has and the rest are done). */
export function allFinished(cars) {
  return cars.every((c) => c.finished);
}
