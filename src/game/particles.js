import { hex } from '../engine/webgl.js';
import { FLOOR_Y, UPPER_Y, CANAL_SURFACE_Y } from './level.js';

const RAIN_COL = hex('#5c89a6', 0.30);
const SPLASH_COL = hex('#8cd6f0', 0.62);
const DRIP_COL = hex('#7ae8ff', 0.85);
const MIST_COL = hex('#2c4f69', 0.14);
const SPARK_CYAN = [0.22, 0.96, 1.0, 1.0];
const EMISSIVE_CYAN = [0.22, 0.96, 1.0];
const SPARK_MAGENTA = [1.0, 0.32, 0.68, 1.0];
const EMISSIVE_MAGENTA = [1.0, 0.28, 0.62];
const SPARK_AMBER = [1.0, 0.72, 0.25, 1.0];
const EMISSIVE_AMBER = [1.0, 0.58, 0.16];
const AFTERIMAGE_COL = hex('#143c4f', 1.0);

export class ParticleSystem {
  constructor(worldW, worldH) {
    this.worldW = worldW;
    this.worldH = worldH;

    this.rain = [];
    for (let i = 0; i < 105; i++) {
      this.rain.push({
        x: Math.random() * worldW,
        y: Math.random() * worldH,
        len: 5 + Math.floor(Math.random() * 6),
        speed: 175 + Math.random() * 75,
      });
    }

    this.drips = [
      { x: 386, y: 124, vy: 0, wait: 0.4, maxY: CANAL_SURFACE_Y },
      { x: 245, y: 124, vy: 0, wait: 1.1, maxY: CANAL_SURFACE_Y },
      { x: 92, y: 24, vy: 0, wait: 0.8, maxY: FLOOR_Y },
    ];

    this.mist = [];
    for (let i = 0; i < 16; i++) {
      this.mist.push({
        x: 155 + Math.random() * 190,
        y: 192 + Math.random() * 12,
        w: 18 + Math.random() * 26,
        h: 4 + Math.random() * 4,
        vx: (Math.random() - 0.5) * 8,
      });
    }

    this.sparks = [];
    this.splashes = [];
    this.afterimages = [];
    this.rings = [];
  }

  spawnSplash(x, y, count = 4) {
    for (let i = 0; i < count; i++) {
      this.splashes.push({
        x: x + (Math.random() - 0.5) * 6,
        y,
        vx: (Math.random() - 0.5) * 44,
        vy: -20 - Math.random() * 28,
        life: 0.18 + Math.random() * 0.12,
      });
    }
  }

  spawnSparks(x, y, dir, count = 10, palette = 'cyan') {
    for (let i = 0; i < count; i++) {
      this.sparks.push({
        x,
        y,
        vx: dir * (35 + Math.random() * 115) + (Math.random() - 0.5) * 45,
        vy: (Math.random() - 0.5) * 75,
        life: 0.14 + Math.random() * 0.16,
        palette,
      });
    }
  }

  spawnAfterimage(x, y, facing, w, h) {
    this.afterimages.push({
      x,
      y,
      facing,
      w,
      h,
      life: 0.20,
      maxLife: 0.20,
    });
  }

  spawnThrusterRing(x, y) {
    this.rings.push({ x, y, w: 6, speed: 68, life: 0.18, maxLife: 0.18, palette: 'cyan' });
    this.spawnSparks(x, y, 0, 8, 'cyan');
  }

  spawnShockwave(x, y) {
    this.rings.push({ x, y: y - 2, w: 10, speed: 150, life: 0.22, maxLife: 0.22, palette: 'cyan' });
    this.spawnSplash(x - 6, y, 6);
    this.spawnSplash(x + 6, y, 6);
    this.spawnSparks(x, y - 4, -1, 7, 'cyan');
    this.spawnSparks(x, y - 4, 1, 7, 'cyan');
  }

  spawnHackBits(x0, y0, x1, y1) {
    for (let i = 0; i < 4; i++) {
      const t = i / 4;
      this.sparks.push({
        x: x0 + (x1 - x0) * t + (Math.random() - 0.5) * 4,
        y: y0 + (y1 - y0) * t + (Math.random() - 0.5) * 6,
        vx: (x1 - x0) * 1.4,
        vy: -14 - Math.random() * 16,
        life: 0.22 + Math.random() * 0.15,
        palette: 'cyan',
      });
    }
  }

