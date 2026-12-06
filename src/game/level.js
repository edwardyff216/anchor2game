import { hex } from '../engine/webgl.js';

export const WORLD_W = 640;
export const WORLD_H = 270;
export const FLOOR_Y = 188;
export const UPPER_Y = 114;
export const CANAL_SURFACE_Y = 202;

// Palette anchored strictly to refs/locked/anchor_locked.jpg
const P = {
  bgSkyTop: hex('#132535'),
  bgWallDark: hex('#0b1520'),
  bgWallMid: hex('#132332'),
  bgWallLite: hex('#1c3345'),
  bgBridge: hex('#101d29'),
  bgBridgeHi: hex('#274154'),

  concreteTopPlane: hex('#223342'),
  concreteDark: hex('#17232e'),
  concreteMid: hex('#243645'),
  concreteTop: hex('#3f596e'),
  concreteShadow: hex('#0e161f'),

  ironDark: hex('#0b1117'),
  ironMid: hex('#18232e'),
  ironHi: hex('#34495c'),

  corridorBg: hex('#08121b'),
  corridorWall: hex('#10212f'),
  corridorFloor: hex('#182c3b'),
  corridorRib: hex('#1d384c'),

  fgPipe: hex('#060a0f'),
  fgPipeHi: hex('#111b25'),
  fgCable: hex('#04070b'),

  waterDeep: hex('#071722'),

  cyanCore: hex('#d4ffff'),
  cyanMid: hex('#28f0ff'),
  amberCore: hex('#ffe9a6'),
  amberMid: hex('#ff9d3b'),
  magentaCore: hex('#ffa6d4'),

  coneAmber: hex('#ff9d3b', 0.22),
  coneCyan: hex('#28f0ff', 0.11),
  shaftMist: hex('#569ab8', 0.16),
};

export class CyberLevel {
  constructor() {
    this.terminalActive = false;
    this.terminalPulse = 0;

    // Solid colliders (aligned with 2.5D walkable floor y=188 and upper platform y=114)
    this.solids = [
      { x: -16, y: 0, w: 48, h: 270, oneWay: false, material: 'concrete' },   // Left wall (wall-slideable)
      { x: 0, y: FLOOR_Y, w: 176, h: 82, oneWay: false, material: 'concrete' }, // Left deck
      { x: 176, y: FLOOR_Y, w: 154, h: 12, oneWay: false, material: 'metal' },  // Grated bridge
      { x: 330, y: FLOOR_Y, w: 310, h: 82, oneWay: false, material: 'concrete' }, // Right deck & corridor
      { x: 234, y: UPPER_Y, w: 214, h: 10, oneWay: true, material: 'concrete' }, // Upper terminal platform
      { x: 448, y: 0, w: 192, h: 124, oneWay: false, material: 'concrete' },   // Upper-right solid enclosure
      { x: 612, y: 0, w: 32, h: 270, oneWay: false, material: 'metal' },       // Right blast door wall
    ];

    this.ladder = { x: 278, y: 96, w: 16, h: 92 };
    this.terminal = { x: 365, y: UPPER_Y, interactRadius: 30 };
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
    const termBoost = this.terminalActive ? 1.42 : 1.0;
    const pulseWave = this.terminalPulse > 0 ? Math.sin(this.terminalPulse * Math.PI) * 0.95 : 0;

    const lights = [
      // 1. Left doorway warm amber strip
      { x: 58, y: 92, radius: 132, stretchY: 0.72, color: [1.0, 0.58, 0.22], intensity: 1.55 },
      // 2. Ladder warm amber cage lantern (strong golden pool reflecting onto ladder & canal water)
      { x: 311, y: 138, radius: 135, stretchY: 0.88, color: [1.0, 0.58, 0.16], intensity: 2.15 * flicker },
      // 3. Upper terminal room cyan ceiling tube
      { x: 364, y: 18, radius: 140, stretchY: 0.85, color: [0.16, 0.94, 1.0], intensity: 1.42 * termBoost },
      // 4. CRT Terminal glow
      { x: 365, y: 88, radius: 78 + pulseWave * 55, stretchY: 1.0, color: [0.22, 0.96, 1.0], intensity: (0.98 + pulseWave) * termBoost },
      // 5. Lower-right corridor front cyan tube
      { x: 404, y: 138, radius: 112, stretchY: 0.92, color: [0.14, 0.92, 1.0], intensity: 1.42 },
      // 6. Lower-right corridor vertical neon pillars
      { x: 404, y: 164, radius: 92, stretchY: 1.0, color: [0.18, 0.95, 1.0], intensity: 1.2 },
      { x: 444, y: 164, radius: 96, stretchY: 1.0, color: [0.18, 0.95, 1.0], intensity: 1.15 },
      // 7. Central background shaft cool misty backlight
      { x: 162, y: 110, radius: 150, stretchY: 0.72, color: [0.24, 0.58, 0.76], intensity: 0.85 },
      // 8. Distant magenta sign tint
      { x: 194, y: 78, radius: 58, stretchY: 1.0, color: [1.0, 0.26, 0.60], intensity: 0.62 },
      // 9. Extended right corridor lights (visible as camera pans right)
      { x: 518, y: 152, radius: 118, stretchY: 0.95, color: [0.16, 0.94, 1.0], intensity: 1.38 },
      { x: 590, y: 156, radius: 100, stretchY: 1.0, color: [1.0, 0.45, 0.28], intensity: 1.1 },
      // 10. Player visor & techwear micro-light
      { x: player.x, y: player.y - 23, radius: 56, stretchY: 1.0, color: [0.25, 0.96, 1.0], intensity: 0.82 },
    ];

    if (player.slashTimer > 0) {
      const slashCol = player.comboStep === 2 ? [1.0, 0.35, 0.72] : [0.35, 1.0, 1.0];
      lights.push({
        x: player.x + player.facing * 20,
        y: player.y - 16,
        radius: player.comboStep === 3 || player.state === 'plunge' ? 96 : 78,
        stretchY: 1.0,
        color: slashCol,
        intensity: player.comboStep === 3 ? 2.2 : 1.85,
      });
    }

    return lights;
  }

