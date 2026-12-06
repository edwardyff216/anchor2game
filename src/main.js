import { PixelWebGL2Engine } from './engine/webgl.js';
import {
  CHAR_W,
  CHAR_H,
  CHAR_ORIGIN_X,
  CHAR_ORIGIN_Y,
  loadCompiledAssets,
} from './game/compiled_assets.js';
import { CyberLevel, WORLD_W, WORLD_H, FLOOR_Y, CANAL_SURFACE_Y } from './game/level.js';
import { CyberPlayer } from './game/player.js';
import { ReconDrone } from './game/drone.js';
import { ParticleSystem } from './game/particles.js';
import { ProceduralAudio } from './game/audio.js';
import { drawPixelHud } from './game/hud.js';

const canvas = document.getElementById('game');
const hudBar = document.getElementById('hud-bar');
const hudStats = document.getElementById('hud-stats');
const terminalLog = document.getElementById('terminal-log');
const areaBanner = document.getElementById('area-banner');

const params = new URLSearchParams(window.location.search);
let showHud = params.get('clean') !== '1';
if (!showHud) {
  hudBar.classList.add('hidden');
} else {
  // Graceful area title intro card on load (skipped in ?clean=1)
  requestAnimationFrame(() => areaBanner.classList.add('visible'));
  setTimeout(() => areaBanner.classList.remove('visible'), 3200);
}

const engine = new PixelWebGL2Engine(canvas);
const audio = new ProceduralAudio();
const particles = new ParticleSystem(WORLD_W, WORLD_H);
const level = new CyberLevel();
const player = new CyberPlayer(CHAR_ORIGIN_X + 16, FLOOR_Y, audio, particles);
const drone = new ReconDrone(particles, audio);

