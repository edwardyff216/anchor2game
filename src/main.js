import { PixelWebGL2Engine, LOGICAL_W } from './engine/webgl.js';
import { CyberLevel, WORLD_W, WORLD_H, FLOOR_Y, CANAL_SURFACE_Y } from './game/level.js';
import { CyberPlayer } from './game/player.js';
import { ParticleSystem } from './game/particles.js';
import { ProceduralAudio } from './game/audio.js';

const canvas = document.getElementById('game');
const hudBar = document.getElementById('hud-bar');
const hudStats = document.getElementById('hud-stats');
const terminalLog = document.getElementById('terminal-log');

const params = new URLSearchParams(window.location.search);
if (params.get('clean') === '1') {
  hudBar.classList.add('hidden');
}

const engine = new PixelWebGL2Engine(canvas);
const audio = new ProceduralAudio();
const particles = new ParticleSystem(WORLD_W, WORLD_H);
const level = new CyberLevel();
// Start near left-center concrete platform facing right, matching PIXELGAME.jpg (FLOOR_Y = 188)
const player = new CyberPlayer(148, FLOOR_Y, audio, particles);

const keys = new Set();
const justPressed = new Set();

const handleKeyDown = (e) => {
  audio.unlock();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
  if (!keys.has(e.code)) {
    justPressed.add(e.code);
  }
  keys.add(e.code);

  if (e.code === 'KeyH') {
    hudBar.classList.toggle('hidden');
  }
};

const handleKeyUp = (e) => {
  keys.delete(e.code);
};

window.addEventListener('keydown', handleKeyDown);
window.addEventListener('keyup', handleKeyUp);
canvas.addEventListener('pointerdown', () => {
  audio.unlock();
  canvas.focus();
});

let camX = 0;
let simTime = 0;
let lastTime = performance.now();
let accumulator = 0;
let fps = 60;
let fpsFrames = 0;
let fpsTimer = 0;
let termHideTimer = 0;

function showTerminalMessage(active) {
  if (active) {
    terminalLog.innerHTML =
      '<strong>[NODE-07 // MOSS-AQUEDUCT RELAY]</strong><br/>' +
      '状态：辅助电源在线 · 水位正常<br/>' +
      '记录：东侧隔离走廊已解锁通道验证';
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
  level.update(dt);
  particles.update(dt);

  // Terminal interaction
  if (input.interactPressed) {
    const dist = Math.hypot(player.x - level.terminal.x, player.y - level.terminal.y);
    if (dist <= level.terminal.interactRadius + 10) {
      const active = level.toggleTerminal();
      player.startHack(level.terminal.x);
      audio.playTerminal();
      showTerminalMessage(active);
    }
  }

  if (termHideTimer > 0) {
    termHideTimer -= dt;
    if (termHideTimer <= 0) {
      terminalLog.classList.remove('visible');
    }
  }

  // Smooth Metroidvania camera deadzone: keeps initial framing at x=0, pans right past x=240
  const targetCamX = Math.max(0, Math.min(WORLD_W - LOGICAL_W, player.x - LOGICAL_W * 0.5));
  camX += (targetCamX - camX) * Math.min(1, dt * 6.5);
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

  // Subtle integer micro-shake during slash
  const shakeX = player.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
  const renderCamX = Math.max(0, Math.min(WORLD_W - LOGICAL_W, Math.round(camX) + shakeX));
  const lights = level.getLights(simTime, player);

  engine.renderFrame(
    simTime,
    renderCamX,
    CANAL_SURFACE_Y,
    lights,
    (batch) => {
      level.drawOpaque(batch, renderCamX, simTime, player);
      particles.drawOpaque(batch, renderCamX);
      player.drawOpaque(batch, renderCamX);
    },
    (batch) => {
      level.drawTranslucent(batch, renderCamX);
      particles.drawTranslucent(batch, renderCamX);
    }
  );

  fpsFrames++;
  fpsTimer += rawDt;
  if (fpsTimer >= 0.35) {
    fps = Math.round(fpsFrames / fpsTimer);
    fpsFrames = 0;
    fpsTimer = 0;
    hudStats.textContent = `WebGL2 480×270 · ${fps} FPS · ${engine.drawCalls} DC · ${player.state}`;
  }

  requestAnimationFrame(frame);
}

// Inspection & Critic Playtest Hook
window.__GAME_DEBUG__ = {
  get fps() {
    return fps;
  },
  get drawCalls() {
    return engine.drawCalls;
  },
  get lightsCount() {
    return level.getLights(simTime, player).length;
  },
  get terminalActive() {
    return level.terminalActive;
  },
  get comboStep() {
    return player.comboStep;
  },
  get doubleJumpAvailable() {
    return player.doubleJumpAvailable;
  },
  get camera() {
    return { x: Math.round(camX), y: 0 };
  },
  get player() {
    return {
      x: Math.round(player.x),
      y: Math.round(player.y),
      vx: Math.round(player.vx),
      vy: Math.round(player.vy),
      state: player.state,
      facing: player.facing,
      onGround: player.onGround,
      onLadder: player.onLadder,
      wallSlideDir: player.wallSlideDir,
    };
  },
  setPlayerPos(x, y) {
    player.x = x;
    player.y = y;
    player.vx = 0;
    player.vy = 0;
  },
  triggerAction(name) {
    if (name === 'slash') justPressed.add('KeyJ');
    else if (name === 'dash') justPressed.add('ShiftLeft');
    else if (name === 'jump') justPressed.add('Space');
    else if (name === 'interact') justPressed.add('KeyE');
  },
};

requestAnimationFrame(frame);
