import { hex } from '../engine/webgl.js';

export const WORLD_W = 640;
export const WORLD_H = 270;
export const CANAL_SURFACE_Y = 204;

// Palette anchored strictly to refs/locked/anchor_locked.jpg
const P = {
  bgSkyTop: hex('#16293a'),
  bgSkyBot: hex('#31576e'),
  bgWallDark: hex('#0e1a26'),
  bgWallMid: hex('#162736'),
  bgBridge: hex('#12202d'),
  bgBridgeHi: hex('#243c4f'),

  concreteDark: hex('#1b2834'),
  concreteMid: hex('#283a49'),
  concreteTop: hex('#3e576b'),
  concreteShadow: hex('#111a23'),

  ironDark: hex('#0e151d'),
  ironMid: hex('#1a2530'),
  ironHi: hex('#2f4152'),

  corridorBg: hex('#0b1620'),
  corridorWall: hex('#142736'),
  corridorRib: hex('#1d384c'),

  fgPipe: hex('#070c12'),
  fgPipeHi: hex('#121c27'),
  fgCable: hex('#05090d'),

  waterDeep: hex('#091b28'),
  puddleTint: hex('#143547'),

  cyanCore: hex('#c8ffff'),
  cyanMid: hex('#28f0ff'),
  amberCore: hex('#ffe29c'),
  amberMid: hex('#ff9d3b'),
  magentaCore: hex('#ff99cc'),
  magentaMid: hex('#ff3d96'),

  coneAmber: hex('#ff9d3b', 0.16),
  coneCyan: hex('#28f0ff', 0.10),
};

export class CyberLevel {
  constructor() {
    this.terminalActive = false;
    this.terminalPulse = 0;

    // Solid colliders (oneWay platforms can be jumped up through or climbed via ladder)
    this.solids = [
      { x: -16, y: 0, w: 48, h: 270, oneWay: false, material: 'concrete' }, // Left boundary wall
      { x: 0, y: 184, w: 176, h: 86, oneWay: false, material: 'concrete' }, // Left deck
      { x: 176, y: 184, w: 154, h: 12, oneWay: false, material: 'metal' },  // Grated bridge
      { x: 330, y: 184, w: 310, h: 86, oneWay: false, material: 'concrete' }, // Right deck & corridor
      { x: 234, y: 112, w: 246, h: 12, oneWay: true, material: 'concrete' },  // Upper terminal platform
      { x: 624, y: 0, w: 32, h: 270, oneWay: false, material: 'metal' },     // Right blast door wall
    ];

    this.ladder = { x: 278, y: 108, w: 16, h: 76 };
    this.terminal = { x: 365, y: 112, interactRadius: 28 };
  }

  toggleTerminal() {
    this.terminalActive = !this.terminalActive;
    this.terminalPulse = 1.0;
    return this.terminalActive;
  }

  update(dt) {
    if (this.terminalPulse > 0) {
      this.terminalPulse = Math.max(0, this.terminalPulse - dt * 1.4);
    }
  }

