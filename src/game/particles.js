import { hex } from '../engine/webgl.js';

const RAIN_COL = hex('#5c89a6', 0.34);
const SPLASH_COL = hex('#8cd6f0', 0.58);
const DRIP_COL = hex('#7ae8ff', 0.85);
const MIST_COL = hex('#2c4f69', 0.16);
const SPARK_CYAN = [0.22, 0.96, 1.0, 1.0];
const EMISSIVE_CYAN = [0.2, 0.95, 1.0];
const AFTERIMAGE_COL = hex('#19465c', 1.0);

export class ParticleSystem {
  constructor(worldW, worldH) {
    this.worldW = worldW;
    this.worldH = worldH;

    this.rain = [];
    for (let i = 0; i < 110; i++) {
      this.rain.push({
        x: Math.random() * worldW,
        y: Math.random() * worldH,
        len: 5 + Math.floor(Math.random() * 6),
        speed: 170 + Math.random() * 80,
      });
    }

    this.drips = [
      { x: 372, y: 118, vy: 0, wait: 0.4, maxY: 204 },
      { x: 244, y: 120, vy: 0, wait: 1.1, maxY: 204 },
      { x: 88, y: 34, vy: 0, wait: 0.8, maxY: 184 },
    ];

    this.mist = [];
    for (let i = 0; i < 16; i++) {
      this.mist.push({
        x: 155 + Math.random() * 190,
        y: 194 + Math.random() * 14,
        w: 18 + Math.random() * 26,
        h: 4 + Math.random() * 4,
        vx: (Math.random() - 0.5) * 8,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.sparks = [];
    this.splashes = [];
    this.afterimages = [];
  }

  spawnSplash(x, y, count = 4) {
    for (let i = 0; i < count; i++) {
      this.splashes.push({
        x: x + (Math.random() - 0.5) * 4,
        y,
        vx: (Math.random() - 0.5) * 38,
        vy: -18 - Math.random() * 26,
        life: 0.18 + Math.random() * 0.12,
      });
    }
  }

  spawnSparks(x, y, dir, count = 10) {
    for (let i = 0; i < count; i++) {
      this.sparks.push({
        x,
        y,
        vx: dir * (40 + Math.random() * 110) + (Math.random() - 0.5) * 45,
        vy: (Math.random() - 0.5) * 70,
        life: 0.14 + Math.random() * 0.16,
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
      life: 0.18,
      maxLife: 0.18,
    });
  }

  update(dt, solids) {
    // Rain streaks
    for (const r of this.rain) {
      r.x -= r.speed * 0.16 * dt;
      r.y += r.speed * dt;

      // Occasional splash on main floor/platforms
      let hit = false;
      if (r.y >= 184 && r.y <= 189 && (r.x < 176 || r.x > 330)) {
        hit = true;
      } else if (r.y >= 112 && r.y <= 116 && r.x >= 240 && r.x <= 480) {
        hit = true;
      } else if (r.y >= 204) {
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

    // Dripping water drops
    for (const d of this.drips) {
      if (d.wait > 0) {
        d.wait -= dt;
      } else {
        d.vy += 320 * dt;
        d.y += d.vy * dt;
        if (d.y >= d.maxY) {
          this.spawnSplash(d.x, d.maxY - 1, 3);
          d.y = d.maxY === 204 ? 118 : 34;
          d.vy = 0;
          d.wait = 0.7 + Math.random() * 1.4;
        }
      }
    }

    // Mist drift
    for (const m of this.mist) {
      m.x += m.vx * dt;
      if (m.x < 145) m.x = 330;
      if (m.x > 335) m.x = 150;
    }

    // Splashes & sparks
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
  }

  drawOpaque(batch, camX) {
    // Glowing sparks & drips + dithered dash afterimages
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

    for (const s of this.sparks) {
      batch.pushQuad(s.x - camX, s.y, 2, 1, SPARK_CYAN, EMISSIVE_CYAN);
    }
  }

  drawTranslucent(batch, camX) {
    for (const r of this.rain) {
      const sx = r.x - camX;
      if (sx < -10 || sx > 490) continue;
      // Diagonal pixel rain (stair-stepped 1px slices)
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
