import { hex } from '../engine/webgl.js';

const BG = hex('#060d14', 0.84);
const BORDER_DARK = hex('#132230', 0.95);
const BORDER_HI = hex('#3d6278', 0.95);
const CREST_CYAN = hex('#28f0ff', 0.95);
const CREST_CORE = hex('#c8ffff', 1.0);
const CREST_GREEN = hex('#40f59b', 1.0);

const HP_EMPTY = hex('#1c141c', 0.9);
const HP_FILL = hex('#e8405a', 1.0);
const HP_HI = hex('#ff99aa', 1.0);

const EN_EMPTY = hex('#0d1c26', 0.9);
const EN_FILL = hex('#24e8ff', 1.0);
const EN_HI = hex('#b8ffff', 1.0);

const PIP_OFF = hex('#142330', 0.85);
const PIP_CYAN = hex('#28f0ff', 1.0);
const PIP_MAG = hex('#ff489c', 1.0);
const PIP_WHITE = hex('#ecffff', 1.0);
const NODE_ON = hex('#40f59b', 1.0);

export function drawPixelHud(batch, player, level, drone, time) {
  const ox = 11;
  const oy = 10;

  // 1. Subtle backing plate under bars
  batch.pushQuad(ox + 12, oy + 2, 56, 12, BG);
  batch.pushQuad(ox + 12, oy + 1, 56, 1, BORDER_DARK);
  batch.pushQuad(ox + 12, oy + 14, 56, 1, BORDER_DARK);
  batch.pushQuad(ox + 68, oy + 2, 1, 12, BORDER_DARK);

  // 2. Diamond cyber-crest emblem (15x15 native pixel art)
  const cx = ox + 7;
  const cy = oy + 7;
  for (let dy = -7; dy <= 7; dy++) {
    const hw = 7 - Math.abs(dy);
    batch.pushQuad(cx - hw, cy + dy, hw * 2 + 1, 1, BG);
    batch.pushQuad(cx - hw, cy + dy, 1, 1, dy <= 0 ? BORDER_HI : BORDER_DARK);
    batch.pushQuad(cx + hw, cy + dy, 1, 1, dy <= 0 ? BORDER_HI : BORDER_DARK);
  }
  const pulse = level.terminalActive || player.slashTimer > 0 || Math.sin(time * 3.0) > 0.2;
  batch.pushQuad(cx - 2, cy - 2, 5, 5, BORDER_DARK);
  batch.pushQuad(cx - 1, cy - 2, 3, 5, CREST_CYAN);
  batch.pushQuad(cx - 2, cy - 1, 5, 3, CREST_CYAN);
  batch.pushQuad(cx - 1, cy - 1, 3, 3, pulse ? CREST_CORE : CREST_CYAN);
  if (level.terminalActive) {
    batch.pushQuad(cx, cy, 1, 1, CREST_GREEN);
  }

  // 3. Segmented HP bar (5 segments)
  const bx = ox + 17;
  const by = oy + 4;
  for (let i = 0; i < player.maxHp; i++) {
    const sx = bx + i * 10;
    batch.pushQuad(sx, by, 8, 4, HP_EMPTY);
    if (i < player.hp) {
      batch.pushQuad(sx, by, 8, 4, HP_FILL);
      batch.pushQuad(sx, by, 8, 1, HP_HI);
    }
  }

  // 4. Stamina / Dash Energy bar
  const ey = oy + 10;
  const maxW = 48;
  const fillW = Math.round((player.energy / player.maxEnergy) * maxW);
  batch.pushQuad(bx, ey, maxW, 2, EN_EMPTY);
  if (fillW > 0) {
    batch.pushQuad(bx, ey, fillW, 2, EN_FILL);
    batch.pushQuad(bx, ey, fillW, 1, EN_HI);
  }

  // 5. Combo indicator pips (1=cyan, 2=magenta, 3=white-cyan) + Relay LED
  const py = oy + 16;
  for (let i = 1; i <= 3; i++) {
    const active = player.comboStep >= i && (player.slashTimer > 0 || player.comboWindow > 0);
    const col = !active ? PIP_OFF : i === 1 ? PIP_CYAN : i === 2 ? PIP_MAG : PIP_WHITE;
    batch.pushQuad(bx + (i - 1) * 7, py, 5, 2, col);
  }

  // Relay active pip
  batch.pushQuad(bx + 26, py, 2, 2, level.terminalActive ? NODE_ON : PIP_OFF);

  // Subtle drone takedown counter pips (up to 5 tiny amber dots)
  const shownKills = Math.min(5, drone.kills);
  for (let i = 0; i < shownKills; i++) {
    batch.pushQuad(bx + 32 + i * 3, py, 2, 2, hex('#ffaa44', 0.95));
  }
}
