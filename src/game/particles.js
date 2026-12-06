import { hex } from '../engine/webgl.js';
import { FLOOR_Y, UPPER_Y, CANAL_SURFACE_Y } from './level.js';

const RAIN_COL = hex('#699ab8', 0.25);
const RAIN_FAR = hex('#4b7591', 0.14);
const SPLASH_COL = hex('#9ee2fa', 0.65);
const DRIP_COL = hex('#88f0ff', 0.88);
const RIPPLE_COL = hex('#7cdcf2', 0.42);
const MIST_COL = hex('#528aa8', 0.14);
const STEAM_COL = hex('#88bfd6', 0.16);

const MOTE_AMBER = hex('#ffc46b', 0.48);
const MOTE_CYAN = hex('#6df4ff', 0.42);

const SPARK_CYAN = [0.28, 0.98, 1.0, 1.0];
const EMISSIVE_CYAN = [0.28, 0.98, 1.0];
const SPARK_MAGENTA = [1.0, 0.36, 0.72, 1.0];
const EMISSIVE_MAGENTA = [1.0, 0.30, 0.66];
const SPARK_AMBER = [1.0, 0.74, 0.28, 1.0];
const EMISSIVE_AMBER = [1.0, 0.58, 0.18];
const WHITE_CORE = [1.0, 1.0, 1.0, 1.0];

const DEBRIS_DARK = hex('#18242f');
const DEBRIS_HI = hex('#3c576e');

export class ParticleSystem {
  constructor(worldW, worldH) {
    this.worldW = worldW;
    this.worldH = worldH;

    // Two-depth pixel rain (near crisp streaks + far subtle shaft rain)
    this.rain = [];
    for (let i = 0; i < 82; i++) {
      const far = i >= 52;
      this.rain.push({
        x: Math.random() * worldW,
        y: Math.random() * worldH,
        len: far ? 3 + Math.floor(Math.random() * 3) : 5 + Math.floor(Math.random() * 5),
        speed: far ? 115 + Math.random() * 45 : 190 + Math.random() * 75,
        far,
      });
    }

    // Drips hanging from the exact stalactite tips in anchor_locked.jpg
    this.drips = [
      { x: 385, y: 82, vy: 0, wait: 0.4, maxY: FLOOR_Y },
      { x: 242, y: 84, vy: 0, wait: 1.1, maxY: CANAL_SURFACE_Y + 8 },
      { x: 311, y: 18, vy: 0, wait: 0.8, maxY: FLOOR_Y },
      { x: 101, y: 24, vy: 0, wait: 1.5, maxY: FLOOR_Y },
    ];

    // Drifting Bayer-dithered subterranean mist wisps above canal & central shaft base
    this.mist = [];
    for (let i = 0; i < 12; i++) {
      this.mist.push({
        x: 118 + Math.random() * 195,
        y: 162 + Math.random() * 34,
        w: 22 + Math.random() * 28,
        h: 5 + Math.random() * 5,
        vx: (i % 2 === 0 ? 1 : -1) * (4 + Math.random() * 5),
      });
    }

    // Floating luminous dust motes inside amber doorway cone, lantern halo, and cyan corridor
    this.motes = [];
    const zones = [
      { x0: 50, x1: 112, y0: 96, y1: 184, color: 'amber', count: 8 },
      { x0: 284, x1: 334, y0: 92, y1: 146, color: 'amber', count: 7 },
      { x0: 344, x1: 452, y0: 118, y1: 184, color: 'cyan', count: 9 },
      { x0: 338, x1: 412, y0: 18, y1: 70, color: 'cyan', count: 6 },
    ];
    for (const z of zones) {
      for (let i = 0; i < z.count; i++) {
        this.motes.push({
          x: z.x0 + Math.random() * (z.x1 - z.x0),
          y: z.y0 + Math.random() * (z.y1 - z.y0),
          z,
          phase: Math.random() * Math.PI * 2,
          vy: -3 - Math.random() * 4,
          color: z.color,
        });
      }
    }

    // Gentle rising steam wisps from grate edge & pipe vent
    this.steam = [];
    this.steamTimer = 0;

    this.sparks = [];
    this.splashes = [];
    this.rings = [];
    this.ripples = [];
    this.glints = [];
    this.debris = [];
  }

  spawnRipple(x, y, maxW = 14) {
    if (this.ripples.length > 28) this.ripples.shift();
    this.ripples.push({
      x,
      y,
      w: 3,
      maxW,
      life: 0.42,
      maxLife: 0.42,
    });
  }

  spawnSplash(x, y, count = 4) {
    if (y >= FLOOR_Y - 2 && y <= FLOOR_Y + 4 && (x < 176 || x > 328)) {
      this.spawnRipple(x, y, 11 + Math.random() * 5);
    } else if (y >= CANAL_SURFACE_Y) {
      this.spawnRipple(x, y, 16 + Math.random() * 8);
    }
    for (let i = 0; i < count; i++) {
      this.splashes.push({
        x: x + (Math.random() - 0.5) * 6,
        y,
        vx: (Math.random() - 0.5) * 46,
        vy: -20 - Math.random() * 30,
        life: 0.18 + Math.random() * 0.14,
      });
    }
  }