const keys = new Set();
const justPressed = new Set();

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
  if (!keys.has(e.code)) {
    justPressed.add(e.code);
  }
  keys.add(e.code);
  if (e.code === 'KeyH') {
    showHud = !showHud;
    hudBar.classList.toggle('hidden', !showHud);
  }
  if (e.code === 'KeyM') {
    audio.toggleMute();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('pointerdown', () => {
  audio.unlock();
  canvas.focus();
});

let simTime = 0;
let lastTime = performance.now();
let accumulator = 0;
let fps = 60;
let fpsFrames = 0;
let fpsTimer = 0;
let termHideTimer = 0;
let hitstopTimer = 0;
let shakeTimer = 0;
let shakeAmp = 0;

function triggerShake(dur, amp = 2.0) {
  shakeTimer = Math.max(shakeTimer, dur);
  shakeAmp = Math.max(shakeAmp, amp);
}

function showTerminalMessage(active) {
  if (active) {
    terminalLog.innerHTML =
      '<strong>[NODE-07 // NEON AQUEDUCT RELAY]</strong><br/>' +
      '状态：辅助电源在线 · 生命与能量已充能<br/>' +
      '侦察记录：UNIT-R4 巡逻无人机活跃 · 击毁数 ' + drone.kills;
    terminalLog.classList.add('visible');
    termHideTimer = 4.2;
  } else {
    terminalLog.innerHTML =
      '<strong>[NODE-07 // STANDBY]</strong><br/>系统已切换回低功耗待机';
    terminalLog.classList.add('visible');
    termHideTimer = 2.0;
  }
}

function stepFixed(dt) {
  if (shakeTimer > 0) {
    shakeTimer = Math.max(0, shakeTimer - dt);
    if (shakeTimer === 0) shakeAmp = 0;
  }

  // Impact hit-stop freeze frames for crisp melee weight (preserve buffered inputs!)
  if (hitstopTimer > 0) {
    hitstopTimer = Math.max(0, hitstopTimer - dt);
    return;
  }

  simTime += dt;
  const input = {
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    up: keys.has('KeyW') || keys.has('ArrowUp'),
    down: keys.has('KeyS') || keys.has('ArrowDown'),
    jumpHeld: keys.has('Space') || keys.has('KeyK'),
    jumpPressed: justPressed.has('Space') || justPressed.has('KeyK'),
    dashPressed: justPressed.has('ShiftLeft') || justPressed.has('ShiftRight'),
    slashPressed: justPressed.has('KeyJ'),
    interactPressed: justPressed.has('KeyE'),
  };
  justPressed.clear();

  player.update(dt, input, level);
  if (player.shakeTimer > 0) {
    triggerShake(player.shakeTimer, player.state === 'slash3' || player.state === 'plunge_land' ? 2.5 : 1.2);
  }

  const combatEvent = drone.update(dt, player);
  if (combatEvent.hitstop > 0) hitstopTimer = combatEvent.hitstop;
  if (combatEvent.shake > 0) triggerShake(combatEvent.shake, combatEvent.killed ? 3.5 : 2.2);

  level.update(dt);
  particles.update(dt);

  if (input.interactPressed) {
    const dist = Math.hypot(player.x - level.terminal.x, player.y - level.terminal.y);
    if (dist <= level.terminal.interactRadius + 10) {
      const active = level.toggleTerminal();
      player.startHack(level.terminal.x);
      audio.playTerminal();
      triggerShake(0.10, 1.0);
      showTerminalMessage(active);
    }
  }

  if (termHideTimer > 0) {
    termHideTimer -= dt;
    if (termHideTimer <= 0) {
      terminalLog.classList.remove('visible');
    }
  }
}

function frame(now) {
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  accumulator += rawDt;
  const FIXED_DT = 1 / 60;
  while (accumulator >= FIXED_DT) {
    stepFixed(FIXED_DT);
    accumulator -= FIXED_DT;
  }

  const lights = level.getLights(simTime, player);
  const droneLight = drone.getLight();
  if (droneLight) lights.push(droneLight);

  const flicker = level.getLanternFlicker(simTime);
  const shakePx = shakeTimer > 0
    ? [Math.round((Math.random() * 2 - 1) * shakeAmp), Math.round((Math.random() * 2 - 1) * shakeAmp * 0.6)]
    : [0, 0];

  engine.renderFrame(
    simTime,
    CANAL_SURFACE_Y,
    flicker,
    level.terminalPulse,
    shakePx,
    lights,
    (batch) => {
      drone.drawBack(batch);
      player.drawBack(batch);
    },
    (eng) => player.drawParts(eng),
    (batch) => {
      level.drawOpaqueOverlays(batch, simTime, player);
      drone.drawOpaque(batch);
      particles.drawOpaque(batch);
      player.drawCombatRig(batch);
    },
    (batch) => {
      particles.drawTranslucent(batch);
    },
    showHud ? (batch) => drawPixelHud(batch, player, level, drone, simTime) : null
  );

  fpsFrames++;
  fpsTimer += rawDt;
  if (fpsTimer >= 0.35) {
    fps = Math.round(fpsFrames / fpsTimer);
    fpsFrames = 0;
    fpsTimer = 0;
    const muteTag = audio.muted ? ' · 静音' : '';
    hudStats.textContent = `WebGL2 480×270 · ${fps} FPS · ${engine.drawCalls} DC · ${player.state}${muteTag}`;
  }

  requestAnimationFrame(frame);
}

window.__GAME_DEBUG__ = {
  get fps() { return fps; },
  get drawCalls() { return engine.drawCalls; },
  get terminalActive() { return level.terminalActive; },
  get comboStep() { return player.comboStep; },
  get drone() {
    return {
      x: Math.round(drone.x),
      y: Math.round(drone.y),
      hp: drone.hp,
      alive: drone.alive,
      kills: drone.kills,
      alert: drone.alert,
    };
  },
  get player() {
    return {
      x: Math.round(player.x),
      y: Math.round(player.y),
      hp: player.hp,
      energy: Math.round(player.energy),
      state: player.state,
      facing: player.facing,
      onGround: player.onGround,
      onLadder: player.onLadder,
      originRef: [CHAR_ORIGIN_X, CHAR_ORIGIN_Y],
    };
  },
};

loadCompiledAssets().then((assets) => {
  engine.loadAssets(assets, CHAR_W, CHAR_H);
  lastTime = performance.now();
  requestAnimationFrame(frame);
});
