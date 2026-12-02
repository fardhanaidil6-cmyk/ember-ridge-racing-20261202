// render.js — everything the eye sees. One job: draw the world and the HUD.
//
// The camera follows the player's car, north-up, so the track's shape is
// always recognisable. The HUD lives in the screen corners, off the road:
// lap and position top-left, speed top-right, lap times bottom-left, a
// minimap bottom-right. Skid marks stay on the asphalt where they happened.

import { drawCar } from './car.js';
import {
  HALF_WIDTH, TRACK_LENGTH, sampleAt, samplePoint, sampleCount, trackBounds,
} from './track.js';

const WORLD = trackBounds();

/** Pre-rendered grass: a green field with speckles, drawn once, tiled by the camera. */
function makeGrassTile() {
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const g = tile.getContext('2d');
  g.fillStyle = '#3d7a37';
  g.fillRect(0, 0, 256, 256);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 900; i += 1) {
    const v = rnd();
    g.fillStyle = v > 0.66 ? '#458a3e' : v > 0.33 ? '#356e31' : '#4c9150';
    g.fillRect(Math.floor(rnd() * 256), Math.floor(rnd() * 256), 3, 3);
  }
  // A few trees dotting the infield (drawn as dark blobs here; the trunk is a dot).
  for (let i = 0; i < 5; i += 1) {
    const x = 30 + rnd() * 196;
    const y = 30 + rnd() * 196;
    g.fillStyle = '#2c5c28';
    g.beginPath(); g.arc(x, y, 12 + rnd() * 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3a7a33';
    g.beginPath(); g.arc(x - 3, y - 3, 9 + rnd() * 6, 0, Math.PI * 2); g.fill();
  }
  return tile;
}

const GRASS = makeGrassTile();

/** Draw the asphalt ribbon, kerbs, centre dashes and the checkered start line. */
function drawTrack(ctx, cam) {
  const n = sampleCount();
  // Asphalt: a thick polyline through the centreline samples.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const p = samplePoint(i);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = '#2b2f36';
  ctx.lineWidth = HALF_WIDTH * 2;
  ctx.stroke();
  // Outer edge line (white) and inner kerb dashes (red/white).
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const p = samplePoint(i);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = HALF_WIDTH * 2 - 4;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const p = samplePoint(i);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = '#33373f';
  ctx.lineWidth = HALF_WIDTH * 2 - 12;
  ctx.stroke();
  // Kerb dashes along both edges.
  ctx.lineWidth = 7;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < n; i += 16) {
      const p = samplePoint(i);
      const q = samplePoint(i + 8);
      const nx = -Math.sin(p.heading);
      const ny = Math.cos(p.heading);
      ctx.beginPath();
      ctx.moveTo(p.x + nx * side * (HALF_WIDTH - 4), p.y + ny * side * (HALF_WIDTH - 4));
      ctx.lineTo(q.x + nx * side * (HALF_WIDTH - 4), q.y + ny * side * (HALF_WIDTH - 4));
      ctx.strokeStyle = (Math.floor(i / 16) % 2 === 0) ? '#d33' : '#f5f5f5';
      ctx.stroke();
    }
  }
  // Centre dashes.
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const p = samplePoint(i);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(240,240,240,0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish: a checkered band across the road at sample 0.
  const s0 = samplePoint(0);
  const nx = -Math.sin(s0.heading);
  const ny = Math.cos(s0.heading);
  const fx = Math.cos(s0.heading);
  const fy = Math.sin(s0.heading);
  const cell = 12;
  for (let row = -2; row < 2; row += 1) {
    for (let col = 0; col < Math.floor((HALF_WIDTH * 2) / cell); col += 1) {
      const cx = s0.x + fx * row * cell + nx * (-HALF_WIDTH + col * cell);
      const cy = s0.y + fy * row * cell + ny * (-HALF_WIDTH + col * cell);
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
      ctx.save();
      ctx.translate(cx + cell / 2, cy + cell / 2);
      ctx.rotate(s0.heading);
      ctx.fillRect(-cell / 2, -cell / 2, cell, cell);
      ctx.restore();
    }
  }
  // "EMBER RIDGE" painted on the main straight.
  ctx.save();
  ctx.translate(s0.x + fx * -260, s0.y + fy * -260);
  ctx.rotate(s0.heading);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBER RIDGE', 0, 0);
  ctx.restore();
  void cam;
}

