import { hex } from '../engine/webgl.js';
import { CHAR_W, CHAR_H } from './compiled_assets.js';

const ARM_DARK = hex('#141e27');
const ARM_MID = hex('#223342');
const ARM_CUFF = hex('#28f0ff');
const ARM_CUFF_EM = [0.22, 0.92, 1.0];
const HAND_COL = hex('#b88970');

const HILT_DARK = hex('#10171f');
const GUARD_COL = hex('#4f6d82');
const BLADE_CORE = hex('#ecffff');
const BLADE_CYAN = hex('#28f0ff');
const BLADE_CYAN_EM = [0.35, 1.0, 1.0];
const SMEAR_CYAN = hex('#48f4ff', 1.0);
const SMEAR_CYAN_EM = [0.25, 0.88, 1.0];

const BLADE_MAG_CORE = hex('#ffe6f5');
const BLADE_MAG = hex('#ff3d96');
const BLADE_MAG_EM = [1.0, 0.30, 0.68];
const SMEAR_MAG = hex('#ff59aa', 1.0);
const SMEAR_MAG_EM = [0.95, 0.25, 0.62];

// Overlapping anatomical slices (3-6px overlap at every joint so parts NEVER separate)
const PARTS = {
  headHood:   { sx: 0,  sy: 0,  sw: 32, sh: 19, lx: -16, ly: -16 }, // pivot = neck
  upperTorso: { sx: 0,  sy: 15, sw: 32, sh: 23, lx: -16, ly: -22 }, // pivot = hip
  coatTail:   { sx: 0,  sy: 32, sw: 32, sh: 12, lx: -16, ly: -5  }, // pivot = hip
  leftLeg:    { sx: 6,  sy: 39, sw: 11, sh: 15, lx: -10, ly: 2   }, // pivot = hip
  rightLeg:   { sx: 17, sy: 39, sw: 12, sh: 15, lx: 1,   ly: 2   }, // pivot = hip
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function drawCapsule(engine, x0, y0, x1, y1, hw, color, emissive = [0, 0, 0]) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) return;
  const nx = (-dy / len) * hw;
  const ny = (dx / len) * hw;
  engine.pushPolyQuad(
    x0 + nx, y0 + ny,
    x1 + nx, y1 + ny,
    x1 - nx, y1 - ny,
    x0 - nx, y0 - ny,
    color, emissive
  );
}

export class CyberPlayer {
  constructor(x, y, audio, particles) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.w = 14;
    this.h = 50;
    this.facing = 1;

    this.onGround = true;
    this.onMetal = false;
    this.onLadder = false;
    this.wallSlideDir = 0;
    this.wallJumpLock = 0;

    this.coyoteTimer = 0;
    this.jumpBuffer = 0;
    this.doubleJumpAvailable = true;
    this.doubleJumpAnimTimer = 0;

    this.crouching = false;
    this.slideTimer = 0;
    this.skidTimer = 0;
    this.landTimer = 0;
    this.hardLand = false;

    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.afterimageTimer = 0;

    this.slashTimer = 0;
    this.slashDuration = 0.24;
    this.slashCooldown = 0;
    this.comboStep = 0;
    this.comboWindow = 0;
    this.airSlash = false;
    this.plungeActive = false;
    this.plungeLandTimer = 0;

    this.hackTimer = 0;
    this.hackTargetX = x;

    this.animTime = 0;
    this.stepAccum = 0;
    this.state = 'idle';
    this.shakeTimer = 0;