  update(dt) {
    for (const r of this.rain) {
      r.x -= r.speed * 0.16 * dt;
      r.y += r.speed * dt;

      let hit = false;
      if (r.y >= FLOOR_Y && r.y <= FLOOR_Y + 5 && (r.x < 176 || r.x > 330)) {
        hit = true;
      } else if (r.y >= UPPER_Y && r.y <= UPPER_Y + 4 && r.x >= 234 && r.x <= 448) {
        hit = true;
      } else if (r.y >= CANAL_SURFACE_Y) {
        hit = true;
      }

      if (hit && Math.random() < 0.25) {
        this.splashes.push({
          x: r.x,
          y: r.y - 1,
          vx: (Math.random() - 0.5) * 20,
          vy: -10 - Math.random() * 12,
          life: 0.14,
        });
      }

      if (hit || r.y > this.worldH) {
        r.y = -Math.random() * 30;
        r.x = Math.random() * (this.worldW + 40);
      }
    }

    for (const d of this.drips) {
      if (d.wait > 0) {
        d.wait -= dt;
      } else {
        d.vy += 320 * dt;
        d.y += d.vy * dt;
        if (d.y >= d.maxY) {
          this.spawnSplash(d.x, d.maxY - 1, 3);
          d.y = d.maxY === CANAL_SURFACE_Y ? 124 : 24;
          d.vy = 0;
          d.wait = 0.7 + Math.random() * 1.4;
        }
      }
    }

    for (const m of this.mist) {
      m.x += m.vx * dt;
      if (m.x < 145) m.x = 330;
      if (m.x > 335) m.x = 150;
    }

    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 180 * dt;
      s.life -= dt;
      if (s.life <= 0) this.splashes.splice(i, 1);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.w += ring.speed * dt;
      ring.life -= dt;
      if (ring.life <= 0) this.rings.splice(i, 1);
    }
  }

  drawOpaque(batch, camX) {
    for (const a of this.afterimages) {
      const sx = Math.round(a.x - camX);
      const sy = Math.round(a.y);
      const ratio = a.life / a.maxLife;
      const step = ratio > 0.5 ? 2 : 3;
      for (let py = 0; py < a.h; py += step) {
        for (let px = (py % 4 === 0 ? 0 : 1); px < a.w; px += 3) {
          batch.pushQuad(sx + px, sy + py, 1, 1, AFTERIMAGE_COL, [0.06, 0.38, 0.48]);
        }
      }
    }

    for (const d of this.drips) {
      if (d.wait <= 0) {
        batch.pushQuad(d.x - camX, d.y, 1, 2, DRIP_COL, [0.1, 0.45, 0.55]);
      }
    }

    for (const ring of this.rings) {
      const rx = Math.round(ring.x - camX - ring.w * 0.5);
      batch.pushQuad(rx, ring.y, 3, 2, SPARK_CYAN, EMISSIVE_CYAN);
      batch.pushQuad(rx + ring.w - 3, ring.y, 3, 2, SPARK_CYAN, EMISSIVE_CYAN);
      batch.pushQuad(rx + 3, ring.y + 1, Math.max(1, ring.w - 6), 1, SPARK_CYAN, [0.1, 0.5, 0.6]);
    }

    for (const s of this.sparks) {
      const col = s.palette === 'magenta' ? SPARK_MAGENTA : s.palette === 'amber' ? SPARK_AMBER : SPARK_CYAN;
      const em = s.palette === 'magenta' ? EMISSIVE_MAGENTA : s.palette === 'amber' ? EMISSIVE_AMBER : EMISSIVE_CYAN;
      batch.pushQuad(s.x - camX, s.y, 2, 1, col, em);
    }
  }

  drawTranslucent(batch, camX) {
    for (const r of this.rain) {
      const sx = r.x - camX;
      if (sx < -10 || sx > 490) continue;
      for (let i = 0; i < r.len; i += 2) {
        batch.pushQuad(sx - i * 0.22, r.y + i, 1, 2, RAIN_COL);
      }
    }

    for (const s of this.splashes) {
      batch.pushQuad(s.x - camX, s.y, 1, 1, SPLASH_COL);
    }

    for (const m of this.mist) {
      batch.pushQuad(m.x - camX, m.y, m.w, m.h, MIST_COL);
    }
  }
}
