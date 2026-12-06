import { hex } from '../engine/webgl.js';

const OUTLINE = hex('#060b10');
const CHASSIS_DARK = hex('#141f29');
const CHASSIS_MID = hex('#243647');
const CHASSIS_HI = hex('#426078');
const EYE_AMBER = hex('#ffc466');
const EYE_AMBER_EM = [1.0, 0.58, 0.16];
const EYE_ALERT = hex('#ff5978');
const EYE_ALERT_EM = [1.0, 0.22, 0.36];
const THRUST_CYAN = hex('#7af6ff');
const THRUST_EM = [0.22, 0.92, 1.0];
const CONE_AMBER = hex('#ffaa44', 0.24);
const CONE_ALERT = hex('#ff3b5c', 0.30);
const HP_BG = hex('#081018', 0.9);
const HP_FILL = hex('#ff5268');
const HP_EM = [0.85, 0.18, 0.28];

export class ReconDrone {
  constructor(particles, audio) {
    this.particles = particles;
    this.audio = audio;
    this.reset(386, 152);
  }

  reset(x = 456, y = 152) {
    this.x = x;
    this.y = y;
    this.baseY = 151;
    this.vx = -24;
    this.vy = 0;
    this.w = 18;
    this.h = 13;
    this.facing = -1;
    this.minX = 258;
    this.maxX = 432;

    this.maxHp = 4;
    this.hp = this.maxHp;
    this.alive = true;
    this.respawnTimer = 0;
    this.hitFlash = 0;
    this.stunTimer = 0;
    this.alert = false;
    this.lastHitAttackId = -1;
    this.hoverTime = 0;
    this.hpShowTimer = 0;
    this.kills = 0;
  }

