// main.js — the entry point. One job: boot the game on the canvas.
import { createGame } from './game.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
// Debug hook for headless playtests (read-only state inspection).
window.__game = createGame(canvas, status);
