import { hex } from '../engine/webgl.js';

const CLOAK_OUTLINE = hex('#080d12');
const CLOAK_DARK = hex('#141c24');
const CLOAK_MID = hex('#1f2c38');
const CLOAK_RIM = hex('#324d61');
const HOOD_HI = hex('#3d5e75');
const VISOR_CORE = hex('#b8ffff');
const VISOR_EMISSIVE = [0.25, 0.96, 1.0];
const COLLAR_GREEN = hex('#40f59b');
const COLLAR_EMISSIVE = [0.12, 0.65, 0.38];
const SATCHEL_COL = hex('#5c4033');
const SKIN_HAND = hex('#c9997c');
const SLASH_CORE = hex('#d4ffff');
const SLASH_EMISSIVE = [0.35, 1.0, 1.0];

export class CyberPlayer {
  constructor(x, y, audio, particles) {
    this.x = x;
    this.y = y; // bottom center (feet)
    this.vx = 0;
    this.vy = 0;
    this.w = 10;
    this.h = 28;
    this.facing = 1; // 1 right, -1 left

    this.onGround = false;
    this.onMetal = false;
    this.onLadder = false;
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;

    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.afterimageTimer = 0;

    this.slashTimer = 0;
    this.slashCooldown = 0;

    this.animTime = 0;
    this.stepAccum = 0;
    this.state = 'idle';
    this.shakeTimer = 0;

    this.audio = audio;
    this.particles = particles;

    // 4-node trailing cloak physics
    this.cloakNodes = [];
    for (let i = 0; i < 4; i++) {
      this.cloakNodes.push({ x: x - i * 2, y: y - 20 + i * 3 });
    }
  }

  rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  update(dt, input, level) {
    this.animTime += dt;
    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (this.slashCooldown > 0) this.slashCooldown -= dt;
    if (this.slashTimer > 0) this.slashTimer -= dt;
    if (this.shakeTimer > 0) this.shakeTimer -= dt;

    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0 && this.dashTimer <= 0) {
      this.facing = moveDir;
    }

    // Jump buffering & coyote time
    if (input.jumpPressed) {
      this.jumpBuffer = 0.10;
    } else if (this.jumpBuffer > 0) {
      this.jumpBuffer -= dt;
    }
    if (this.onGround) {
      this.coyoteTimer = 0.10;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
    }

    // Ladder detection
    const lad = level.ladder;
    const touchingLadder = this.rectOverlap(
      this.x - 4, this.y - this.h, 8, this.h,
      lad.x, lad.y, lad.w, lad.h
    );

    if (touchingLadder && (input.up || input.down)) {
      if (!this.onLadder) {
        this.onLadder = true;
        this.vx = 0;
        this.vy = 0;
      }
    }
    if (!touchingLadder) {
      this.onLadder = false;
    }

    // Dash trigger
    if (input.dashPressed && this.dashCooldown <= 0 && this.dashTimer <= 0) {
      this.onLadder = false;
      this.dashTimer = 0.14;
      this.dashCooldown = 0.45;
      this.afterimageTimer = 0;
      this.vy = 0;
      this.vx = this.facing * 275;
      this.audio.playDash();
      this.particles.spawnSparks(this.x, this.y - 14, -this.facing, 7);
    }