  update(dt, player) {
    this.hoverTime += dt;

    if (!this.alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.reset(454, 152);
        this.particles.spawnSparks(this.x, this.y, -1, 6, 'cyan');
      }
      return { hitstop: 0, shake: 0 };
    }

    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.stunTimer > 0) this.stunTimer -= dt;
    if (this.hpShowTimer > 0) this.hpShowTimer -= dt;

    // Subtle scanner alert when player approaches closely on lower level
    const dx = player.x - this.x;
    const dy = (player.y - 26) - this.y;
    const dist = Math.hypot(dx, dy);
    this.alert = dist < 86 && Math.abs(dy) < 42;

    if (this.stunTimer > 0) {
      this.vx *= Math.pow(0.08, dt * 3.0);
      this.vy *= Math.pow(0.08, dt * 3.0);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    } else {
      // Smooth calm corridor-to-bridge patrol
      const targetSpeed = this.alert ? Math.sign(dx) * (dist < 42 ? -18 : 16) : this.facing * 24;
      this.vx += (targetSpeed - this.vx) * Math.min(1, dt * 3.5);
      this.x += this.vx * dt;

      if (this.x < this.minX) {
        this.x = this.minX;
        this.facing = 1;
      } else if (this.x > this.maxX) {
        this.x = this.maxX;
        this.facing = -1;
      } else if (this.alert && Math.abs(dx) > 6) {
        this.facing = dx >= 0 ? 1 : -1;
      }

      const desiredY = this.baseY + Math.sin(this.hoverTime * 2.8) * 3.5;
      this.y += (desiredY - this.y) * Math.min(1, dt * 5.0);
    }

    // Clamp cleanly inside room walls
    this.x = Math.max(48, Math.min(458, this.x));
    this.y = Math.max(92, Math.min(176, this.y));

    // Tiny thruster exhaust spark occasionally
    if (Math.random() < 0.14) {
      this.particles.spawnSparks(this.x + (Math.random() - 0.5) * 6, this.y + 6, 0, 1, 'cyan');
    }

    // Check hit from player's physical katana hitbox
    const atk = player.getAttackHitbox();
    if (atk && atk.id !== this.lastHitAttackId) {
      const hit =
        atk.x < this.x + this.w * 0.6 &&
        atk.x + atk.w > this.x - this.w * 0.6 &&
        atk.y < this.y + this.h * 0.65 &&
        atk.y + atk.h > this.y - this.h * 0.65;
      if (hit) {
        this.lastHitAttackId = atk.id;
        return this.takeHit(atk, player);
      }
    }

    return { hitstop: 0, shake: 0 };
  }

  takeHit(atk, player) {
    const heavy = atk.damage >= 2;
    this.hp -= atk.damage;
    this.hitFlash = 0.10;
    this.stunTimer = heavy ? 0.28 : 0.18;
    this.hpShowTimer = 2.6;
    const kbDir = player.facing;
    this.vx = kbDir * (heavy ? 185 : 115);
    this.vy = atk.isUppercut ? -95 : -35;

    const pal = atk.isMagenta ? 'magenta' : 'cyan';
    this.particles.spawnGlint(this.x - kbDir * 4, this.y, pal);
    this.particles.spawnSparks(this.x, this.y, kbDir, heavy ? 18 : 11, pal);
    this.particles.spawnSparks(this.x, this.y, -kbDir * 0.4, 6, 'amber');

    if (this.hp <= 0) {
      this.alive = false;
      this.kills++;
      this.respawnTimer = 4.5;
      this.audio.playExplode();
      this.particles.spawnShockwave(this.x, this.y + 4);
      this.particles.spawnDebris(this.x, this.y, 12);
      this.particles.spawnSparks(this.x, this.y, 0, 22, 'amber');
      return { hitstop: 0.085, shake: 0.20, killed: true };
    }

    this.audio.playHit(heavy);
    return { hitstop: heavy ? 0.065 : 0.04, shake: heavy ? 0.14 : 0.08, killed: false };
  }

  getLight() {
    if (!this.alive) return null;
    return {
      x: this.x + this.facing * 8,
      y: this.y + 2,
      radius: this.alert ? 64 : 46,
      stretchY: 0.9,
      color: this.alert ? [1.0, 0.26, 0.42] : [1.0, 0.62, 0.22],
      intensity: this.hitFlash > 0 ? 1.4 : this.alert ? 0.65 : 0.38,
    };
  }

  drawBack(engine) {
    if (!this.alive) return;
    // Soft grounded shadow on floor directly beneath drone
    const height = Math.max(0, 191 - this.y);
    const sw = Math.max(6, Math.round(16 - height * 0.12));
    const sa = Math.max(0.14, 0.44 - height * 0.004);
    engine.pushQuad(this.x - sw * 0.5, 189, sw, 4, [0.02, 0.04, 0.06, sa], [0, 0, 0], 0, 2, 0);

    // Sweeping Bayer-dithered scanner beam cone
    const sweep = Math.sin(this.hoverTime * (this.alert ? 5.2 : 1.7)) * 6;
    const ex = this.x + this.facing * 7;
    const ey = this.y + 1;
    const tipX = ex + this.facing * 32;
    const col = this.alert ? CONE_ALERT : CONE_AMBER;
    engine.pushPolyQuad(
      ex, ey - 1,
      tipX, ey + 10 + sweep,
      tipX, ey + 24 + sweep,
      ex, ey + 2,
      col, [0, 0, 0], 0, 1, 0
    );
  }

  drawOpaque(engine) {
    if (!this.alive) return;
    const cx = Math.round(this.x);
    const cy = Math.round(this.y);
    const dir = this.facing;
    const flash = this.hitFlash > 0;

    const tag = 1.0; // tag silhouette for 1px directional rim-lighting
    const cDark = flash ? [1, 1, 1, 1] : CHASSIS_DARK;
    const cMid = flash ? [1, 1, 1, 1] : CHASSIS_MID;
    const cHi = flash ? [1, 1, 1, 1] : CHASSIS_HI;
    const emFlash = flash ? [0.7, 0.9, 1.0] : [0, 0, 0];

    // Antenna mast + blinking top beacon
    engine.pushQuad(cx - dir * 3, cy - 10, 1, 4, OUTLINE, [0, 0, 0], tag);
    const blink = Math.sin(this.hoverTime * 6.0) > 0.35;
    if (blink || this.alert) {
      engine.pushQuad(cx - dir * 3, cy - 11, 2, 1, this.alert ? EYE_ALERT : EYE_AMBER, this.alert ? EYE_ALERT_EM : EYE_AMBER_EM, 0);
    }

    // Crisp 1px dark silhouette outline
    engine.pushQuad(cx - 8, cy - 5, 16, 9, OUTLINE, [0, 0, 0], tag);
    engine.pushQuad(cx - 6, cy - 6, 12, 11, OUTLINE, [0, 0, 0], tag);

    // Armored chassis body & highlight bevel
    engine.pushQuad(cx - 7, cy - 4, 14, 7, cDark, emFlash, tag);
    engine.pushQuad(cx - 5, cy - 5, 10, 6, cMid, emFlash, tag);
    engine.pushQuad(cx - 4, cy - 5, 8, 1, cHi, emFlash, tag);

    // Side stabilizer fins
    engine.pushQuad(cx - dir * 9, cy - 3, 2, 4, cDark, emFlash, tag);

    // Glowing scanner visor eye
    const eyeX = cx + (dir > 0 ? 3 : -6);
    const eyeCol = flash ? [1, 1, 1, 1] : this.alert ? EYE_ALERT : EYE_AMBER;
    const eyeEm = this.alert ? EYE_ALERT_EM : EYE_AMBER_EM;
    engine.pushQuad(eyeX - 1, cy - 2, 5, 4, OUTLINE, [0, 0, 0], tag);
    engine.pushQuad(eyeX, cy - 1, 3, 2, eyeCol, eyeEm, 0);

    // Dual micro-thruster flames pulsing underneath
    const flameH = 2 + (Math.floor(this.hoverTime * 24) % 2);
    engine.pushQuad(cx - 4, cy + 4, 2, flameH, THRUST_CYAN, THRUST_EM, 0);
    engine.pushQuad(cx + 2, cy + 4, 2, flameH, THRUST_CYAN, THRUST_EM, 0);

    // Diegetic pixel HP pips (only visible right after taking damage)
    if (this.hpShowTimer > 0 && this.hp < this.maxHp) {
      const bw = this.maxHp * 4 + 2;
      const bx = cx - Math.round(bw * 0.5);
      const by = cy - 15;
      engine.pushQuad(bx, by, bw, 3, HP_BG, [0, 0, 0], 0);
      for (let i = 0; i < this.maxHp; i++) {
        if (i < this.hp) {
          engine.pushQuad(bx + 1 + i * 4, by + 1, 3, 1, HP_FILL, HP_EM, 0);
        }
      }
    }
  }
}