  drawOpaque(batch, camX, time, player) {
    // ---------------------------------------------------------
    // 1. PARALLAX BACKGROUND SHAFT (parallax 0.25x, metaTag 0.15)
    // ---------------------------------------------------------
    const bgX = -camX * 0.25;
    // Smooth vertical misty canyon sky gradient (mode 5)
    batch.pushQuad(0, 0, 480, 194, P.bgSkyTop, [0, 0, 0], 0.15, 5, 0);

    // Towering stepped subterranean megastructure shafts
    batch.pushQuad(bgX + 94, 0, 34, 192, P.bgWallMid, [0, 0, 0], 0.15, 2, 1);
    batch.pushQuad(bgX + 188, 0, 44, 192, P.bgWallMid, [0, 0, 0], 0.15, 2, 2);
    batch.pushQuad(bgX + 128, 32, 16, 158, P.bgWallDark, [0, 0, 0], 0.15, 2, 3);
    batch.pushQuad(bgX + 174, 48, 14, 142, P.bgWallDark, [0, 0, 0], 0.15, 2, 4);
    batch.pushQuad(bgX + 206, 16, 52, 176, P.bgWallDark, [0, 0, 0], 0.15, 2, 5);

    // Distant cross-shaft skybridges with guardrails & support struts
    for (const by of [24, 76, 126]) {
      batch.pushQuad(bgX + 116, by, 98, 4, P.bgBridge, [0, 0, 0], 0.15, 0, 0);
      batch.pushQuad(bgX + 116, by - 3, 98, 1, P.bgBridgeHi, [0, 0, 0], 0.15, 0, 0);
      for (let rx = 120; rx < 212; rx += 7) {
        batch.pushQuad(bgX + rx, by - 3, 1, 3, P.bgBridgeHi, [0, 0, 0], 0.15, 0, 0);
      }
    }

    // Distant vertical pixel-glyph neon signs (cyan & magenta) + tiny windows
    const signPulse = 0.86 + Math.sin(time * 2.3) * 0.14;
    batch.pushQuad(bgX + 149, 54, 7, 24, P.cyanCore, [0.22 * signPulse, 0.92 * signPulse, 1.0 * signPulse], 0.15);
    for (let sy = 56; sy < 76; sy += 4) {
      batch.pushQuad(bgX + 151, sy, 3, 1, P.bgWallDark, [0, 0, 0], 0.15);
    }
    batch.pushQuad(bgX + 189, 68, 6, 18, P.magentaCore, [0.95, 0.24, 0.56], 0.15);
    for (let sy = 70; sy < 84; sy += 4) {
      batch.pushQuad(bgX + 191, sy, 2, 1, P.bgWallDark, [0, 0, 0], 0.15);
    }
    batch.pushQuad(bgX + 140, 108, 9, 2, P.amberCore, [0.95, 0.55, 0.15], 0.15);
    batch.pushQuad(bgX + 139, 62, 3, 4, P.cyanCore, [0.2, 0.9, 1.0], 0.15);
    batch.pushQuad(bgX + 174, 114, 2, 5, P.cyanCore, [0.2, 0.9, 1.0], 0.15);
    batch.pushQuad(bgX + 182, 92, 2, 3, P.cyanCore, [0.18, 0.85, 0.95], 0.15);

    // Mid-distant framing pillars flanking the shaft
    const midBgX = -camX * 0.45;
    batch.pushQuad(midBgX + 42, 0, 62, 190, P.bgWallDark, [0, 0, 0], 0.15, 2, 6);
    batch.pushQuad(midBgX + 218, 0, 68, 190, P.bgWallDark, [0, 0, 0], 0.15, 2, 7);

    // ---------------------------------------------------------
    // 2. MIDGROUND ARCHITECTURE (1.0x world space)
    // ---------------------------------------------------------
    const wx = -camX;

    // Left concrete wall & recessed doorway
    batch.concreteSlab(wx + 0, 0, 42, 184, P.concreteDark, P.concreteMid, P.concreteShadow, 1);
    batch.concreteSlab(wx + 42, 0, 28, 84, P.concreteMid, P.concreteTop, P.concreteShadow, 2);
    // Recessed doorway interior with subtle warm-lit inner wall bricks
    batch.pushQuad(wx + 42, 84, 24, 100, P.ironDark);
    batch.concreteSlab(wx + 46, 88, 16, 96, hex('#1a191b'), hex('#292624'), P.ironDark, 19);
    batch.concreteSlab(wx + 60, 84, 8, 100, P.concreteMid, P.concreteTop, P.concreteShadow, 3);
    // Warm amber overhead door strip
    batch.neonTube(wx + 49, 83, 17, 3, P.amberCore, [1.0, 0.62, 0.18]);

    // Subterranean deep canal water (y: 202..270, metaTag = 1.0, styleMode = 3)
    batch.pushQuad(wx + 172, CANAL_SURFACE_Y, 164, 68, P.waterDeep, [0, 0, 0], 1.0, 3, 1);
    batch.pushQuad(wx + 174, CANAL_SURFACE_Y, 158, 1, hex('#33718f'), [0.06, 0.22, 0.30], 1.0, 3, 2);

    // Left 2.5D concrete walkway (top plane 184..192, crisp front lip 192..205, abutment below)
    batch.pushQuad(wx + 0, 184, 176, 8, P.concreteTopPlane, [0, 0, 0], 0, 1, 21);
    batch.concreteSlab(wx + 0, 192, 176, 15, P.concreteMid, P.concreteTop, P.concreteShadow, 4);
    batch.concreteSlab(wx + 0, 207, 176, 63, P.concreteDark, P.concreteMid, P.concreteShadow, 5);
    // Canal retaining lip & dark waterline grime
    batch.concreteSlab(wx + 162, 192, 14, 78, P.concreteDark, P.concreteTop, P.concreteShadow, 6);
    batch.pushQuad(wx + 162, 200, 14, 5, P.ironDark);

    // Organic irregular floor puddles on left concrete deck
    batch.irregularPuddle(wx + 74, 186, 46, 4, 11);
    batch.irregularPuddle(wx + 126, 187, 22, 3, 12);

    // Center 2.5D steel-truss perspective metal grate bridge spanning the canal
    batch.perspectiveGrateBridge(wx + 176, 185, 154, 7, 9, P.ironMid, P.ironHi, P.ironDark);

    // Right building wall behind ladder
    batch.concreteSlab(wx + 266, 124, 64, 62, P.concreteDark, P.concreteMid, P.concreteShadow, 7);

    // Upper cantilevered concrete room frame & 2.5D platform (top plane y: 112..116)
    batch.pushQuad(wx + 234, 112, 214, 4, P.concreteTopPlane, [0, 0, 0], 0, 1, 22);
    batch.concreteSlab(wx + 234, 116, 214, 8, P.concreteMid, P.concreteTop, P.concreteShadow, 8);
    batch.trussBridge(wx + 236, 120, 92, 7, P.ironMid, P.ironHi, P.ironDark);

    // Upper terminal chamber interior (x: 326..448, y: 0..112)
    batch.pushQuad(wx + 324, 0, 124, 112, P.corridorBg, [0, 0, 0], 0, 2, 9);
    // Recessed dark doorway behind-right of terminal
    batch.pushQuad(wx + 404, 18, 40, 94, P.fgPipe);
    batch.pushQuad(wx + 404, 18, 2, 94, P.ironMid);
    // Upper room concrete framing & solid east block (x: 448..640)
    batch.concreteSlab(wx + 318, 0, 12, 112, P.concreteDark, P.concreteMid, P.concreteShadow, 10);
    batch.concreteSlab(wx + 318, 0, 322, 12, P.concreteDark, P.concreteMid, P.concreteShadow, 11);
    batch.concreteSlab(wx + 448, 12, 192, 112, P.concreteDark, P.concreteMid, P.concreteShadow, 12);
    batch.pipe(wx + 474, 12, 8, 112, false, P.ironDark, P.ironMid, P.fgCable);
    batch.pipe(wx + 530, 36, 90, 8, true, P.ironDark, P.ironMid, P.fgCable);

    // Upper room overhead cyan tube
    batch.neonTube(wx + 340, 13, 46, 3, P.cyanCore, [0.22, 0.96, 1.0]);

    // Upper ledge puddle & dripping water stalactites
    batch.irregularPuddle(wx + 344, 112, 48, 3, 13);
    batch.pushQuad(wx + 244, 124, 2, 6, hex('#68d8f0'), [0.1, 0.4, 0.5]);
    batch.pushQuad(wx + 385, 124, 2, 8, hex('#68d8f0'), [0.1, 0.4, 0.5]);
    batch.pushQuad(wx + 388, 124, 1, 5, hex('#4ab5cc'), [0.08, 0.3, 0.4]);

    // Detailed CRT Data Terminal at x=365, y=114
    const tx = wx + 353;
    const ty = 74;
    batch.pushQuad(tx + 2, ty + 20, 19, 20, P.ironMid); // base cabinet
    batch.pushQuad(tx + 3, ty + 20, 17, 2, P.ironHi);  // sloped keyboard shelf
    batch.pushQuad(tx + 1, ty + 2, 21, 18, P.ironMid); // monitor hood
    batch.pushQuad(tx + 2, ty + 3, 19, 15, P.ironDark);
    const scrGlow = this.terminalActive ? [0.38, 1.0, 1.0] : [0.15, 0.78, 0.92];
    batch.pushQuad(tx + 4, ty + 5, 15, 11, hex('#164f61'), scrGlow);
    for (let ly = 0; ly < 4; ly++) {
      const lw = 6 + ((ly * 5 + (this.terminalActive ? Math.floor(time * 7) : 0)) % 8);
      batch.pushQuad(tx + 5, ty + 6 + ly * 2, lw, 1, P.cyanCore, scrGlow);
    }
    const ledCol = this.terminalActive ? hex('#55ff99') : P.amberCore;
    const ledEmissive = this.terminalActive ? [0.2, 1.0, 0.45] : [0.95, 0.55, 0.15];
    batch.pushQuad(tx + 17, ty + 24, 2, 2, ledCol, ledEmissive);

    // Diegetic [E] interaction badge near terminal
    if (Math.hypot(player.x - this.terminal.x, player.y - this.terminal.y) < this.terminal.interactRadius + 8) {
      const bob = Math.round(Math.sin(time * 5) * 1.5);
      const px = wx + this.terminal.x - 7;
      const py = 56 + bob;
      batch.pushQuad(px, py, 14, 11, hex('#08131d'), [0.05, 0.25, 0.35]);
      batch.pushQuad(px, py, 14, 1, P.cyanMid, [0.2, 0.9, 1.0]);
      batch.pushQuad(px, py + 10, 14, 1, P.cyanMid, [0.2, 0.9, 1.0]);
      batch.pushQuad(px + 5, py + 3, 1, 5, P.cyanCore, [0.3, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 3, 3, 1, P.cyanCore, [0.3, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 5, 2, 1, P.cyanCore, [0.3, 1.0, 1.0]);
      batch.pushQuad(px + 6, py + 7, 3, 1, P.cyanCore, [0.3, 1.0, 1.0]);
    }

    // Vertical iron ladder extending 18px above upper platform (y: 96..188)
    batch.ladder(wx + this.ladder.x, this.ladder.y, this.ladder.h, P.ironMid, P.ironHi, hex('#5a758c'));
    // Subtle warm amber rim catchlight on right rail of ladder facing lantern
    batch.pushQuad(wx + this.ladder.x + 15, 126, 1, 32, hex('#ffb357'), [0.35, 0.18, 0.04]);
    batch.pipe(wx + 320, 134, 4, 52, false, P.ironMid, P.ironHi, P.ironDark);

    // Detailed wrought-iron amber cage lantern at (311, 138)
    batch.pushQuad(wx + 304, 131, 8, 2, P.ironMid); // wall bracket
    batch.pushQuad(wx + 307, 133, 8, 12, P.ironDark);
    batch.pushQuad(wx + 308, 135, 6, 8, P.amberMid, [1.0, 0.56, 0.14]);
    batch.pushQuad(wx + 309, 136, 4, 6, P.amberCore, [1.0, 0.72, 0.25]);
    batch.pushQuad(wx + 307, 138, 8, 1, P.ironDark); // horizontal cage bar
    batch.pushQuad(wx + 310, 134, 1, 10, P.ironDark); // vertical cage bar

    // Lower-right 2.5D receding cyan neon corridor (x: 330..640, y: 124..192)
    batch.concreteSlab(wx + 330, 124, 310, 12, P.concreteDark, P.concreteMid, P.concreteShadow, 13);
    batch.pushQuad(wx + 336, 136, 304, 52, P.corridorBg, [0, 0, 0], 0, 2, 14);
    // Perspective receding ceiling & floor trim inside corridor
    batch.pushPolyQuad(wx + 336, 136, wx + 464, 136, wx + 448, 146, wx + 354, 146, P.corridorWall);
    batch.pushQuad(wx + 350, 146, 260, 42, P.corridorBg);
    for (let rx = 354; rx < 610; rx += 44) {
      batch.pushQuad(wx + rx, 136, 4, 52, P.corridorRib);
    }
    // Front & recessed inner overhead cyan tubes
    batch.neonTube(wx + 374, 137, 54, 3, P.cyanCore, [0.22, 0.96, 1.0]);
    batch.neonTube(wx + 346, 149, 24, 2, P.cyanCore, [0.16, 0.85, 0.95]);
    batch.neonTube(wx + 500, 139, 44, 3, P.cyanCore, [0.22, 0.96, 1.0]);
    // Depth-scaled vertical cyan neon pillars along corridor wall
    batch.neonTube(wx + 378, 152, 2, 24, P.cyanCore, [0.18, 0.92, 1.0]);
    batch.neonTube(wx + 404, 148, 3, 30, P.cyanCore, [0.22, 0.96, 1.0]);
    batch.neonTube(wx + 444, 145, 3, 34, P.cyanCore, [0.24, 0.98, 1.0]);
    batch.neonTube(wx + 514, 147, 3, 30, P.cyanCore, [0.20, 0.94, 1.0]);
    batch.neonTube(wx + 558, 149, 3, 28, P.cyanCore, [0.18, 0.92, 1.0]);

    // Right blast door at x=612
    batch.concreteSlab(wx + 612, 136, 28, 52, P.ironMid, P.ironHi, P.ironDark, 15);
    batch.neonTube(wx + 615, 152, 2, 12, P.amberCore, [1.0, 0.55, 0.2]);

    // Lower-right 2.5D walkway top plane + front slab + retaining wall
    batch.pushQuad(wx + 330, 184, 310, 8, P.corridorFloor, [0, 0, 0], 0, 1, 23);
    batch.concreteSlab(wx + 330, 192, 310, 15, P.concreteMid, P.concreteTop, P.concreteShadow, 16);
    batch.concreteSlab(wx + 330, 207, 310, 63, P.concreteDark, P.concreteMid, P.concreteShadow, 17);
    batch.pushQuad(wx + 330, 200, 14, 5, P.ironDark);

    // Vivid irregular cyan floor puddles inside corridor
    batch.irregularPuddle(wx + 344, 185, 38, 4, 14);
    batch.irregularPuddle(wx + 394, 185, 52, 5, 15);
    batch.irregularPuddle(wx + 488, 185, 56, 4, 16);

    // ---------------------------------------------------------
    // 3. FOREGROUND SILHOUETTES (parallax 1.16x)
    // ---------------------------------------------------------
    const fgX = -camX * 1.16;
    batch.pipe(fgX + 4, 0, 12, 104, false, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.pipe(fgX + 0, 206, 112, 12, true, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.pipe(fgX + 94, 212, 14, 58, false, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.pipe(fgX + 18, 226, 84, 10, true, P.fgPipe, P.fgPipeHi, P.fgCable);

    // Sweeping top-left catenary cables + bottom-right pipe strictly below y=204
    batch.cable(fgX + 0, 12, fgX + 150, 0, 20, 2, P.fgCable);
    batch.cable(fgX + 22, 0, fgX + 184, 10, 26, 1, P.fgCable);
    batch.cable(fgX + 0, 148, fgX + 144, 270, 16, 1, P.fgCable);
    batch.pipe(fgX + 412, 222, 110, 10, true, P.fgPipe, P.fgPipeHi, P.fgCable);
    batch.cable(fgX + 402, 270, fgX + 510, 208, -6, 2, P.fgCable);
  }

  drawTranslucent(batch, camX) {
    const wx = -camX;
    // Slanted warm amber volumetric light beam from doorway using pushPolyQuad
    batch.pushPolyQuad(
      wx + 49, 86,
      wx + 66, 86,
      wx + 128, 189,
      wx + 56, 189,
      P.coneAmber, [0, 0, 0], 0, 4, 1
    );
    // Luminous cool mist rising at base of central shaft behind player
    batch.pushPolyQuad(
      wx + 100, 144,
      wx + 235, 144,
      wx + 245, 188,
      wx + 90, 188,
      P.shaftMist, [0, 0, 0], 0, 4, 2
    );
    // Subtle cyan volumetric mist beneath upper terminal neon tube
    batch.pushPolyQuad(
      wx + 340, 16,
      wx + 386, 16,
      wx + 394, 72,
      wx + 332, 72,
      P.coneCyan, [0, 0, 0], 0, 4, 3
    );
  }
}