    // Slash trigger
    if (input.slashPressed && this.slashCooldown <= 0) {
      this.slashTimer = 0.14;
      this.slashCooldown = 0.24;
      this.shakeTimer = 0.08;
      this.audio.playSlash();
      this.particles.spawnSparks(this.x + this.facing * 16, this.y - 16, this.facing, 10);
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.particles.spawnAfterimage(this.x - 6, this.y - 30, this.facing, 12, 28);
        this.afterimageTimer = 0.035;
      }
    } else if (this.onLadder) {
      // Climbing physics
      const climbDir = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      this.vy = climbDir * 82;
      this.vx = moveDir * 48;
      // Snap gently toward ladder center when climbing
      if (moveDir === 0) {
        const ladCenter = lad.x + lad.w * 0.5;
        this.x += (ladCenter - this.x) * Math.min(1, dt * 12);
      }
      if (this.jumpBuffer > 0) {
        this.onLadder = false;
        this.vy = -215;
        this.jumpBuffer = 0;
        this.audio.playJump();
      }
    } else {
      // Horizontal movement with crisp acceleration & deceleration
      const maxSpeed = 112;
      const accel = this.onGround ? 920 : 640;
      const decel = this.onGround ? 1100 : 420;
      if (moveDir !== 0) {
        this.vx += moveDir * accel * dt;
        if (Math.abs(this.vx) > maxSpeed) {
          this.vx = Math.sign(this.vx) * maxSpeed;
        }
      } else {
        const drop = decel * dt;
        if (Math.abs(this.vx) <= drop) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * drop;
      }

      // Gravity
      this.vy += 680 * dt;
      if (this.vy > 310) this.vy = 310;

      // Coyote & Jump Buffer execution
      if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
        this.vy = -238;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        this.audio.playJump();
        this.particles.spawnSplash(this.x, this.y, 4);
      }

      // Variable jump height cut
      if (!input.jumpHeld && this.vy < -65) {
        this.vy *= 0.58;
      }
    }

    // Move & collide X
    this.x += this.vx * dt;
    for (const s of level.solids) {
      if (s.oneWay) continue;
      if (this.rectOverlap(this.x - this.w * 0.5, this.y - this.h, this.w, this.h, s.x, s.y, s.w, s.h)) {
        if (this.vx > 0) this.x = s.x - this.w * 0.5;
        else if (this.vx < 0) this.x = s.x + s.w + this.w * 0.5;
        this.vx = 0;
      }
    }

    // Move & collide Y
    const prevY = this.y;
    const wasOnGround = this.onGround;
    this.y += this.vy * dt;
    this.onGround = false;
    this.onMetal = false;

    for (const s of level.solids) {
      if (s.oneWay) {
        // Ignore one-way platform if climbing down or jumping up
        if (this.onLadder || this.vy < 0 || input.down) continue;
        if (prevY <= s.y + 2 && this.y >= s.y && this.x + this.w * 0.5 > s.x && this.x - this.w * 0.5 < s.x + s.w) {
          this.y = s.y;
          this.vy = 0;
          this.onGround = true;
          this.onMetal = s.material === 'metal';
        }
        continue;
      }

      if (this.rectOverlap(this.x - this.w * 0.5, this.y - this.h, this.w, this.h, s.x, s.y, s.w, s.h)) {
        if (this.vy > 0) {
          this.y = s.y;
          this.vy = 0;
          this.onGround = true;
          this.onMetal = s.material === 'metal';
        } else if (this.vy < 0) {
          this.y = s.y + s.h + this.h;
          this.vy = 0;
        }
      }
    }

    if (!wasOnGround && this.onGround) {
      this.audio.playStep(this.onMetal);
      this.particles.spawnSplash(this.x, this.y, 4);
    }

    // Footstep sound cadence
    if (this.onGround && Math.abs(this.vx) > 25) {
      this.stepAccum += Math.abs(this.vx) * dt;
      if (this.stepAccum >= 26) {
        this.stepAccum = 0;
        this.audio.playStep(this.onMetal);
      }
    } else {
      this.stepAccum = 18;
    }

    // Determine state
    if (this.slashTimer > 0) this.state = 'slash';
    else if (this.dashTimer > 0) this.state = 'dash';
    else if (this.onLadder) this.state = 'climb';
    else if (!this.onGround) this.state = this.vy < 0 ? 'jump' : 'fall';
    else if (Math.abs(this.vx) > 15) this.state = 'run';
    else this.state = 'idle';

    // Update 4-node Verlet-like cloak physics
    const anchorX = this.x - this.facing * 2;
    const anchorY = this.y - 20;
    this.cloakNodes[0].x = anchorX;
    this.cloakNodes[0].y = anchorY;
    for (let i = 1; i < this.cloakNodes.length; i++) {
      const prev = this.cloakNodes[i - 1];
      const cur = this.cloakNodes[i];
      const windX = -this.facing * (this.state === 'run' ? 2.4 : this.state === 'dash' ? 5.0 : 0.7);
      const wave = Math.sin(this.animTime * 6.5 - i * 1.1) * 0.4;
      cur.x += (prev.x + windX - cur.x) * Math.min(1, dt * 16);
      cur.y += (prev.y + 3.2 + wave - cur.y) * Math.min(1, dt * 16);
    }
  }

  drawOpaque(batch, camX) {
    const px = Math.round(this.x - camX);
    const py = Math.round(this.y);
    const dir = this.facing;

    // 8-phase procedural run kinematics
    const runPhase = (this.animTime * 12) % (Math.PI * 2);
    const bob =
      this.state === 'run'
        ? Math.round(Math.abs(Math.sin(runPhase)) * -2)
        : this.state === 'idle'
        ? (Math.sin(this.animTime * 2.5) > 0.3 ? -1 : 0)
        : 0;

    // 1. Trailing simulated cloak behind torso
    for (let i = 1; i < this.cloakNodes.length; i++) {
      const n = this.cloakNodes[i];
      const w = 6 + i;
      batch.pushQuad(Math.round(n.x - camX - w * 0.5), Math.round(n.y), w, 5, i % 2 ? CLOAK_DARK : CLOAK_MID);
      batch.pushQuad(Math.round(n.x - camX - dir * (w * 0.5)), Math.round(n.y), 1, 4, CLOAK_RIM);
    }

    // 2. Legs & boots (procedural kinematics per state)
    if (this.state === 'run') {
      const stride = Math.round(Math.sin(runPhase) * 4);
      // Back leg
      batch.pushQuad(px - stride - 1, py - 9 + bob, 3, 7, CLOAK_DARK);
      batch.pushQuad(px - stride - 1, py - 2, 4, 2, CLOAK_RIM);
      // Front leg
      batch.pushQuad(px + stride - 1, py - 9 + bob, 3, 7, CLOAK_MID);
      batch.pushQuad(px + stride - 1, py - 2, 4, 2, HOOD_HI);
    } else if (this.state === 'jump' || this.state === 'fall') {
      batch.pushQuad(px - 3, py - 10, 3, 7, CLOAK_DARK);
      batch.pushQuad(px + 1, py - 8, 3, 6, CLOAK_MID);
    } else if (this.state === 'climb') {
      const climbStep = Math.round(Math.sin(this.animTime * 10) * 2);
      batch.pushQuad(px - 4, py - 10 + climbStep, 3, 8, CLOAK_DARK);
      batch.pushQuad(px + 1, py - 10 - climbStep, 3, 8, CLOAK_MID);
    } else {
      batch.pushQuad(px - 4, py - 9, 3, 9, CLOAK_DARK);
      batch.pushQuad(px + 1, py - 9, 3, 9, CLOAK_MID);
    }

    // 3. Torso coat & satchel (with crisp dark outline)
    const torsoY = py - 21 + bob;
    batch.pushQuad(px - 6, torsoY, 12, 12, CLOAK_OUTLINE);
    batch.pushQuad(px - 5, torsoY, 10, 12, CLOAK_MID);
    batch.pushQuad(px + (dir > 0 ? 4 : -5), torsoY + 1, 1, 10, CLOAK_RIM);
    // Satchel bag on back
    batch.pushQuad(px - dir * 5 - 1, torsoY + 4, 3, 6, SATCHEL_COL);

    // 4. Arm & hand
    const armSwing = this.state === 'run' ? Math.round(-Math.sin(runPhase) * 3) : 0;
    batch.pushQuad(px + dir * 2 + armSwing, torsoY + 3, 3, 6, CLOAK_DARK);
    batch.pushQuad(px + dir * 2 + armSwing, torsoY + 8, 2, 2, SKIN_HAND);

    // 5. Glowing green cyber collar rim
    batch.pushQuad(px - 4, torsoY - 1, 8, 2, COLLAR_GREEN, COLLAR_EMISSIVE);

    // 6. Sculpted hooded head & glowing cyan visor
    const headY = torsoY - 10;
    batch.pushQuad(px - 5, headY + 1, 10, 9, CLOAK_OUTLINE);
    batch.pushQuad(px - 4, headY + 1, 8, 8, CLOAK_MID);
    batch.pushQuad(px - 3, headY, 6, 2, HOOD_HI); // tapered top hood peak
    batch.pushQuad(px - dir * 5 - (dir > 0 ? 1 : 0), headY + 2, 3, 5, CLOAK_DARK); // trailing hood point
    // Dark inner face mask
    batch.pushQuad(px + (dir > 0 ? -1 : -4), headY + 3, 5, 5, CLOAK_OUTLINE);
    // Glowing cyan visor eyes
    const visorX = px + (dir > 0 ? 0 : -4);
    batch.pushQuad(visorX, headY + 4, 4, 2, VISOR_CORE, VISOR_EMISSIVE);

    // 7. Procedural crescent energy slash arc
    if (this.slashTimer > 0) {
      const progress = 1 - this.slashTimer / 0.14;
      const sx = px + dir * (10 + Math.round(progress * 6));
      const sy = py - 24;
      for (let i = 0; i < 16; i++) {
        const angle = -1.1 + (i / 15) * 2.2;
        const arcX = sx + dir * Math.round(Math.cos(angle) * 10);
        const arcY = sy + 8 + Math.round(Math.sin(angle) * 11);
        batch.pushQuad(arcX, arcY, 3, 2, SLASH_CORE, SLASH_EMISSIVE);
      }
    }
  }
}