  getLights(time, player) {
    const flicker = 0.92 + Math.sin(time * 13.0) * 0.04 + Math.sin(time * 29.0) * 0.04;
    const termBoost = this.terminalActive ? 1.38 : 1.0;
    const pulseWave = this.terminalPulse > 0 ? Math.sin(this.terminalPulse * Math.PI) * 0.9 : 0;

    const lights = [
      // 1. Left doorway warm amber strip
      { x: 58, y: 92, radius: 120, stretchY: 0.72, color: [1.0, 0.58, 0.22], intensity: 1.45 },
      // 2. Ladder warm amber cage lantern (warmer & stronger to cast reflection into canal)
      { x: 311, y: 140, radius: 125, stretchY: 0.90, color: [1.0, 0.60, 0.18], intensity: 1.95 * flicker },
      // 3. Upper terminal room cyan ceiling tube
      { x: 364, y: 18, radius: 138, stretchY: 0.85, color: [0.16, 0.94, 1.0], intensity: 1.35 * termBoost },
      // 4. CRT Terminal glow
      { x: 365, y: 88, radius: 75 + pulseWave * 55, stretchY: 1.0, color: [0.22, 0.96, 1.0], intensity: (0.95 + pulseWave) * termBoost },
      // 5. Lower-right corridor ceiling cyan tube 1
      { x: 404, y: 142, radius: 108, stretchY: 0.92, color: [0.14, 0.92, 1.0], intensity: 1.35 },
      // 6. Lower-right corridor vertical neon pillars
      { x: 404, y: 164, radius: 88, stretchY: 1.0, color: [0.18, 0.95, 1.0], intensity: 1.15 },
      { x: 446, y: 164, radius: 92, stretchY: 1.0, color: [0.18, 0.95, 1.0], intensity: 1.1 },
      // 7. Central background shaft cool ambient backlight
      { x: 162, y: 96, radius: 145, stretchY: 0.75, color: [0.24, 0.56, 0.74], intensity: 0.78 },
      // 8. Distant magenta sign tint
      { x: 194, y: 78, radius: 55, stretchY: 1.0, color: [1.0, 0.26, 0.60], intensity: 0.58 },
      // 9. Extended right corridor lights (visible as camera pans right)
      { x: 518, y: 152, radius: 115, stretchY: 0.95, color: [0.16, 0.94, 1.0], intensity: 1.35 },
      { x: 590, y: 156, radius: 98, stretchY: 1.0, color: [1.0, 0.45, 0.28], intensity: 1.05 },
      // 10. Player visor & techwear micro-light
      { x: player.x, y: player.y - 23, radius: 54, stretchY: 1.0, color: [0.25, 0.96, 1.0], intensity: 0.78 },
    ];

    if (player.slashTimer > 0) {
      lights.push({
        x: player.x + player.facing * 20,
        y: player.y - 16,
        radius: 75,
        stretchY: 1.0,
        color: [0.35, 1.0, 1.0],
        intensity: 1.85,
      });
    }

    return lights;
  }

