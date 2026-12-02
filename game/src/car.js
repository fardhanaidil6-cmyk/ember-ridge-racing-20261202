// car.js — the four cars of the Ember Ridge grid. One job: what each car is
// and what it looks like. Every car is told apart by silhouette, not just by
// colour: the wedge, the hatch, the long-nose and the winged coupe all read
// differently from a single screenshot.

import { sampleAt } from './track.js';

// The grid: driver, car name, colours, silhouette, top-speed character.
// topSpeedFactor is relative pace: the field is close by design, no runaway.
export const GRID = [
  {
    id: 'player', driver: 'YOU', carName: 'Cinder S', number: 7,
    body: '#e63b2e', dark: '#8f1d14', accent: '#ffd23e',
    shape: 'wedge', length: 46, width: 24, topSpeedFactor: 1.0, lineOffset: 0,
  },
  {
    id: 'moss', driver: 'MOSS', carName: 'Fern Hatch', number: 12,
    body: '#3fae5a', dark: '#1e6b34', accent: '#d7f7dd',
    shape: 'hatch', length: 42, width: 26, topSpeedFactor: 0.985, lineOffset: -26,
  },
  {
    id: 'dune', driver: 'DUNE', carName: 'Amber GT', number: 23,
    body: '#e8a13a', dark: '#8a5a12', accent: '#fff3d6',
    shape: 'longnose', length: 52, width: 22, topSpeedFactor: 1.01, lineOffset: 30,
  },
  {
    id: 'frost', driver: 'FROST', carName: 'Glacier Wing', number: 44,
    body: '#3a7bd5', dark: '#1c4486', accent: '#cfe6ff',
    shape: 'wing', length: 48, width: 24, topSpeedFactor: 0.995, lineOffset: -10,
  },
];

/** A fresh car on the grid, `slot` rows back from the start line. */
export function makeCar(def, slot) {
  // Grid sits just past the start line so lap-1 progress grows from ~0 and
  // the first crossing of the line is a completed lap, not the race start.
  const start = sampleAt(26 + slot * 52);
  const lateral = slot % 2 === 0 ? -34 : 34;
  const nx = -Math.sin(start.heading);
  const ny = Math.cos(start.heading);
  return {
    ...def,
    x: start.x + nx * lateral,
    y: start.y + ny * lateral,
    heading: start.heading,
    speed: 0,
    slide: 0,
    lap: 1,
    progress: 0, // metres along the current lap, for ranking
    totalProgress: 0, // laps completed * length + progress
    nearIndex: 0,
    checkpoints: 0, // checkpoints passed this lap, in order
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    place: null,
    offTrack: false,
    drifting: false,
    rubberBand: 1,
  };
}

/** Draw one car, in world space, rotated to its heading. */
export function drawCar(ctx, car) {
  const L = car.length;
  const W = car.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -L / 2 + 3, -W / 2 + 4, L, W, 8);
  ctx.fill();
  // Wheels (four, visible at the corners).
  ctx.fillStyle = '#14161a';
  const wheelW = 9;
  const wheelL = 13;
  for (const [wx, wy] of [[-L / 2 + 8, -W / 2 - 2], [L / 2 - 10, -W / 2 - 2], [-L / 2 + 8, W / 2 - 7], [L / 2 - 10, W / 2 - 7]]) {
    roundRect(ctx, wx, wy, wheelL, wheelW, 3);
    ctx.fill();
  }
  // Body silhouette, per shape.
  ctx.fillStyle = car.body;
  ctx.strokeStyle = car.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (car.shape === 'wedge') {
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L / 2 - 12, -W / 2);
    ctx.lineTo(-L / 2 + 4, -W / 2 + 2);
    ctx.lineTo(-L / 2, 0);
    ctx.lineTo(-L / 2 + 4, W / 2 - 2);
    ctx.lineTo(L / 2 - 12, W / 2);
  } else if (car.shape === 'hatch') {
    roundRectPath(ctx, -L / 2, -W / 2, L, W, 9);
  } else if (car.shape === 'longnose') {
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L / 2 - 20, -W / 2 + 2);
    ctx.lineTo(-L / 2 + 6, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 5);
    ctx.lineTo(-L / 2, W / 2 - 5);
    ctx.lineTo(-L / 2 + 6, W / 2);
    ctx.lineTo(L / 2 - 20, W / 2 - 2);
  } else { // wing: coupe with a rear wing
    ctx.moveTo(L / 2 - 4, -W / 2 + 3);
    ctx.lineTo(L / 2 - 14, -W / 2);
    ctx.lineTo(-L / 2 + 10, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 6);
    ctx.lineTo(-L / 2, W / 2 - 6);
    ctx.lineTo(-L / 2 + 10, W / 2);
    ctx.lineTo(L / 2 - 14, W / 2);
    ctx.lineTo(L / 2 - 4, W / 2 - 3);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Rear wing for the wing shape.
  if (car.shape === 'wing') {
    ctx.fillStyle = car.dark;
    roundRect(ctx, -L / 2 - 2, -W / 2 - 3, 7, W + 6, 3);
    ctx.fill();
  }
  // Cabin / windshield.
  ctx.fillStyle = 'rgba(18,24,34,0.92)';
  if (car.shape === 'hatch') roundRect(ctx, -L / 2 + 12, -W / 2 + 5, L - 22, W - 10, 6);
  else roundRect(ctx, -L / 2 + 14, -W / 2 + 5, L - 30, W - 10, 6);
  ctx.fill();
  // Racing stripe + number.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-L / 2 + 2, -2.5, L - 4, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 2, 0);
  // Headlights.
  ctx.fillStyle = '#fff8c9';
  ctx.fillRect(L / 2 - 3, -W / 2 + 4, 3, 4);
  ctx.fillRect(L / 2 - 3, W / 2 - 8, 3, 4);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, r);
}
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
