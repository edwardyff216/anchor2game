import { hex } from '../engine/webgl.js';

export const WORLD_W = 480;
export const WORLD_H = 270;
export const FLOOR_Y = 191;
export const UPPER_Y = 74;
export const CANAL_SURFACE_Y = 205;

const CYAN_CORE = hex('#d4ffff');
const CYAN_LINE = hex('#38f2ff', 0.85);
const LED_AMBER = hex('#ffaa3b');
const LED_GREEN = hex('#55ff99');

export class CyberLevel {
  constructor() {
    this.terminalActive = false;
    this.terminalPulse = 0;

    // Exact 1:1 pixel-aligned colliders matching refs/locked/anchor_locked.jpg
    this.solids = [
      { x: -16, y: 0, w: 50, h: 270, oneWay: false, material: 'concrete' },   // Left wall (wall-slide at x=34)
      { x: 0, y: FLOOR_Y, w: 178, h: 79, oneWay: false, material: 'concrete' }, // Left wet concrete walkway
      { x: 178, y: FLOOR_Y, w: 148, h: 12, oneWay: false, material: 'metal' },  // Grated truss bridge
      { x: 326, y: FLOOR_Y, w: 154, h: 79, oneWay: false, material: 'concrete' }, // Right neon corridor floor
      { x: 234, y: UPPER_Y, w: 214, h: 12, oneWay: true, material: 'concrete' }, // Upper CRT terminal ledge
      { x: 444, y: 0, w: 36, h: UPPER_Y, oneWay: false, material: 'concrete' }, // Upper-right room back wall
      { x: 468, y: 0, w: 24, h: 270, oneWay: false, material: 'metal' },       // Right boundary wall (wall-slide at x=468)
    ];

    // Exact iron ladder from anchor_locked.jpg
    this.ladder = { x: 278, y: 63, w: 22, h: 128 };
    // Exact CRT Data Terminal on upper ledge
    this.terminal = { x: 368, y: UPPER_Y, interactRadius: 34 };
  }

  toggleTerminal() {
    this.terminalActive = !this.terminalActive;
    this.terminalPulse = 1.0;
    return this.terminalActive;
  }

  update(dt) {
    if (this.terminalPulse > 0) {
      this.terminalPulse = Math.max(0, this.terminalPulse - dt * 1.15);
    }
  }

  getLanternFlicker(time) {
    return 0.96 + Math.sin(time * 13.0) * 0.04 + Math.sin(time * 29.0) * 0.03;
  }

  getLights(time, player) {
    const flicker = this.getLanternFlicker(time);
    const lights = [
      // Flickering amber cage lantern delta at exact (311, 112)
      {
        x: 311,
        y: 112,
        radius: 68,
        stretchY: 0.95,
        color: [1.0, 0.60, 0.18],
        intensity: (flicker - 0.92) * 3.8 + (this.terminalActive ? 0.15 : 0.0),
      },
      // Live moving cyber-runner visor & green collar cyan light illuminating normals
      {
        x: player.x + player.facing * 4,
        y: player.y - (player.crouching || player.slideTimer > 0 ? 24 : 42),
        radius: 64,
        stretchY: 1.0,
        color: [0.22, 0.95, 1.0],
        intensity: 0.58,
      },
    ];

    if (this.terminalActive) {
      lights.push({
        x: 368,
        y: 44,
        radius: 95,
        stretchY: 1.0,
        color: [0.24, 0.98, 1.0],
        intensity: 0.65,
      });
    }

    if (player.slashTimer > 0) {
      const slashCol = player.comboStep === 2 ? [1.0, 0.32, 0.70] : [0.35, 1.0, 1.0];
      lights.push({
        x: player.x + player.facing * 24,
        y: player.y - 26,
        radius: player.comboStep === 3 || player.plungeActive ? 115 : 85,
        stretchY: 1.0,
        color: slashCol,
        intensity: player.comboStep === 3 ? 1.55 : 1.15,
      });
    }

    return lights;
  }

  drawOpaqueOverlays(batch, time, player) {
    // Live animated CRT scanlines over exact screen area (x: 357..375, y: 36..49)
    const speed = this.terminalActive ? 8.0 : 2.5;
    const scanY = 37 + Math.floor((time * speed) % 10);
    batch.pushQuad(358, scanY, 14, 1, CYAN_CORE, [0.3, 0.95, 1.0]);
    if (this.terminalActive) {
      for (let i = 0; i < 3; i++) {
        const w = 6 + ((i * 5 + Math.floor(time * 6)) % 8);
        batch.pushQuad(358, 38 + i * 3, w, 1, CYAN_LINE, [0.25, 0.95, 1.0]);
      }
    }
    // Pulsing terminal status LED
    const ledCol = this.terminalActive ? LED_GREEN : LED_AMBER;
    const ledEm = this.terminalActive ? [0.2, 1.0, 0.45] : [0.9, 0.5, 0.15];
    batch.pushQuad(373, 56, 2, 2, ledCol, ledEm);

    // Diegetic [E] pixel badge when player is near CRT terminal
    if (Math.hypot(player.x - this.terminal.x, player.y - this.terminal.y) < this.terminal.interactRadius + 10) {
      const bob = Math.round(Math.sin(time * 5) * 1.5);
      const px = this.terminal.x - 7;
      const py = 20 + bob;
      batch.pushQuad(px, py, 14, 11, hex('#061018'), [0.05, 0.25, 0.35]);
      batch.pushQuad(px, py, 14, 1, CYAN_LINE, [0.2, 0.9, 1.0]);
      batch.pushQuad(px, py + 10, 14, 1, CYAN_LINE, [0.2, 0.9, 1.0]);
      batch.pushQuad(px + 5, py + 3, 1, 5, CYAN_CORE, [0.35, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 3, 3, 1, CYAN_CORE, [0.35, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 5, 2, 1, CYAN_CORE, [0.35, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 7, 3, 1, CYAN_CORE, [0.35, 1.0, 1.0]);
    }
  }
}