  drawOpaque(batch, camX, time, player) {
    // ---------------------------------------------------------
    // 1. PARALLAX BACKGROUND SHAFT (parallax 0.25x, metaTag 0.15)
    // ---------------------------------------------------------
    const bgX = -camX * 0.25;
    // Smooth vertical misty canyon sky gradient (mode 5 = zero banding)
    batch.pushQuad(0, 0, 480, 194, P.bgSkyTop, [0, 0, 0], 0.15, 5, 0);

    // Distant megastructure stepped silhouettes inside shaft
    batch.pushQuad(bgX + 104, 0, 26, 190, P.bgWallMid, [0, 0, 0], 0.15, 2, 1);
    batch.pushQuad(bgX + 188, 0, 34, 190, P.bgWallMid, [0, 0, 0], 0.15, 2, 2);
    batch.pushQuad(bgX + 128, 36, 14, 150, P.bgWallDark, [0, 0, 0], 0.15, 2, 3);
    batch.pushQuad(bgX + 210, 20, 42, 175, P.bgWallDark, [0, 0, 0], 0.15, 2, 4);

    // Distant cross-shaft skybridges
    const bridges = [24, 76, 126];
    for (const by of bridges) {
      batch.pushQuad(bgX + 118, by, 96, 4, P.bgBridge, [0, 0, 0], 0.15, 0, 0);
      batch.pushQuad(bgX + 118, by - 3, 96, 1, P.bgBridgeHi, [0, 0, 0], 0.15, 0, 0);
      for (let rx = 122; rx < 212; rx += 8) {
        batch.pushQuad(bgX + rx, by - 3, 1, 3, P.bgBridgeHi, [0, 0, 0], 0.15, 0, 0);
      }
    }

    // Distant vertical pixel neon signs (cyan & magenta)
    const signPulse = 0.85 + Math.sin(time * 2.3) * 0.15;
    batch.pushQuad(bgX + 150, 56, 6, 22, P.cyanCore, [0.2 * signPulse, 0.9 * signPulse, 1.0 * signPulse], 0.15);
    for (let sy = 58; sy < 76; sy += 4) {
      batch.pushQuad(bgX + 152, sy, 2, 2, P.bgWallDark, [0, 0, 0], 0.15);
    }
    batch.pushQuad(bgX + 189, 68, 6, 18, P.magentaCore, [0.95, 0.22, 0.55], 0.15);
    for (let sy = 70; sy < 84; sy += 4) {
      batch.pushQuad(bgX + 191, sy, 2, 2, P.bgWallDark, [0, 0, 0], 0.15);
    }
    // Small distant amber & cyan marker lights
    batch.pushQuad(bgX + 141, 108, 8, 2, P.amberCore, [0.9, 0.55, 0.15], 0.15);
    batch.pushQuad(bgX + 140, 62, 3, 4, P.cyanCore, [0.2, 0.9, 1.0], 0.15);
    batch.pushQuad(bgX + 174, 114, 2, 5, P.cyanCore, [0.2, 0.9, 1.0], 0.15);

    // Mid-distant framing pillars flanking the shaft
    const midBgX = -camX * 0.45;
    batch.pushQuad(midBgX + 46, 0, 58, 190, P.bgWallDark, [0, 0, 0], 0.15, 2, 5);
    batch.pushQuad(midBgX + 216, 0, 68, 190, P.bgWallDark, [0, 0, 0], 0.15, 2, 6);

    // ---------------------------------------------------------
    // 2. MIDGROUND ARCHITECTURE (1.0x world space)
    // ---------------------------------------------------------
    const wx = -camX;

    // Left concrete wall & recessed doorway
    batch.concreteSlab(wx + 0, 0, 44, 184, P.concreteDark, P.concreteMid, P.concreteShadow, 1);
    batch.concreteSlab(wx + 44, 0, 26, 86, P.concreteMid, P.concreteTop, P.concreteShadow, 2);
    // Dark recessed doorway interior
    batch.pushQuad(wx + 42, 86, 24, 98, P.ironDark);
    batch.pushQuad(wx + 46, 90, 18, 94, hex('#12161b'));
    batch.concreteSlab(wx + 60, 86, 8, 98, P.concreteMid, P.concreteTop, P.concreteShadow, 3);
    // Warm amber overhead door strip
    batch.neonTube(wx + 50, 84, 16, 3, P.amberCore, [1.0, 0.62, 0.18]);

    // Subterranean deep canal water (y: 204..270, metaTag = 1.0, styleMode = 3)
    batch.pushQuad(wx + 172, CANAL_SURFACE_Y, 164, 66, P.waterDeep, [0, 0, 0], 1.0, 3, 1);
    // Bright thin meniscus line at canal surface
    batch.pushQuad(wx + 174, CANAL_SURFACE_Y, 158, 1, hex('#2e6580'), [0.05, 0.18, 0.24], 1.0, 3, 2);

    // Left concrete deck & canal retaining wall
    batch.concreteSlab(wx + 0, 184, 176, 22, P.concreteMid, P.concreteTop, P.concreteShadow, 4);
    batch.concreteSlab(wx + 0, 206, 176, 64, P.concreteDark, P.concreteMid, P.concreteShadow, 5);
    // Retaining lip
    batch.concreteSlab(wx + 162, 184, 14, 86, P.concreteDark, P.concreteTop, P.concreteShadow, 6);

    // Left concrete shallow puddles (metaTag = 0.5, styleMode = 3)
    batch.pushQuad(wx + 74, 184, 44, 3, P.puddleTint, [0, 0, 0], 0.5, 3, 3);
    batch.pushQuad(wx + 128, 184, 24, 2, P.puddleTint, [0, 0, 0], 0.5, 3, 4);

    // Center steel-truss grated bridge spanning the canal
    batch.trussBridge(wx + 176, 184, 154, 14, P.ironMid, P.ironHi, P.ironDark);

    // Right building wall behind ladder & upper structure
    batch.concreteSlab(wx + 266, 124, 64, 60, P.concreteDark, P.concreteMid, P.concreteShadow, 7);
    // Upper cantilevered concrete room frame & platform
    batch.concreteSlab(wx + 234, 112, 246, 12, P.concreteMid, P.concreteTop, P.concreteShadow, 8);
    batch.trussBridge(wx + 236, 120, 92, 8, P.ironMid, P.ironHi, P.ironDark);

    // Upper terminal chamber interior (x: 326..480, y: 0..112)
    batch.pushQuad(wx + 324, 0, 156, 112, P.corridorBg, [0, 0, 0], 0, 2, 9);
    batch.concreteSlab(wx + 318, 0, 12, 112, P.concreteDark, P.concreteMid, P.concreteShadow, 10);
    batch.concreteSlab(wx + 318, 0, 322, 12, P.concreteDark, P.concreteMid, P.concreteShadow, 11);
    batch.concreteSlab(wx + 422, 12, 218, 112, P.concreteDark, P.concreteMid, P.concreteShadow, 12);
    batch.pipe(wx + 462, 12, 8, 112, false, P.ironDark, P.ironMid, P.fgCable);
    batch.pipe(wx + 530, 36, 90, 8, true, P.ironDark, P.ironMid, P.fgCable);

    // Upper room overhead cyan tube
    batch.neonTube(wx + 340, 13, 46, 3, P.cyanCore, [0.22, 0.96, 1.0]);

    // Upper puddle under terminal
    batch.pushQuad(wx + 342, 112, 54, 2, P.puddleTint, [0, 0, 0], 0.5, 3, 5);
    // Dripping water icicle/lip below upper ledge
    batch.pushQuad(wx + 371, 124, 2, 7, hex('#58c8e0'), [0.1, 0.4, 0.5]);

    // Interactive CRT Data Terminal at x=365, y=112
    const tx = wx + 354;
    const ty = 74;
    batch.pushQuad(tx + 2, ty + 18, 18, 20, P.ironMid); // base cabinet
    batch.pushQuad(tx + 3, ty + 18, 16, 2, P.ironHi);
    batch.pushQuad(tx + 1, ty + 2, 20, 16, P.ironMid);  // monitor casing
    batch.pushQuad(tx + 2, ty + 3, 18, 14, P.ironDark); // screen bezel
    const scrGlow = this.terminalActive ? [0.35, 1.0, 1.0] : [0.12, 0.72, 0.85];
    batch.pushQuad(tx + 4, ty + 5, 14, 10, hex('#164b5c'), scrGlow);
    // Pixel readout lines on CRT screen
    for (let ly = 0; ly < 4; ly++) {
      const lw = 6 + ((ly * 5 + (this.terminalActive ? Math.floor(time * 6) : 0)) % 7);
      batch.pushQuad(tx + 5, ty + 6 + ly * 2, lw, 1, P.cyanCore, scrGlow);
    }
    // Status LED
    const ledCol = this.terminalActive ? hex('#55ff99') : P.amberCore;
    const ledEmissive = this.terminalActive ? [0.2, 1.0, 0.45] : [0.95, 0.55, 0.15];
    batch.pushQuad(tx + 16, ty + 22, 2, 2, ledCol, ledEmissive);

    // Diegetic [E] interaction prompt if player is near terminal
    if (Math.hypot(player.x - this.terminal.x, player.y - this.terminal.y) < this.terminal.interactRadius + 8) {
      const bob = Math.round(Math.sin(time * 5) * 1.5);
      const px = wx + this.terminal.x - 7;
      const py = 58 + bob;
      batch.pushQuad(px, py, 14, 11, hex('#08131d'), [0.05, 0.25, 0.35]);
      batch.pushQuad(px, py, 14, 1, P.cyanMid, [0.2, 0.9, 1.0]);
      batch.pushQuad(px, py + 10, 14, 1, P.cyanMid, [0.2, 0.9, 1.0]);
      // Pixel letter 'E'
      batch.pushQuad(px + 5, py + 3, 1, 5, P.cyanCore, [0.3, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 3, 3, 1, P.cyanCore, [0.3, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 5, 2, 1, P.cyanCore, [0.3, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 7, 3, 1, P.cyanCore, [0.3, 1.0, 1.0]);
    }

    // Vertical iron ladder & warm amber cage lantern
    batch.ladder(wx + this.ladder.x, this.ladder.y, this.ladder.h, P.ironMid, P.ironHi, hex('#4f687d'));
    batch.pipe(wx + 320, 134, 4, 50, false, P.ironMid, P.ironHi, P.ironDark);

    // Amber cage lantern at (311, 138)
    batch.pushQuad(wx + 305, 132, 6, 2, P.ironMid); // wall bracket
    batch.pushQuad(wx + 308, 134, 6, 10, P.ironDark);
    batch.pushQuad(wx + 309, 136, 4, 6, P.amberCore, [1.0, 0.64, 0.20]);
    batch.pushQuad(wx + 308, 138, 6, 1, P.ironDark); // cage bar

    // Lower-right recessed cyan neon corridor (x: 330..640, y: 124..184)
    batch.concreteSlab(wx + 330, 124, 310, 14, P.concreteDark, P.concreteMid, P.concreteShadow, 13);
    batch.pushQuad(wx + 338, 138, 302, 46, P.corridorBg, [0, 0, 0], 0, 2, 14);
    // Perspective corridor framing ribs
    for (let rx = 352; rx < 610; rx += 46) {
      batch.pushQuad(wx + rx, 138, 4, 46, P.corridorRib);
    }
    // Corridor ceiling cyan light bars
    batch.neonTube(wx + 372, 140, 52, 3, P.cyanCore, [0.22, 0.96, 1.0]);
    batch.neonTube(wx + 500, 140, 44, 3, P.cyanCore, [0.22, 0.96, 1.0]);
    // Corridor vertical glowing cyan pillars
    for (const vx of [376, 404, 446, 514, 558]) {
      batch.neonTube(wx + vx, 148, 3, 28, P.cyanCore, [0.20, 0.94, 1.0]);
    }
    // Right blast door at x=614
    batch.concreteSlab(wx + 612, 138, 28, 46, P.ironMid, P.ironHi, P.ironDark, 15);
    batch.neonTube(wx + 615, 152, 2, 12, P.amberCore, [1.0, 0.55, 0.2]);

    // Lower-right deck & canal wall
    batch.concreteSlab(wx + 330, 184, 310, 22, P.concreteMid, P.concreteTop, P.concreteShadow, 16);
    batch.concreteSlab(wx + 330, 206, 310, 64, P.concreteDark, P.concreteMid, P.concreteShadow, 17);

    // Bright shallow puddles inside lower-right neon corridor (metaTag = 0.5)
    batch.pushQuad(wx + 344, 184, 38, 4, P.puddleTint, [0, 0, 0], 0.5, 3, 6);
    batch.pushQuad(wx + 394, 184, 52, 4, P.puddleTint, [0, 0, 0], 0.5, 3, 7);
    batch.pushQuad(wx + 488, 184, 56, 4, P.puddleTint, [0, 0, 0], 0.5, 3, 8);

    // ---------------------------------------------------------
    // 3. FOREGROUND SILHOUETTES (parallax 1.16x)
    // ---------------------------------------------------------
    const fgX = -camX * 1.16;
    // Left vertical & horizontal dark drainage pipes
    batch.pipe(fgX + 4, 0, 12, 102, false, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.pipe(fgX + 0, 206, 112, 12, true, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.pipe(fgX + 94, 212, 14, 58, false, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.pipe(fgX + 18, 226, 84, 10, true, P.fgPipe, P.fgPipeHi, P.fgCable);

    // Hanging foreground catenary cables top-left & bottom-right (kept below floor level)
    batch.cable(fgX + 0, 14, fgX + 148, 0, 18, 2, P.fgCable);
    batch.cable(fgX + 26, 0, fgX + 178, 8, 24, 1, P.fgCable);
    batch.cable(fgX + 0, 152, fgX + 140, 270, 16, 1, P.fgCable);
    batch.pipe(fgX + 412, 222, 110, 10, true, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.cable(fgX + 402, 270, fgX + 510, 204, -6, 2, P.fgCable);
  }

  drawTranslucent(batch, camX) {
    const wx = -camX;
    // Diagonal warm amber volumetric light cone from left doorway
    for (let i = 0; i < 12; i++) {
      const y = 88 + i * 8;
      const w = 16 + i * 3;
      const x = wx + 50 + i * 1.6;
      batch.pushQuad(x, y, w, 9, P.coneAmber, [0, 0, 0], 0, 4, i);
    }
    // Subtle cyan volumetric mist beneath upper terminal neon tube
    batch.pushQuad(wx + 338, 16, 52, 42, P.coneCyan, [0, 0, 0], 0, 4, 20);
  }
}
