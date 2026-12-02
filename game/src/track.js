// track.js — Ember Ridge Circuit: the closed-loop centreline, its kerbs and the
// start/finish line. One job: know where the road is, how long a lap is, and
// where any point on the map sits relative to the road.
//
// The circuit is a memorable loop, not an oval: a long main straight, a fast
// right-hand bowl, a tight hairpin at the far end, an S-curve through the
// middle and a slow left-hander back onto the straight. Corners reward
// braking early; the hairpin punishes anyone who carries too much speed in.

export const TRACK_WIDTH = 150;
export const HALF_WIDTH = TRACK_WIDTH / 2;

// Control points of the centreline, clockwise, in world pixels. The loop
// starts mid-straight (sample 0 = the start line) so the grid faces straight
// down the main straight instead of out of the previous corner.
const CONTROL = [
  [1100, 1455], [1500, 1450], [2050, 1410],
  [2320, 1180], [2380, 820], [2220, 520], [1900, 430],
  [1580, 480], [1420, 760], [1180, 620], [900, 700],
  [700, 950], [560, 1180], [430, 1330], [420, 1420], [900, 1460],
];

/** Catmull-Rom interpolation between p1 and p2, with p0/p3 as neighbours. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample the closed spline into evenly spaced points with headings and length. */
function buildSamples() {
  const raw = [];
  const n = CONTROL.length;
  const SEGMENTS = 24;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SEGMENTS; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / SEGMENTS));
  }
  // Resample to even spacing so "distance along track" is honest.
  const pts = [];
  let acc = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    acc += d;
    pts.push({ x: a[0], y: a[1], seg: d });
  }
  const total = acc;
  const step = total / 600;
  const samples = [];
  let dist = 0;
  let cursor = 0;
  let carry = 0;
  for (let i = 0; i < 600; i += 1) {
    const target = i * step;
    while (carry + pts[cursor].seg < target) { carry += pts[cursor].seg; cursor = (cursor + 1) % pts.length; }
    const remain = target - carry;
    const a = pts[cursor];
    const b = pts[(cursor + 1) % pts.length];
    const t = pts[cursor].seg === 0 ? 0 : remain / pts[cursor].seg;
    samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: target });
  }
  // Two passes: headings first (curveAhead reads a heading 24 samples ahead,
  // which must already exist — a single pass left most of them undefined).
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.heading = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    // Curvature ahead: how sharply the road turns in the next ~200 px.
    const ahead = samples[(i + 24) % samples.length];
    let dh = ahead.heading - a.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    a.curveAhead = dh;
  }
  return { samples, length: total };
}

const { samples, length } = buildSamples();
export const TRACK_LENGTH = length;
export const SAMPLE_COUNT = samples.length;

// Checkpoints at quarter-lap marks; a lap only counts after all are passed.
export const CHECKPOINTS = [0.25, 0.5, 0.75].map((f) => Math.floor(f * SAMPLE_COUNT));

/** Sample point at distance `s` along the lap (wraps). */
export function sampleAt(s) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  const i = Math.floor((wrapped / TRACK_LENGTH) * SAMPLE_COUNT) % SAMPLE_COUNT;
  return samples[i];
}

/** Index of the nearest sample to (x, y), searching around `hint` first. */
export function nearestIndex(x, y, hint = 0) {
  let best = hint;
  let bestD = Infinity;
  const WINDOW = 40;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = (((hint + k) % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
    const p = samples[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD < 220 * 220) return { index: best, dist: Math.sqrt(bestD) };
  // Fell off the window (respawn/teleport): full scan.
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const p = samples[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Signed lateral offset from the centreline: + is left of travel direction. */
export function lateralOffset(x, y, index) {
  const p = samples[index];
  const dx = x - p.x;
  const dy = y - p.y;
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  return dx * nx + dy * ny;
}

/** True when (x, y) is on the asphalt (inside the kerbs). */
export function isOnTrack(x, y, index) {
  return Math.abs(lateralOffset(x, y, index)) <= HALF_WIDTH - 6;
}

/** World bounds of the whole circuit, for the camera and minimap. */
export function trackBounds() {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return { minX: minX - 220, minY: minY - 220, maxX: maxX + 220, maxY: maxY + 220 };
}

export function sampleCount() { return SAMPLE_COUNT; }
export function samplePoint(i) { return samples[((i % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT]; }