/** Draw the fading skid-mark ribbons left by drifting cars. */
function drawSkids(ctx, skids) {
  ctx.lineCap = 'round';
  for (const mark of skids) {
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.strokeStyle = `rgba(12,12,14,${0.55 * mark.alpha})`;
    ctx.lineWidth = 5;
    ctx.stroke();
  }
}

function fmtTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** The HUD: lap, position, speed, lap times, minimap — all off the road. */
function drawHUD(ctx, view, game) {
  const { width, height } = view;
  const player = game.cars[0];
  ctx.textBaseline = 'alphabetic';
  // Top-left panel: lap + position.
  panel(ctx, 14, 14, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, 3)}/3`, 28, 46);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = player.place === 1 ? '#ffd23e' : '#cfe6ff';
  ctx.fillText(positionWord(player.place), 28, 76);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#9aa7b8';
  ctx.fillText('EMBER RIDGE GP', 132, 76);
  // Top-right panel: speed.
  panel(ctx, width - 224, 14, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(Math.abs(player.speed) * 0.42)}`, width - 66, 56);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#9aa7b8';
  ctx.fillText('km/h', width - 30, 56);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = player.offTrack ? '#ff9a7a' : '#9aa7b8';
  ctx.fillText(player.offTrack ? 'OFF TRACK — SLOW!' : (player.drifting ? 'DRIFT!' : 'ON TRACK'), width - 28, 82);
  // Bottom-left: lap times.
  panel(ctx, 14, height - 108, 250, 94);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9aa7b8';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('LAST LAP', 28, height - 80);
  ctx.fillText('BEST LAP', 28, height - 54);
  ctx.fillText('RACE TIME', 28, height - 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  const last = player.lapTimes.length ? player.lapTimes[player.lapTimes.length - 1] : null;
  ctx.fillText(fmtTime(last), 130, height - 80);
  ctx.fillText(fmtTime(player.bestLap), 130, height - 54);
  ctx.fillText(fmtTime(game.raceTime), 130, height - 28);
  // Bottom-right: minimap with the four cars.
  const mapW = 210;
  const mapH = 120;
  const mapX = width - mapW - 14;
  const mapY = height - mapH - 14;
  panel(ctx, mapX, mapY, mapW, mapH);
  const bw = WORLD.maxX - WORLD.minX;
  const bh = WORLD.maxY - WORLD.minY;
  const scale = Math.min((mapW - 24) / bw, (mapH - 24) / bh);
  const ox = mapX + 12 + (mapW - 24 - bw * scale) / 2;
  const oy = mapY + 12 + (mapH - 24 - bh * scale) / 2;
  ctx.beginPath();
  for (let i = 0; i <= sampleCount(); i += 4) {
    const p = samplePoint(i);
    const x = ox + (p.x - WORLD.minX) * scale;
    const y = oy + (p.y - WORLD.minY) * scale;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#8b93a1';
  ctx.lineWidth = 4;
  ctx.stroke();
  for (const car of game.cars) {
    ctx.fillStyle = car.body;
    ctx.beginPath();
    ctx.arc(ox + (car.x - WORLD.minX) * scale, oy + (car.y - WORLD.minY) * scale, car.id === 'player' ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (car.id === 'player') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  // Centre flash messages (FINAL LAP / FINISH).
  if (game.flash) {
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    const w = ctx.measureText(game.flash).width + 48;
    ctx.fillRect(width / 2 - w / 2, 96, w, 64);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(game.flash, width / 2, 142);
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

function positionWord(place) {
  return place === 1 ? '1st PLACE' : place === 2 ? '2nd PLACE' : place === 3 ? '3rd PLACE' : `${place}th PLACE`;
}

/** Countdown lights + big number, drawn over the race. */
function drawCountdown(ctx, view, count) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(8,10,14,0.45)';
  ctx.fillRect(0, 0, width, height);
  // Three lights.
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(width / 2 - 90 + i * 90, height / 2 - 110, 30, 0, Math.PI * 2);
    ctx.fillStyle = count === 0 ? '#2fd94a' : (i < count ? '#ff3b30' : 'rgba(255,255,255,0.18)');
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.font = 'bold 110px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(count === 0 ? 'GO!' : String(count), width / 2, height / 2 + 90);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText('Hold UP / W or hold the mouse to launch', width / 2, height / 2 + 140);
}

/** Title screen: the circuit name, the grid, the controls. */
function drawTitle(ctx, view, game) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(8,10,14,0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('EMBER RIDGE', width / 2, height / 2 - 130);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('GRAND PRIX', width / 2, height / 2 - 88);
  ctx.fillStyle = '#cfe6ff';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('3 laps · 4 cars · one remembered circuit — brake early, drift the hairpin, own the straight', width / 2, height / 2 - 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('ARROWS / WASD drive · SPACE handbrake · MOUSE hold to steer · P pause · R restart · M mute', width / 2, height / 2 + 8);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to start', width / 2, height / 2 + 64);
  // The grid.
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#9aa7b8';
  const rows = game.cars.map((c) => `${c.number}  ${c.driver} — ${c.carName}`);
  rows.forEach((row, i) => {
    ctx.fillStyle = game.cars[i].body;
    ctx.fillRect(width / 2 - 190, height / 2 + 96 + i * 26 - 12, 14, 14);
    ctx.fillStyle = '#e8ecf2';
    ctx.textAlign = 'left';
    ctx.fillText(row, width / 2 - 168, height / 2 + 96 + i * 26);
  });
}

/** Pause overlay. */
function drawPaused(ctx, view) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(8,10,14,0.6)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('PAUSED', width / 2, height / 2 - 10);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText('P resume · R restart from the grid', width / 2, height / 2 + 34);
}

/** Results screen: the finishing order with times. */
function drawResults(ctx, view, game) {
  const { width, height } = view;
  ctx.fillStyle = 'rgba(8,10,14,0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText('RACE COMPLETE', width / 2, 110);
  const ordered = [...game.cars].sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity));
  const tableW = 560;
  const x0 = width / 2 - tableW / 2;
  let y = 170;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9aa7b8';
  ctx.fillText('POS', x0, y);
  ctx.fillText('DRIVER', x0 + 70, y);
  ctx.fillText('CAR', x0 + 220, y);
  ctx.fillText('BEST LAP', x0 + 380, y);
  ctx.fillText('TIME', x0 + 480, y);
  y += 16;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + tableW, y); ctx.stroke();
  y += 34;
  ordered.forEach((car, i) => {
    ctx.fillStyle = car.body;
    ctx.fillRect(x0, y - 18, 16, 16);
    ctx.fillStyle = i === 0 ? '#ffd23e' : '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`${i + 1}`, x0 + 26, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.driver, x0 + 70, y);
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText(car.carName, x0 + 220, y);
    ctx.fillText(fmtTime(car.bestLap), x0 + 380, y);
    ctx.fillText(fmtTime(car.finishTime), x0 + 480, y);
    y += 36;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe6ff';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(`Your best lap ${fmtTime(game.cars[0].bestLap)} — press R to race again`, width / 2, y + 30);
}

/** Full frame: world (camera on the player) + the screen for the state. */
export function drawFrame(ctx, view, game) {
  const { width, height } = view;
  ctx.clearRect(0, 0, width, height);
  const player = game.cars[0];
  // Camera: centre on the player, clamped to the world.
  const camX = Math.max(WORLD.minX + width / 2, Math.min(WORLD.maxX - width / 2, player.x));
  const camY = Math.max(WORLD.minY + height / 2, Math.min(WORLD.maxY - height / 2, player.y));
  const cam = { x: camX - width / 2, y: camY - height / 2 };
  // Grass.
  const tile = 256;
  const startX = Math.floor(cam.x / tile) * tile;
  const startY = Math.floor(cam.y / tile) * tile;
  for (let x = startX; x < cam.x + width + tile; x += tile) {
    for (let y = startY; y < cam.y + height + tile; y += tile) {
      ctx.drawImage(GRASS, x - cam.x, y - cam.y);
    }
  }
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawTrack(ctx, cam);
  drawSkids(ctx, game.skids);
  // Cars, back-markers first so the leader draws on top.
  const byProgress = [...game.cars].sort((a, b) => a.totalProgress - b.totalProgress);
  for (const car of byProgress) drawCar(ctx, car);
  ctx.restore();
  // Screen-space overlays.
  if (game.screen === 'title') drawTitle(ctx, view, game);
  else if (game.screen === 'countdown') { drawHUD(ctx, view, game); drawCountdown(ctx, view, game.countdown); }
  else if (game.screen === 'paused') { drawHUD(ctx, view, game); drawPaused(ctx, view); }
  else if (game.screen === 'results') drawResults(ctx, view, game);
  else drawHUD(ctx, view, game);
  return { carScreenX: player.x - cam.x, carScreenY: player.y - cam.y, heading: player.heading };
}

export { fmtTime, TRACK_LENGTH };