  spawnSparks(x, y, dir, count = 10, palette = 'cyan') {
    for (let i = 0; i < count; i++) {
      this.sparks.push({
        x,
        y,
        vx: dir * (38 + Math.random() * 120) + (Math.random() - 0.5) * 58,
        vy: (Math.random() - 0.5) * 84 - 12,
        life: 0.16 + Math.random() * 0.18,
        palette,
        gravity: palette === 'amber' ? 190 : 80,
      });
    }
  }

  spawnGlint(x, y, palette = 'cyan') {
    this.glints.push({ x, y, life: 0.11, maxLife: 0.11, palette });
  }

  spawnDebris(x, y, count = 10) {
    for (let i = 0; i < count; i++) {
      this.debris.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 150,
        vy: -60 - Math.random() * 110,
        size: Math.random() < 0.4 ? 3 : 2,
        life: 0.9 + Math.random() * 0.6,
        bright: i % 3 === 0,
      });
    }
  }

  spawnThrusterRing(x, y) {
    this.rings.push({ x, y, w: 8, speed: 82, life: 0.18, maxLife: 0.18 });
    this.spawnSparks(x, y, 0, 8, 'cyan');
  }

  spawnShockwave(x, y) {
    this.rings.push({ x, y: y - 2, w: 12, speed: 175, life: 0.24, maxLife: 0.24 });
    this.spawnSplash(x - 8, y, 6);
    this.spawnSplash(x + 8, y, 6);
    this.spawnRipple(x, Math.min(248, y + 14), 34);
    this.spawnSparks(x, y - 4, -1, 9, 'cyan');
    this.spawnSparks(x, y - 4, 1, 9, 'cyan');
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
        gravity: 0,
      });
    }
  }

  update(dt) {
    for (const r of this.rain) {
      r.x -= r.speed * 0.15 * dt;
      r.y += r.speed * dt;

      let hit = false;
      if (!r.far && r.y >= FLOOR_Y && r.y <= FLOOR_Y + 5 && (r.x < 178 || r.x > 326)) {
        hit = true;
      } else if (!r.far && r.y >= UPPER_Y && r.y <= UPPER_Y + 4 && r.x >= 234 && r.x <= 448) {
        hit = true;
      } else if (r.y >= CANAL_SURFACE_Y + (r.far ? 30 : 4) && r.x >= 176 && r.x <= 328) {
        hit = true;
        if (!r.far && Math.random() < 0.22) {
          this.spawnRipple(r.x, CANAL_SURFACE_Y + 6 + Math.random() * 44, 10 + Math.random() * 7);
        }
      }

      if (hit && !r.far && Math.random() < 0.24) {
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
          d.y = d.x === 385 ? 82 : d.x === 242 ? 84 : d.x === 311 ? 18 : 24;
          d.vy = 0;
          d.wait = 0.75 + Math.random() * 1.5;
        }
      }
    }

    for (const m of this.mist) {
      m.x += m.vx * dt;
      if (m.x < 105) m.x = 320;
      if (m.x > 325) m.x = 110;
    }

    for (const mo of this.motes) {
      mo.phase += dt * 1.8;
      mo.x += Math.sin(mo.phase) * 4 * dt;
      mo.y += mo.vy * dt;
      if (mo.y < mo.z.y0) {
        mo.y = mo.z.y1;
        mo.x = mo.z.x0 + Math.random() * (mo.z.x1 - mo.z.x0);
      }
    }

    this.steamTimer -= dt;
    if (this.steamTimer <= 0) {
      this.steamTimer = 0.42;
      this.steam.push({
        x: 204 + Math.random() * 10,
        y: 192,
        vx: (Math.random() - 0.3) * 6,
        vy: -10 - Math.random() * 8,
        size: 3,
        life: 1.15,
        maxLife: 1.15,
      });
    }
    for (let i = this.steam.length - 1; i >= 0; i--) {
      const st = this.steam[i];
      st.x += st.vx * dt;
      st.y += st.vy * dt;
      st.size += dt * 3.5;
      st.life -= dt;
      if (st.life <= 0) this.steam.splice(i, 1);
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
      s.vy += (s.gravity ?? 80) * dt;
      s.life -= dt;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const db = this.debris[i];
      db.x += db.vx * dt;
      db.y += db.vy * dt;
      db.vy += 420 * dt;
      if (db.y >= FLOOR_Y - 1 && (db.x < 178 || db.x > 326)) {
        db.y = FLOOR_Y - 1;
        db.vy = -db.vy * 0.42;
        db.vx *= 0.72;
      } else if (db.y >= CANAL_SURFACE_Y + 8 && db.x >= 178 && db.x <= 326) {
        this.spawnRipple(db.x, db.y, 14);
        this.debris.splice(i, 1);
        continue;
      }
      db.life -= dt;
      if (db.life <= 0) this.debris.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.w += ring.speed * dt;
      ring.life -= dt;
      if (ring.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.life -= dt;
      const t = 1 - rp.life / rp.maxLife;
      rp.w = 3 + (rp.maxW - 3) * t;
      if (rp.life <= 0) this.ripples.splice(i, 1);
    }

    for (let i = this.glints.length - 1; i >= 0; i--) {
      this.glints[i].life -= dt;
      if (this.glints[i].life <= 0) this.glints.splice(i, 1);
    }
  }

  drawOpaque(batch) {
    for (const d of this.drips) {
      if (d.wait <= 0) {
        batch.pushQuad(d.x, d.y, 1, 2, DRIP_COL, [0.12, 0.5, 0.62]);
      }
    }

    for (const db of this.debris) {
      batch.pushQuad(db.x, db.y, db.size, db.size, db.bright ? DEBRIS_HI : DEBRIS_DARK);
    }

    for (const ring of this.rings) {
      const rx = Math.round(ring.x - ring.w * 0.5);
      batch.pushQuad(rx, ring.y, 3, 2, SPARK_CYAN, EMISSIVE_CYAN);
      batch.pushQuad(rx + ring.w - 3, ring.y, 3, 2, SPARK_CYAN, EMISSIVE_CYAN);
      batch.pushQuad(rx + 3, ring.y + 1, Math.max(1, ring.w - 6), 1, SPARK_CYAN, [0.14, 0.58, 0.70]);
    }

    for (const s of this.sparks) {
      const col = s.palette === 'magenta' ? SPARK_MAGENTA : s.palette === 'amber' ? SPARK_AMBER : SPARK_CYAN;
      const em = s.palette === 'magenta' ? EMISSIVE_MAGENTA : s.palette === 'amber' ? EMISSIVE_AMBER : EMISSIVE_CYAN;
      batch.pushQuad(s.x, s.y, 2, 1, col, em);
    }

    // Crisp 4-point iaido / hit-impact star glints
    for (const g of this.glints) {
      const ratio = g.life / g.maxLife;
      const arm = Math.max(2, Math.round(ratio * 8));
      const em = g.palette === 'magenta' ? EMISSIVE_MAGENTA : g.palette === 'amber' ? EMISSIVE_AMBER : EMISSIVE_CYAN;
      batch.pushQuad(g.x - arm, g.y, arm * 2 + 1, 1, WHITE_CORE, em);
      batch.pushQuad(g.x, g.y - arm, 1, arm * 2 + 1, WHITE_CORE, em);
      batch.pushQuad(g.x - 1, g.y - 1, 3, 3, WHITE_CORE, em);
    }
  }

  drawTranslucent(batch) {
    // Subterranean drifting mist wisps
    for (const m of this.mist) {
      batch.pushQuad(m.x, m.y, m.w, m.h, MIST_COL, [0, 0, 0], 0, 2, 0);
    }

    // Rising steam wisps from grate bridge
    for (const st of this.steam) {
      const a = (st.life / st.maxLife) * STEAM_COL[3];
      batch.pushQuad(st.x - st.size * 0.5, st.y - st.size * 0.5, st.size, st.size, [STEAM_COL[0], STEAM_COL[1], STEAM_COL[2], a], [0, 0, 0], 0, 2, 0);
    }

    // Expanding horizontal water ripple rings
    for (const rp of this.ripples) {
      const a = (rp.life / rp.maxLife) * RIPPLE_COL[3];
      const rx = Math.round(rp.x - rp.w * 0.5);
      const col = [RIPPLE_COL[0], RIPPLE_COL[1], RIPPLE_COL[2], a];
      batch.pushQuad(rx, rp.y, 2, 1, col);
      batch.pushQuad(rx + Math.round(rp.w) - 2, rp.y, 2, 1, col);
      if (rp.w > 7) {
        batch.pushQuad(rx + 2, rp.y - 1, Math.round(rp.w) - 4, 1, [col[0], col[1], col[2], a * 0.45]);
      }
    }

    // Floating dust/rain motes inside light pools
    for (const mo of this.motes) {
      const pulse = 0.55 + 0.45 * Math.sin(mo.phase * 2.1);
      const base = mo.color === 'amber' ? MOTE_AMBER : MOTE_CYAN;
      batch.pushQuad(mo.x, mo.y, 1, 1, [base[0], base[1], base[2], base[3] * pulse]);
    }

    // Two-depth diagonal pixel rain
    for (const r of this.rain) {
      const col = r.far ? RAIN_FAR : RAIN_COL;
      for (let i = 0; i < r.len; i += 2) {
        batch.pushQuad(r.x - i * 0.20, r.y + i, 1, 2, col);
      }
    }

    for (const s of this.splashes) {
      batch.pushQuad(s.x, s.y, 1, 1, SPLASH_COL);
    }
  }
}