    this.audio = audio;
    this.particles = particles;
    this.afterimages = [];
    this.rig = null;
    this.prevBladeAngle = null;
  }

  rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  startHack(targetX) {
    this.facing = targetX >= this.x ? 1 : -1;
    this.hackTargetX = targetX;
    this.hackTimer = 0.65;
    this.vx = 0;
  }

  update(dt, input, level) {
    this.animTime += dt;
    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (this.slashCooldown > 0) this.slashCooldown -= dt;
    if (this.slashTimer > 0) this.slashTimer -= dt;
    if (this.comboWindow > 0) this.comboWindow -= dt;
    else if (this.slashTimer <= 0) this.comboStep = 0;
    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.skidTimer > 0) this.skidTimer -= dt;
    if (this.landTimer > 0) this.landTimer -= dt;
    if (this.plungeLandTimer > 0) this.plungeLandTimer -= dt;
    if (this.doubleJumpAnimTimer > 0) this.doubleJumpAnimTimer -= dt;
    if (this.wallJumpLock > 0) this.wallJumpLock -= dt;
    if (this.hackTimer > 0) {
      this.hackTimer -= dt;
      if (Math.random() < 0.45) {
        this.particles.spawnHackBits(this.x + this.facing * 12, this.y - 38, this.hackTargetX, this.y - 30);
      }
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    const moveDir = this.wallJumpLock > 0 ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);

    if (this.onGround && this.dashTimer <= 0 && this.slideTimer <= 0 && this.slashTimer <= 0 && moveDir !== 0 && moveDir !== this.facing && Math.abs(this.vx) > 75) {
      this.skidTimer = 0.12;
      this.particles.spawnSplash(this.x, this.y, 4);
    }

    if (moveDir !== 0 && this.dashTimer <= 0 && this.slideTimer <= 0 && this.slashTimer <= 0) {
      this.facing = moveDir;
    }

    if (input.jumpPressed) this.jumpBuffer = 0.10;
    else if (this.jumpBuffer > 0) this.jumpBuffer -= dt;

    if (this.onGround) {
      this.coyoteTimer = 0.10;
      this.doubleJumpAvailable = true;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
    }

    const lad = level.ladder;
    const touchingLadder = this.rectOverlap(
      this.x - 5, this.y - this.h, 10, this.h,
      lad.x, lad.y, lad.w, lad.h
    );

    if (touchingLadder && (input.up || (!this.onGround && input.down))) {
      if (!this.onLadder) {
        this.onLadder = true;
        this.plungeActive = false;
        this.doubleJumpAvailable = true;
        this.vx = 0;
        this.vy = 0;
      }
    }
    if (!touchingLadder) {
      this.onLadder = false;
    }

    this.crouching = this.onGround && !this.onLadder && input.down && this.slideTimer <= 0 && this.dashTimer <= 0 && this.slashTimer <= 0;

    // Cyber-slide vs Standing Dash
    if ((input.dashPressed || (this.crouching && input.jumpPressed)) && this.dashCooldown <= 0 && this.slideTimer <= 0 && this.dashTimer <= 0) {
      this.slashTimer = 0;
      if (this.crouching) {
        this.slideTimer = 0.26;
        this.dashCooldown = 0.38;
        this.jumpBuffer = 0;
        this.afterimageTimer = 0;
        this.vx = this.facing * 270;
        this.vy = 0;
        this.audio.playDash(true);
        this.particles.spawnSplash(this.x, this.y, 6);
        this.particles.spawnSparks(this.x, this.y - 6, -this.facing, 7, 'cyan');
      } else {
        this.onLadder = false;
        this.plungeActive = false;
        this.dashTimer = 0.14;
        this.dashCooldown = 0.42;
        this.afterimageTimer = 0;
        this.vy = 0;
        this.vx = this.facing * 310;
        this.audio.playDash(false);
        this.particles.spawnSparks(this.x, this.y - 24, -this.facing, 8, 'cyan');
      }
    }

    // Physical Cyber-Katana Attacks: Plunge (S+J mid-air) / Air Slash / 3-Hit Combo
    if (input.slashPressed && this.slashCooldown <= 0 && !this.onLadder) {
      this.prevBladeAngle = null;
      if (!this.onGround && input.down && !this.plungeActive) {
        this.plungeActive = true;
        this.airSlash = false;
        this.dashTimer = 0;
        this.vy = 360;
        this.vx *= 0.25;
        this.slashDuration = 0.30;
        this.slashTimer = 0.30;
        this.slashCooldown = 0.28;
        this.audio.playSlash(2);
      } else if (!this.onGround) {
        this.airSlash = true;
        this.comboStep = 1;
        this.slashDuration = 0.22;
        this.slashTimer = 0.22;
        this.slashCooldown = 0.24;
        this.vy = Math.min(this.vy, 25);
        this.audio.playSlash(1);
        this.particles.spawnSparks(this.x + this.facing * 24, this.y - 28, this.facing, 9, 'cyan');
      } else {
        this.airSlash = false;
        this.comboStep = (this.comboStep % 3) + 1;
        this.slashDuration = this.comboStep === 3 ? 0.34 : this.comboStep === 2 ? 0.25 : 0.24;
        this.slashTimer = this.slashDuration;
        this.comboWindow = this.slashDuration + 0.30;
        this.slashCooldown = this.comboStep === 3 ? 0.36 : 0.20;
        this.shakeTimer = this.comboStep === 3 ? 0.12 : 0.06;
        this.vx = this.facing * (this.comboStep === 3 ? 125 : 70);
        this.audio.playSlash(this.comboStep);
        const pal = this.comboStep === 2 ? 'magenta' : 'cyan';
        this.particles.spawnSparks(this.x + this.facing * 26, this.y - 26, this.facing, this.comboStep === 3 ? 16 : 10, pal);
      }
    }

    this.h = this.crouching || this.slideTimer > 0 || this.plungeLandTimer > 0 ? 30 : 50;

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimages.push({ x: this.x, y: this.y, facing: this.facing, angle: 0.28, crouch: false, life: 0.20, maxLife: 0.20 });
        this.afterimageTimer = 0.032;
      }
    } else if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.vx *= Math.pow(0.25, dt * 2.4);
      this.vy += 780 * dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimages.push({ x: this.x, y: this.y, facing: this.facing, angle: -0.78, crouch: true, life: 0.18, maxLife: 0.18 });
        this.particles.spawnSplash(this.x, this.y, 2);
        this.afterimageTimer = 0.045;
      }
    } else if (this.onLadder) {
      const climbDir = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      this.vy = climbDir * 100;
      this.vx = moveDir * 55;
      if (moveDir === 0) {
        const ladCenter = lad.x + lad.w * 0.5;
        this.x += (ladCenter - this.x) * Math.min(1, dt * 12);
      }
      if (this.jumpBuffer > 0) {
        this.onLadder = false;
        this.vy = -265;
        this.jumpBuffer = 0;
        this.doubleJumpAvailable = true;
        this.audio.playJump(false);
      }
    } else {
      const maxSpeed = this.crouching || this.plungeLandTimer > 0 ? 0 : 128;
      const accel = this.onGround ? 1050 : 720;
      const decel = this.onGround ? 1280 : 460;
      if (moveDir !== 0 && !this.crouching && this.slashTimer <= 0 && this.plungeLandTimer <= 0) {
        this.vx += moveDir * accel * dt;
        if (Math.abs(this.vx) > maxSpeed) this.vx = Math.sign(this.vx) * maxSpeed;
      } else {
        const drop = decel * dt;
        if (Math.abs(this.vx) <= drop) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * drop;
      }

      if (!this.plungeActive) {
        this.vy += 780 * dt;
        if (this.wallSlideDir !== 0 && this.vy > 48) {
          this.vy = 48;
          if (Math.random() < 0.28) {
            this.particles.spawnSparks(this.x + this.wallSlideDir * 7, this.y - 26, -this.wallSlideDir, 1, 'amber');
          }
        } else if (this.vy > 360) {
          this.vy = 360;
        }
      }

      if (this.jumpBuffer > 0) {
        if (this.coyoteTimer > 0) {
          this.vy = -295;
          this.onGround = false;
          this.coyoteTimer = 0;
          this.jumpBuffer = 0;
          this.audio.playJump(false);
          this.particles.spawnSplash(this.x, this.y, 5);
        } else if (this.wallSlideDir !== 0) {
          this.vx = -this.wallSlideDir * 190;
          this.vy = -275;
          this.facing = -this.wallSlideDir;
          this.wallJumpLock = 0.12;
          this.wallSlideDir = 0;
          this.jumpBuffer = 0;
          this.doubleJumpAvailable = true;
          this.audio.playWallKick();
          this.particles.spawnSparks(this.x, this.y - 24, this.facing, 7, 'cyan');
        } else if (this.doubleJumpAvailable) {
          this.doubleJumpAvailable = false;
          this.doubleJumpAnimTimer = 0.28;
          this.plungeActive = false;
          this.vy = -265;
          this.jumpBuffer = 0;
          this.audio.playJump(true);
          this.particles.spawnThrusterRing(this.x, this.y - 3);
        }
      }

      if (!input.jumpHeld && this.vy < -80 && this.doubleJumpAnimTimer <= 0) {
        this.vy *= 0.58;
      }
    }

    // Move & collide X
    this.x += this.vx * dt;
    this.wallSlideDir = 0;
    for (const s of level.solids) {
      if (s.oneWay) continue;
      if (this.rectOverlap(this.x - this.w * 0.5, this.y - this.h, this.w, this.h, s.x, s.y, s.w, s.h)) {
        if (this.vx > 0) {
          this.x = s.x - this.w * 0.5;
          if (!this.onGround && input.right && this.vy > 0) this.wallSlideDir = 1;
        } else if (this.vx < 0) {
          this.x = s.x + s.w + this.w * 0.5;
          if (!this.onGround && input.left && this.vy > 0) this.wallSlideDir = -1;
        }
        this.vx = 0;
      } else if (!this.onGround && this.vy > 0) {
        if (input.right && Math.abs((this.x + this.w * 0.5) - s.x) <= 1.5 && this.y > s.y + 4 && this.y - this.h < s.y + s.h) {
          this.wallSlideDir = 1;
        } else if (input.left && Math.abs((this.x - this.w * 0.5) - (s.x + s.w)) <= 1.5 && this.y > s.y + 4 && this.y - this.h < s.y + s.h) {
          this.wallSlideDir = -1;
        }
      }
    }

    // Move & collide Y
    const prevY = this.y;
    const preLandingVy = this.vy;
    const wasOnGround = this.onGround;
    this.y += this.vy * dt;
    this.onGround = false;
    this.onMetal = false;

    for (const s of level.solids) {
      if (s.oneWay) {
        if (this.onLadder || this.vy < 0 || (input.down && this.onGround)) continue;
        if (prevY <= s.y + 4 && this.y >= s.y && this.x + this.w * 0.5 > s.x && this.x - this.w * 0.5 < s.x + s.w) {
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
      if (this.plungeActive) {
        this.plungeActive = false;
        this.slashTimer = 0;
        this.plungeLandTimer = 0.22;
        this.landTimer = 0.22;
        this.hardLand = true;
        this.shakeTimer = 0.14;
        this.audio.playPlungeSlam();
        this.particles.spawnShockwave(this.x, this.y);
      } else {
        this.hardLand = preLandingVy > 260;
        this.landTimer = this.hardLand ? 0.12 : 0.08;
        this.audio.playLand(this.hardLand);
        this.particles.spawnSplash(this.x, this.y, this.hardLand ? 7 : 3);
      }
    }

    if (this.onGround && Math.abs(this.vx) > 25 && this.slideTimer <= 0) {
      this.stepAccum += Math.abs(this.vx) * dt;
      if (this.stepAccum >= 30) {
        this.stepAccum = 0;
        this.audio.playStep(this.onMetal);
      }
    } else {
      this.stepAccum = 20;
    }

    if (this.plungeActive) this.state = 'plunge';
    else if (this.plungeLandTimer > 0) this.state = 'plunge_land';
    else if (this.slashTimer > 0) this.state = this.airSlash ? 'air_slash' : `slash${this.comboStep || 1}`;
    else if (this.slideTimer > 0) this.state = 'slide';
    else if (this.dashTimer > 0) this.state = 'dash';
    else if (this.hackTimer > 0 && this.onGround && Math.abs(this.vx) < 10) this.state = 'hack';
    else if (this.onLadder) this.state = 'climb';
    else if (this.wallSlideDir !== 0) this.state = 'wall_slide';
    else if (!this.onGround) this.state = this.doubleJumpAnimTimer > 0 ? 'double_jump' : this.vy < 0 ? 'jump' : 'fall';
    else if (this.crouching) this.state = 'crouch';
    else if (this.landTimer > 0) this.state = 'land';
    else if (this.skidTimer > 0) this.state = 'skid';
    else if (Math.abs(this.vx) > 15) this.state = 'run';
    else this.state = 'idle';

    this.rig = this.computeRig();
  }

  computeRig() {
    const dir = this.facing;
    let hipX = this.x;
    let hipY = this.y - 16; // y0 + 37 where y0 = y - 53

    let wholeBodyAngle = 0;
    let torsoAngle = 0;
    let headAngle = 0;
    let tailAngle = 0;
    let legLAngle = 0;
    let legRAngle = 0;
    let emBoost = 1.0;

    // Combat arm + physical katana state
    let hasWeapon = false;
    let armAngle = 0.35;
    let bladeAngle = 0.25;
    let bladeLength = 26;
    let isStrike = false;
    let smearStart = null;
    let isMagenta = false;

    const runPhase = (this.animTime * 13.0) % (Math.PI * 2);

    if (this.state === 'idle') {
      const breath = Math.sin(this.animTime * 2.4) > 0.65 ? 1 : 0;
      hipY += breath;
      tailAngle = Math.sin(this.animTime * 2.1) * 0.04;
    } else if (this.state === 'run') {
      const s = Math.sin(runPhase);
      const bob = Math.abs(s) * -2;
      hipY += bob;
      torsoAngle = 0.14;
      headAngle = 0.06;
      tailAngle = -0.18 + Math.sin(runPhase * 2) * 0.06;
      legLAngle = s * 0.44;
      legRAngle = -s * 0.44;
    } else if (this.state === 'skid') {
      hipY += 2;
      torsoAngle = -0.22;
      headAngle = -0.14;
      tailAngle = 0.12;
      legLAngle = -0.26;
      legRAngle = 0.34;
    } else if (this.state === 'crouch') {
      hipY += 10;
      torsoAngle = 0.26;
      headAngle = 0.05;
      tailAngle = 0.18;
      legLAngle = 0.35;
      legRAngle = -0.35;
    } else if (this.state === 'slide') {
      hipY += 7;
      wholeBodyAngle = -0.78;
      legLAngle = -0.28;
      legRAngle = 0.42;
      tailAngle = -0.15;
    } else if (this.state === 'jump') {
      hipY -= 1;
      torsoAngle = 0.08;
      legLAngle = 0.26;
      legRAngle = -0.32;
      tailAngle = -0.18;
    } else if (this.state === 'double_jump') {
      const p = 1 - this.doubleJumpAnimTimer / 0.28;
      wholeBodyAngle = p * Math.PI * 2;
      torsoAngle = 0.25;
      legLAngle = 0.42;
      legRAngle = -0.36;
      emBoost = 1.4;
    } else if (this.state === 'fall') {
      torsoAngle = -0.06;
      legLAngle = 0.18;
      legRAngle = -0.22;
      tailAngle = -0.28;
    } else if (this.state === 'land') {
      const sq = this.hardLand ? 6 : 3;
      hipY += sq;
      torsoAngle = this.hardLand ? 0.22 : 0.12;
      legLAngle = 0.28;
      legRAngle = -0.28;
    } else if (this.state === 'wall_slide') {
      torsoAngle = -0.10;
      legLAngle = 0.28;
      legRAngle = -0.16;
      tailAngle = -0.20;
    } else if (this.state === 'climb') {
      const cs = Math.abs(this.vy) > 5 ? Math.sin(this.animTime * 11) : 0;
      hipY += Math.abs(cs) * -1;
      legLAngle = cs * 0.26;
      legRAngle = -cs * 0.26;
    } else if (this.state === 'dash') {
      hipY += 3;
      torsoAngle = 0.32;
      headAngle = 0.14;
      tailAngle = -0.36;
      legLAngle = 0.38;
      legRAngle = -0.38;
      emBoost = 1.45;
    } else if (this.state === 'hack') {
      torsoAngle = 0.10;
      headAngle = 0.05;
      emBoost = 1.65;
    } else if (this.state === 'plunge') {
      hasWeapon = true;
      torsoAngle = 0.24;
      headAngle = 0.12;
      legLAngle = 0.20;
      legRAngle = -0.18;
      tailAngle = -0.35;
      armAngle = 1.38;
      bladeAngle = 1.57;
      bladeLength = 28;
      isStrike = true;
      emBoost = 1.45;
    } else if (this.state === 'plunge_land') {
      hasWeapon = true;
      hipY += 10;
      torsoAngle = 0.34;
      headAngle = 0.18;
      legLAngle = 0.40;
      legRAngle = -0.36;
      armAngle = 1.10;
      bladeAngle = 1.57;
      bladeLength = 26;
      emBoost = 1.3;
    } else if (this.state === 'slash1' || this.state === 'air_slash') {
      hasWeapon = true;
      const p = 1 - this.slashTimer / this.slashDuration;
      emBoost = 1.35;
      if (p < 0.25) {
        // Phase 1: Wind-up (coil back, draw katana behind shoulder)
        const t = p / 0.25;
        torsoAngle = lerp(0, -0.20, t);
        headAngle = lerp(0, -0.10, t);
        legLAngle = -0.18 * t;
        legRAngle = 0.22 * t;
        armAngle = lerp(-0.35, -2.35, t);
        bladeAngle = armAngle - 0.35;
      } else if (p < 0.62) {
        // Phase 2: Strike (forward lunge + physical katana sweep)
        const t = easeOutCubic((p - 0.25) / 0.37);
        torsoAngle = lerp(-0.20, 0.34, t);
        headAngle = lerp(-0.10, 0.16, t);
        legLAngle = lerp(-0.18, 0.36, t);
        legRAngle = lerp(0.22, -0.32, t);
        tailAngle = -0.26;
        armAngle = lerp(-2.35, 0.25, t);
        bladeAngle = armAngle + 0.18;
        isStrike = true;
        smearStart = this.prevBladeAngle ?? -2.45;
      } else {
        // Phase 3: Follow-through recovery
        const t = (p - 0.62) / 0.38;
        torsoAngle = lerp(0.34, 0.08, t);
        headAngle = lerp(0.16, 0.04, t);
        legLAngle = lerp(0.36, 0.10, t);
        legRAngle = lerp(-0.32, -0.10, t);
        armAngle = lerp(0.25, 0.55, t);
        bladeAngle = armAngle + 0.22;
      }
    } else if (this.state === 'slash2') {
      hasWeapon = true;
      isMagenta = true;
      const p = 1 - this.slashTimer / this.slashDuration;
      emBoost = 1.45;
      if (p < 0.22) {
        // Phase 1: Low crouch wind-up near knee
        const t = p / 0.22;
        hipY += 4 * t;
        torsoAngle = lerp(0.08, 0.28, t);
        legLAngle = 0.25 * t;
        legRAngle = -0.25 * t;
        armAngle = lerp(0.55, 1.45, t);
        bladeAngle = armAngle + 0.25;
      } else if (p < 0.62) {
        // Phase 2: Rising backhand magenta-cyan uppercut
        const t = easeOutCubic((p - 0.22) / 0.40);
        hipY += lerp(4, -2, t);
        torsoAngle = lerp(0.28, -0.22, t);
        headAngle = lerp(0.10, -0.12, t);
        legLAngle = lerp(0.25, -0.20, t);
        legRAngle = lerp(-0.25, 0.24, t);
        armAngle = lerp(1.45, -1.55, t);
        bladeAngle = armAngle - 0.15;
        isStrike = true;
        smearStart = this.prevBladeAngle ?? 1.55;
      } else {
        // Phase 3: High guard recovery
        const t = (p - 0.62) / 0.38;
        torsoAngle = lerp(-0.22, 0.0, t);
        armAngle = lerp(-1.55, -1.15, t);
        bladeAngle = armAngle - 0.15;
      }
    } else if (this.state === 'slash3') {
      hasWeapon = true;
      bladeLength = 32;
      const p = 1 - this.slashTimer / this.slashDuration;
      emBoost = 1.6;
      if (p < 0.26) {
        // Phase 1: Deep overhead back-coil charge
        const t = p / 0.26;
        hipY += 1 * t;
        torsoAngle = lerp(0, -0.30, t);
        headAngle = lerp(0, -0.16, t);
        legLAngle = -0.24 * t;
        legRAngle = 0.28 * t;
        armAngle = lerp(-1.15, -2.48, t);
        bladeAngle = armAngle - 0.32;
      } else if (p < 0.60) {
        // Phase 2: Heavy forward-lunging overhead slam
        const t = easeOutCubic((p - 0.26) / 0.34);
        hipY += lerp(1, 5, t);
        torsoAngle = lerp(-0.30, 0.46, t);
        headAngle = lerp(-0.16, 0.22, t);
        legLAngle = lerp(-0.24, 0.44, t);
        legRAngle = lerp(0.28, -0.40, t);
        tailAngle = -0.34;
        armAngle = lerp(-2.48, 0.52, t);
        bladeAngle = armAngle + 0.14;
        isStrike = true;
        smearStart = this.prevBladeAngle ?? -2.55;
      } else {
        // Phase 3: Low crouched finisher hold
        const t = (p - 0.60) / 0.40;
        hipY += lerp(5, 3, t);
        torsoAngle = lerp(0.46, 0.22, t);
        legLAngle = lerp(0.44, 0.26, t);
        legRAngle = lerp(-0.40, -0.22, t);
        armAngle = lerp(0.52, 0.72, t);
        bladeAngle = armAngle + 0.16;
      }
    }

    if (isStrike) {
      this.prevBladeAngle = bladeAngle;
    } else {
      this.prevBladeAngle = null;
    }

    const totalTorsoAngle = torsoAngle + wholeBodyAngle;
    const totalHeadAngle = headAngle + totalTorsoAngle;
    const totalTailAngle = tailAngle + wholeBodyAngle;
    const totalLegLAngle = legLAngle + wholeBodyAngle;
    const totalLegRAngle = legRAngle + wholeBodyAngle;

    // Hierarchical child joints derived strictly from rotated parent hip -> zero detachment!
    const neckX = hipX + dir * 21 * Math.sin(totalTorsoAngle);
    const neckY = hipY - 21 * Math.cos(totalTorsoAngle);

    const shX = hipX + dir * (2 * Math.cos(totalTorsoAngle) + 17 * Math.sin(totalTorsoAngle));
    const shY = hipY + 2 * Math.sin(totalTorsoAngle) - 17 * Math.cos(totalTorsoAngle);

    return {
      hipX, hipY,
      neckX, neckY,
      shX, shY,
      totalTorsoAngle,
      totalHeadAngle,
      totalTailAngle,
      totalLegLAngle,
      totalLegRAngle,
      emBoost,
      hasWeapon,
      armAngle,
      bladeAngle,
      bladeLength,
      isStrike,
      smearStart,
      isMagenta,
    };
  }

  drawParts(engine) {
    const flipX = this.facing < 0;

    // 1. Silhouette afterimages for dash & cyber-slide
    for (const a of this.afterimages) {
      const ahx = Math.round(a.x);
      const ahy = Math.round(a.y - (a.crouch ? 9 : 16));
      const af = a.facing < 0;
      const ratio = a.life / a.maxLife;
      const tint = [0.16, 0.88, 1.0, ratio * 0.75];
      const ang = a.angle;
      const nx = ahx + a.facing * 21 * Math.sin(ang);
      const ny = ahy - 21 * Math.cos(ang);
      const P = PARTS;
      engine.pushPartRotated(ahx, ahy, P.coatTail.lx, P.coatTail.ly, P.coatTail.sw, P.coatTail.sh, P.coatTail.sx, P.coatTail.sy, P.coatTail.sw, P.coatTail.sh, ang, af, tint, 1, 0.8);
      engine.pushPartRotated(ahx, ahy, P.upperTorso.lx, P.upperTorso.ly, P.upperTorso.sw, P.upperTorso.sh, P.upperTorso.sx, P.upperTorso.sy, P.upperTorso.sw, P.upperTorso.sh, ang, af, tint, 1, 0.8);
      engine.pushPartRotated(nx, ny, P.headHood.lx, P.headHood.ly, P.headHood.sw, P.headHood.sh, P.headHood.sx, P.headHood.sy, P.headHood.sw, P.headHood.sh, ang, af, tint, 1, 0.8);
    }

    const r = this.rig || this.computeRig();
    const tint = [1, 1, 1, 1];
    const P = PARTS;

    // Draw strictly back-to-front around hierarchical pivots (zero tearing, 3-6px overlap)
    engine.pushPartRotated(r.hipX, r.hipY, P.leftLeg.lx, P.leftLeg.ly, P.leftLeg.sw, P.leftLeg.sh, P.leftLeg.sx, P.leftLeg.sy, P.leftLeg.sw, P.leftLeg.sh, r.totalLegLAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.hipX, r.hipY, P.rightLeg.lx, P.rightLeg.ly, P.rightLeg.sw, P.rightLeg.sh, P.rightLeg.sx, P.rightLeg.sy, P.rightLeg.sw, P.rightLeg.sh, r.totalLegRAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.hipX, r.hipY, P.coatTail.lx, P.coatTail.ly, P.coatTail.sw, P.coatTail.sh, P.coatTail.sx, P.coatTail.sy, P.coatTail.sw, P.coatTail.sh, r.totalTailAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.hipX, r.hipY, P.upperTorso.lx, P.upperTorso.ly, P.upperTorso.sw, P.upperTorso.sh, P.upperTorso.sx, P.upperTorso.sy, P.upperTorso.sw, P.upperTorso.sh, r.totalTorsoAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.neckX, r.neckY, P.headHood.lx, P.headHood.ly, P.headHood.sw, P.headHood.sh, P.headHood.sx, P.headHood.sy, P.headHood.sw, P.headHood.sh, r.totalHeadAngle, flipX, tint, 0, r.emBoost);
  }

  drawCombatRig(engine) {
    const r = this.rig || this.computeRig();
    const dir = this.facing;

    // Interfacing raised cyber-arm during terminal hack
    if (this.state === 'hack') {
      const ex = r.shX + dir * 7;
      const ey = r.shY - 2;
      const hx = ex + dir * 7;
      const hy = ey - 3;
      drawCapsule(engine, r.shX, r.shY, ex, ey, 2.0, ARM_MID);
      drawCapsule(engine, ex, ey, hx, hy, 1.8, ARM_DARK);
      drawCapsule(engine, hx - dir * 2, hy + 0.5, hx, hy, 1.6, ARM_CUFF, ARM_CUFF_EM);
      engine.pushQuad(hx, hy - 1, 2, 2, HAND_COL);
      return;
    }

    // Wall-braced arm during wall_slide
    if (this.state === 'wall_slide') {
      const wDir = this.wallSlideDir || dir;
      const hx = r.shX + wDir * 8;
      const hy = r.shY - 7;
      drawCapsule(engine, r.shX, r.shY, hx, hy, 1.8, ARM_MID);
      engine.pushQuad(hx - 1, hy - 1, 2, 2, HAND_COL);
      return;
    }

    if (!r.hasWeapon) return;

    // Articulated shoulder -> elbow -> hand
    const elbowAng = r.armAngle + 0.24;
    const foreAng = r.armAngle - 0.14;
    const elbowX = r.shX + dir * Math.cos(elbowAng) * 7.5;
    const elbowY = r.shY + Math.sin(elbowAng) * 7.5;
    const handX = elbowX + dir * Math.cos(foreAng) * 7.5;
    const handY = elbowY + Math.sin(foreAng) * 7.5;

    // Tapered motion smear attached directly to blade swing arc
    if (r.isStrike && r.smearStart !== null && Math.abs(r.bladeAngle - r.smearStart) > 0.08) {
      const smearCol = r.isMagenta ? SMEAR_MAG : SMEAR_CYAN;
      const smearEm = r.isMagenta ? SMEAR_MAG_EM : SMEAR_CYAN_EM;
      const steps = 10;
      const innerR = r.bladeLength * 0.45;
      const outerR = r.bladeLength + 5;
      for (let i = 0; i < steps; i++) {
        const a0 = lerp(r.smearStart, r.bladeAngle, i / steps);
        const a1 = lerp(r.smearStart, r.bladeAngle, (i + 1) / steps);
        const wFactor = (i + 1) / steps;
        const rIn = lerp(outerR - 3, innerR, wFactor);
        engine.pushPolyQuad(
          handX + dir * Math.cos(a0) * rIn, handY + Math.sin(a0) * rIn,
          handX + dir * Math.cos(a0) * outerR, handY + Math.sin(a0) * outerR,
          handX + dir * Math.cos(a1) * outerR, handY + Math.sin(a1) * outerR,
          handX + dir * Math.cos(a1) * rIn, handY + Math.sin(a1) * rIn,
          smearCol, smearEm
        );
      }
    }

    // Physical Cyber-Katana (pommel -> hilt -> crossguard -> glowing plasma blade)
    const bx = dir * Math.cos(r.bladeAngle);
    const by = Math.sin(r.bladeAngle);
    const hiltStartX = handX - bx * 6;
    const hiltStartY = handY - by * 6;
    const guardX = handX + bx * 2;
    const guardY = handY + by * 2;
    const tipX = guardX + bx * r.bladeLength;
    const tipY = guardY + by * r.bladeLength;

    const edgeCol = r.isMagenta ? BLADE_MAG : BLADE_CYAN;
    const edgeEm = r.isMagenta ? BLADE_MAG_EM : BLADE_CYAN_EM;
    const coreCol = r.isMagenta ? BLADE_MAG_CORE : BLADE_CORE;

    drawCapsule(engine, hiltStartX, hiltStartY, guardX, guardY, 1.2, HILT_DARK);
    // Blade glow edge + razor core
    drawCapsule(engine, guardX, guardY, tipX, tipY, this.state === 'slash3' ? 2.1 : 1.5, edgeCol, edgeEm);
    drawCapsule(engine, guardX + bx * 1, guardY + by * 1, tipX - bx * 1, tipY - by * 1, 0.7, coreCol, edgeEm);
    // Tsuba crossguard
    const gxN = -by * 2.8;
    const gyN = bx * 2.8;
    drawCapsule(engine, guardX - gxN, guardY - gyN, guardX + gxN, guardY + gyN, 1.0, GUARD_COL);

    // Foreground articulated cyber-arm gripping the hilt
    drawCapsule(engine, r.shX, r.shY, elbowX, elbowY, 2.0, ARM_MID);
    drawCapsule(engine, elbowX, elbowY, handX, handY, 1.8, ARM_DARK);
    drawCapsule(engine, handX - dir * Math.cos(foreAng) * 2.5, handY - Math.sin(foreAng) * 2.5, handX, handY, 1.6, ARM_CUFF, ARM_CUFF_EM);
    engine.pushQuad(handX - 1, handY - 1, 3, 3, HAND_COL);
  }
}
