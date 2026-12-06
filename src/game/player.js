import { hex } from '../engine/webgl.js';
import { CHAR_W, CHAR_H } from './compiled_assets.js';
import { FLOOR_Y, UPPER_Y } from './level.js';

const OUTLINE = hex('#060b10');
const ARM_DARK = hex('#131d26');
const ARM_MID = hex('#213241');
const ARM_HI = hex('#344e63');
const ARM_CUFF = hex('#28f0ff');
const ARM_CUFF_EM = [0.24, 0.94, 1.0];
const HAND_COL = hex('#b88970');

const SCARF_DARK = hex('#111a22');
const SCARF_MID = hex('#1d2d3b');
const SCARF_RIM = hex('#2d485d');

const HILT_DARK = hex('#0f161e');
const GUARD_COL = hex('#58788f');
const BLADE_CORE = hex('#f0ffff');
const BLADE_CYAN = hex('#28f0ff');
const BLADE_CYAN_EM = [0.38, 1.0, 1.0];
const SMEAR_CYAN_HI = hex('#94fbff', 0.92);
const SMEAR_CYAN_MID = hex('#20e8ff', 0.65);
const SMEAR_CYAN_TAIL = hex('#0f7c9e', 0.36);

const BLADE_MAG_CORE = hex('#ffeaf7');
const BLADE_MAG = hex('#ff3d96');
const BLADE_MAG_EM = [1.0, 0.30, 0.68];
const SMEAR_MAG_HI = hex('#ff9fd1', 0.92);
const SMEAR_MAG_MID = hex('#ff3d96', 0.65);
const SMEAR_MAG_TAIL = hex('#8c1b54', 0.36);

// Overlapping anatomical slices (3-6px overlap at every joint so parts NEVER separate)
const PARTS = {
  headHood:   { sx: 0,  sy: 0,  sw: 32, sh: 19, lx: -16, ly: -16 },
  upperTorso: { sx: 0,  sy: 15, sw: 32, sh: 23, lx: -16, ly: -22 },
  coatTail:   { sx: 0,  sy: 32, sw: 32, sh: 12, lx: -16, ly: -5  },
  leftLeg:    { sx: 6,  sy: 39, sw: 11, sh: 15, lx: -10, ly: 2   },
  rightLeg:   { sx: 17, sy: 39, sw: 12, sh: 15, lx: 1,   ly: 2   },
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function drawCapsule(engine, x0, y0, x1, y1, hw, color, emissive = [0, 0, 0], metaTag = 0) {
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
    color, emissive, metaTag
  );
}

function drawTaperedSeg(engine, x0, y0, x1, y1, hw0, hw1, color, emissive = [0, 0, 0]) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) return;
  const nx = -dy / len;
  const ny = dx / len;
  engine.pushPolyQuad(
    x0 + nx * hw0, y0 + ny * hw0,
    x1 + nx * hw1, y1 + ny * hw1,
    x1 - nx * hw1, y1 - ny * hw1,
    x0 - nx * hw0, y0 - ny * hw0,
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

    this.maxHp = 5;
    this.hp = 5;
    this.maxEnergy = 100;
    this.energy = 100;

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
    this.attackId = 0;
    this.airSlash = false;
    this.plungeActive = false;
    this.plungeLandTimer = 0;
    this.glintFired = false;

    this.hackTimer = 0;
    this.hackTargetX = x;

    this.animTime = 0;
    this.stepAccum = 0;
    this.state = 'idle';
    this.shakeTimer = 0;

    this.audio = audio;
    this.particles = particles;
    this.afterimages = [];
    this.bladeTrail = []; // ring buffer of fading multi-frame curved katana smear segments
    this.rig = null;

    // 6-node Verlet trailing rear scarf (stays subtly tucked when idle, billows fluidly in motion)
    this.scarf = [];
    for (let i = 0; i < 6; i++) {
      this.scarf.push({ x: x - 4 - i * 1.2, y: y - 37 + i * 2.2 });
    }
  }

  rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  inPuddleZone() {
    if (!this.onGround || this.onMetal) return false;
    if (Math.abs(this.y - FLOOR_Y) <= 2) {
      return (this.x >= 68 && this.x <= 145) || (this.x >= 334 && this.x <= 452);
    }
    if (Math.abs(this.y - UPPER_Y) <= 2) {
      return this.x >= 342 && this.x <= 406;
    }
    return false;
  }

  restoreVitals() {
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
  }

  startHack(targetX) {
    this.facing = targetX >= this.x ? 1 : -1;
    this.hackTargetX = targetX;
    this.hackTimer = 0.65;
    this.vx = 0;
    this.restoreVitals();
  }

  getAttackHitbox() {
    if (this.plungeActive) {
      return {
        id: this.attackId,
        x: this.x - 14,
        y: this.y - 16,
        w: 28,
        h: 32,
        damage: 2,
        isMagenta: false,
        isUppercut: false,
      };
    }
    if (!this.rig || !this.rig.isStrike || this.slashTimer <= 0) return null;
    const reach = this.comboStep === 3 ? 46 : 38;
    const x = this.facing > 0 ? this.x - 4 : this.x - reach + 4;
    return {
      id: this.attackId,
      x,
      y: this.y - (this.comboStep === 2 ? 56 : 48),
      w: reach,
      h: this.comboStep === 2 ? 50 : 42,
      damage: this.comboStep === 3 ? 2 : 1,
      isMagenta: this.comboStep === 2,
      isUppercut: this.comboStep === 2,
    };
  }

  update(dt, input, level) {
    this.animTime += dt;
    // Smooth stamina regeneration
    if (this.dashTimer <= 0 && this.slideTimer <= 0) {
      this.energy = Math.min(this.maxEnergy, this.energy + dt * 36);
    }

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

    for (let i = this.bladeTrail.length - 1; i >= 0; i--) {
      this.bladeTrail[i].life -= dt;
      if (this.bladeTrail[i].life <= 0) this.bladeTrail.splice(i, 1);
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

    // Cyber-slide vs Standing Dash (spends subtle energy for diegetic HUD feedback)
    if ((input.dashPressed || (this.crouching && input.jumpPressed)) && this.dashCooldown <= 0 && this.slideTimer <= 0 && this.dashTimer <= 0 && this.energy >= 18) {
      this.slashTimer = 0;
      this.energy = Math.max(0, this.energy - 28);
      if (this.crouching) {
        this.slideTimer = 0.26;
        this.dashCooldown = 0.36;
        this.jumpBuffer = 0;
        this.afterimageTimer = 0;
        this.vx = this.facing * 275;
        this.vy = 0;
        this.audio.playDash(true);
        this.particles.spawnSplash(this.x, this.y, 7);
        this.particles.spawnSparks(this.x, this.y - 6, -this.facing, 7, 'cyan');
      } else {
        this.onLadder = false;
        this.plungeActive = false;
        this.dashTimer = 0.14;
        this.dashCooldown = 0.40;
        this.afterimageTimer = 0;
        this.vy = 0;
        this.vx = this.facing * 312;
        this.audio.playDash(false);
        this.particles.spawnSparks(this.x, this.y - 24, -this.facing, 8, 'cyan');
      }
    }

    // Physical Cyber-Katana Attacks: Plunge (S+J mid-air) / Air Slash / 3-Hit Combo
    if (input.slashPressed && this.slashCooldown <= 0 && !this.onLadder) {
      this.attackId++;
      this.glintFired = false;
      this.bladeTrail = [];
      if (!this.onGround && input.down && !this.plungeActive) {
        this.plungeActive = true;
        this.airSlash = false;
        this.dashTimer = 0;
        this.vy = 365;
        this.vx *= 0.25;
        this.slashDuration = 0.32;
        this.slashTimer = 0.32;
        this.slashCooldown = 0.26;
        this.audio.playSlash(2);
      } else if (!this.onGround) {
        this.airSlash = true;
        this.comboStep = 1;
        this.slashDuration = 0.23;
        this.slashTimer = 0.23;
        this.slashCooldown = 0.23;
        this.vy = Math.min(this.vy, 22);
        this.audio.playSlash(1);
        this.particles.spawnSparks(this.x + this.facing * 24, this.y - 28, this.facing, 8, 'cyan');
      } else {
        this.airSlash = false;
        this.comboStep = (this.comboStep % 3) + 1;
        this.slashDuration = this.comboStep === 3 ? 0.35 : this.comboStep === 2 ? 0.26 : 0.25;
        this.slashTimer = this.slashDuration;
        this.comboWindow = this.slashDuration + 0.34;
        this.slashCooldown = this.comboStep === 3 ? 0.35 : 0.19;
        this.shakeTimer = this.comboStep === 3 ? 0.13 : 0.05;
        this.energy = Math.max(0, this.energy - (this.comboStep === 3 ? 16 : 6));
        this.vx = this.facing * (this.comboStep === 3 ? 132 : 74);
        this.audio.playSlash(this.comboStep);
        const pal = this.comboStep === 2 ? 'magenta' : 'cyan';
        this.particles.spawnSparks(this.x + this.facing * 26, this.y - 26, this.facing, this.comboStep === 3 ? 16 : 9, pal);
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
        this.particles.spawnSplash(this.x, this.y, 3);
        this.afterimageTimer = 0.042;
      }
    } else if (this.onLadder) {
      const climbDir = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      this.vy = climbDir * 102;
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
        this.plungeLandTimer = 0.24;
        this.landTimer = 0.24;
        this.hardLand = true;
        this.shakeTimer = 0.16;
        this.audio.playPlungeSlam();
        this.particles.spawnShockwave(this.x, this.y);
      } else {
        this.hardLand = preLandingVy > 260;
        this.landTimer = this.hardLand ? 0.12 : 0.08;
        this.audio.playLand(this.hardLand);
        this.particles.spawnSplash(this.x, this.y, this.hardLand ? 7 : 4);
      }
    }

    if (this.onGround && Math.abs(this.vx) > 25 && this.slideTimer <= 0) {
      this.stepAccum += Math.abs(this.vx) * dt;
      if (this.stepAccum >= 29) {
        this.stepAccum = 0;
        const puddle = this.inPuddleZone();
        this.audio.playStep(this.onMetal, puddle);
        if (puddle) this.particles.spawnSplash(this.x, this.y, 3);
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

    // Update persistent 7-frame curved blade smear ribbon during strike frames
    if (this.rig.hasWeapon) {
      const geom = this.computeWeaponGeom(this.rig);
      if (this.rig.isWindup && !this.glintFired) {
        this.glintFired = true;
        this.particles.spawnGlint(geom.guardX, geom.guardY, this.rig.isMagenta ? 'magenta' : 'cyan');
      }
      if (this.rig.isStrike) {
        this.bladeTrail.push({
          gx: geom.guardX,
          gy: geom.guardY,
          mx: geom.midX,
          my: geom.midY,
          tx: geom.tipX,
          ty: geom.tipY,
          isMagenta: this.rig.isMagenta,
          life: 0.16,
          maxLife: 0.16,
        });
        if (this.bladeTrail.length > 10) this.bladeTrail.shift();
      }
    }

    // Update 6-node Verlet trailing scarf attached behind collar
    const ax = this.rig.neckX - this.facing * 5;
    const ay = this.rig.neckY + 1;
    this.scarf[0].x = ax;
    this.scarf[0].y = ay;
    const movingFast = Math.abs(this.vx) > 30 || !this.onGround || this.slashTimer > 0;
    for (let i = 1; i < this.scarf.length; i++) {
      const prev = this.scarf[i - 1];
      const cur = this.scarf[i];
      const dragX = -this.facing * (this.state === 'dash' || this.state === 'slide' ? 4.2 : movingFast ? 2.6 : 0.65);
      const liftY = this.vy > 80 ? -1.4 : this.vy < -80 ? 2.8 : movingFast ? 0.9 : 2.3;
      const flutter = Math.sin(this.animTime * (movingFast ? 11 : 3.2) - i * 0.9) * (movingFast ? 0.9 : 0.25);
      cur.x += (prev.x + dragX - cur.x) * Math.min(1, dt * 18);
      cur.y += (prev.y + liftY + flutter - cur.y) * Math.min(1, dt * 18);
    }
  }

  computeRig() {
    const dir = this.facing;
    let hipX = this.x;
    let hipY = this.y - 16;

    let wholeBodyAngle = 0;
    let torsoAngle = 0;
    let headAngle = 0;
    let tailAngle = 0;
    let legLAngle = 0;
    let legRAngle = 0;
    let emBoost = 1.0;

    let hasWeapon = false;
    let isWindup = false;
    let isStrike = false;
    let isMagenta = false;
    let armAngle = 0.35;
    let bladeAngle = 0.25;
    let bladeLength = 27;

    const runPhase = (this.animTime * 13.0) % (Math.PI * 2);

    if (this.state === 'idle') {
      const breath = Math.sin(this.animTime * 2.4) > 0.65 ? 1 : 0;
      hipY += breath;
      tailAngle = Math.sin(this.animTime * 2.0) * 0.03;
      // Subtle visor double-blink shimmer every ~4.5 seconds
      const blinkCycle = this.animTime % 4.6;
      emBoost = blinkCycle > 4.42 ? 0.35 : 0.96 + Math.sin(this.animTime * 3.0) * 0.12;
    } else if (this.state === 'run') {
      const s = Math.sin(runPhase);
      hipY += Math.abs(s) * -2;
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
      bladeLength = 29;
      isStrike = true;
      emBoost = 1.5;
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
      emBoost = 1.38;
      if (p < 0.24) {
        isWindup = true;
        const t = p / 0.24;
        torsoAngle = lerp(0, -0.22, t);
        headAngle = lerp(0, -0.10, t);
        legLAngle = -0.18 * t;
        legRAngle = 0.24 * t;
        armAngle = lerp(-0.35, -2.35, t);
        bladeAngle = armAngle - 0.35;
      } else if (p < 0.62) {
        isStrike = true;
        const t = easeOutCubic((p - 0.24) / 0.38);
        torsoAngle = lerp(-0.22, 0.35, t);
        headAngle = lerp(-0.10, 0.16, t);
        legLAngle = lerp(-0.18, 0.38, t);
        legRAngle = lerp(0.24, -0.34, t);
        tailAngle = -0.28;
        armAngle = lerp(-2.35, 0.26, t);
        bladeAngle = armAngle + 0.16;
      } else {
        const t = (p - 0.62) / 0.38;
        torsoAngle = lerp(0.35, 0.08, t);
        headAngle = lerp(0.16, 0.04, t);
        legLAngle = lerp(0.38, 0.10, t);
        legRAngle = lerp(-0.34, -0.10, t);
        armAngle = lerp(0.26, 0.56, t);
        bladeAngle = armAngle + 0.20;
      }
    } else if (this.state === 'slash2') {
      hasWeapon = true;
      isMagenta = true;
      const p = 1 - this.slashTimer / this.slashDuration;
      emBoost = 1.48;
      if (p < 0.22) {
        isWindup = true;
        const t = p / 0.22;
        hipY += 4 * t;
        torsoAngle = lerp(0.08, 0.28, t);
        legLAngle = 0.25 * t;
        legRAngle = -0.25 * t;
        armAngle = lerp(0.55, 1.48, t);
        bladeAngle = armAngle + 0.22;
      } else if (p < 0.62) {
        isStrike = true;
        const t = easeOutCubic((p - 0.22) / 0.40);
        hipY += lerp(4, -2, t);
        torsoAngle = lerp(0.28, -0.24, t);
        headAngle = lerp(0.10, -0.12, t);
        legLAngle = lerp(0.25, -0.22, t);
        legRAngle = lerp(-0.25, 0.26, t);
        armAngle = lerp(1.48, -1.62, t);
        bladeAngle = armAngle - 0.16;
      } else {
        const t = (p - 0.62) / 0.38;
        torsoAngle = lerp(-0.24, 0.0, t);
        armAngle = lerp(-1.62, -1.15, t);
        bladeAngle = armAngle - 0.15;
      }
    } else if (this.state === 'slash3') {
      hasWeapon = true;
      bladeLength = 34;
      const p = 1 - this.slashTimer / this.slashDuration;
      emBoost = 1.65;
      if (p < 0.25) {
        isWindup = true;
        const t = p / 0.25;
        hipY += 1 * t;
        torsoAngle = lerp(0, -0.32, t);
        headAngle = lerp(0, -0.16, t);
        legLAngle = -0.26 * t;
        legRAngle = 0.30 * t;
        armAngle = lerp(-1.15, -2.52, t);
        bladeAngle = armAngle - 0.32;
      } else if (p < 0.60) {
        isStrike = true;
        const t = easeOutCubic((p - 0.25) / 0.35);
        hipY += lerp(1, 5, t);
        torsoAngle = lerp(-0.32, 0.48, t);
        headAngle = lerp(-0.16, 0.22, t);
        legLAngle = lerp(-0.26, 0.46, t);
        legRAngle = lerp(0.30, -0.42, t);
        tailAngle = -0.36;
        armAngle = lerp(-2.52, 0.56, t);
        bladeAngle = armAngle + 0.14;
      } else {
        const t = (p - 0.60) / 0.40;
        hipY += lerp(5, 3, t);
        torsoAngle = lerp(0.48, 0.22, t);
        legLAngle = lerp(0.46, 0.26, t);
        legRAngle = lerp(-0.42, -0.22, t);
        armAngle = lerp(0.56, 0.74, t);
        bladeAngle = armAngle + 0.16;
      }
    }

    const totalTorsoAngle = torsoAngle + wholeBodyAngle;
    const totalHeadAngle = headAngle + totalTorsoAngle;
    const totalTailAngle = tailAngle + wholeBodyAngle;
    const totalLegLAngle = legLAngle + wholeBodyAngle;
    const totalLegRAngle = legRAngle + wholeBodyAngle;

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
      isWindup,
      isStrike,
      isMagenta,
      armAngle,
      bladeAngle,
      bladeLength,
    };
  }

  computeWeaponGeom(r) {
    const dir = this.facing;
    const elbowAng = r.armAngle + 0.24;
    const foreAng = r.armAngle - 0.14;
    const elbowX = r.shX + dir * Math.cos(elbowAng) * 7.5;
    const elbowY = r.shY + Math.sin(elbowAng) * 7.5;
    const handX = elbowX + dir * Math.cos(foreAng) * 7.5;
    const handY = elbowY + Math.sin(foreAng) * 7.5;

    const bx = dir * Math.cos(r.bladeAngle);
    const by = Math.sin(r.bladeAngle);
    // Slight authentic katana curvature perpendicular to blade axis
    const curveSign = r.isMagenta ? 1 : -1;
    const nx = -by * curveSign;
    const ny = bx * curveSign;

    const hiltStartX = handX - bx * 6;
    const hiltStartY = handY - by * 6;
    const guardX = handX + bx * 2;
    const guardY = handY + by * 2;
    const midX = guardX + bx * (r.bladeLength * 0.56) + nx * 1.4;
    const midY = guardY + by * (r.bladeLength * 0.56) + ny * 1.4;
    const tipX = guardX + bx * r.bladeLength + nx * 3.2;
    const tipY = guardY + by * r.bladeLength + ny * 3.2;

    return { elbowX, elbowY, handX, handY, foreAng, bx, by, hiltStartX, hiltStartY, guardX, guardY, midX, midY, tipX, tipY };
  }

  drawBack(engine) {
    // 1. Soft Bayer-dithered grounded contact shadow projected on nearest floor underneath
    let shadowY = FLOOR_Y;
    if (this.x >= 234 && this.x <= 448 && this.y <= UPPER_Y + 4) {
      shadowY = UPPER_Y;
    }
    const heightAbove = Math.max(0, shadowY - this.y);
    if (heightAbove < 110) {
      const scale = Math.max(0.35, 1 - heightAbove / 120);
      const sw = Math.round((this.state === 'slide' ? 28 : 20) * scale);
      const sh = 5;
      const sa = 0.56 * scale;
      engine.pushQuad(this.x - sw * 0.5, shadowY - 2, sw, sh, [0.02, 0.04, 0.06, sa], [0, 0, 0], 0, 2, 0);
    }

    // 2. Flowing Verlet rear scarf (only extends visibly when moving/airborne/slashing so idle stays 1:1!)
    const showScarf = this.state !== 'idle' && this.state !== 'climb';
    if (showScarf) {
      for (let i = 0; i < this.scarf.length - 1; i++) {
        const a = this.scarf[i];
        const b = this.scarf[i + 1];
        const hw = Math.max(1.0, 2.5 - i * 0.32);
        drawCapsule(engine, a.x, a.y, b.x, b.y, hw + 0.8, OUTLINE, [0, 0, 0], 0);
        drawCapsule(engine, a.x, a.y, b.x, b.y, hw, i % 2 === 0 ? SCARF_MID : SCARF_DARK, [0, 0, 0], 0);
        if (i >= 2) {
          drawCapsule(engine, a.x, a.y - hw * 0.5, b.x, b.y - hw * 0.5, 0.55, SCARF_RIM, [0, 0, 0], 0);
        }
      }
    }
  }

  drawParts(engine) {
    const flipX = this.facing < 0;

    for (const a of this.afterimages) {
      const ahx = Math.round(a.x);
      const ahy = Math.round(a.y - (a.crouch ? 9 : 16));
      const af = a.facing < 0;
      const ratio = a.life / a.maxLife;
      const tint = [0.16, 0.88, 1.0, ratio * 0.72];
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

    engine.pushPartRotated(r.hipX, r.hipY, P.leftLeg.lx, P.leftLeg.ly, P.leftLeg.sw, P.leftLeg.sh, P.leftLeg.sx, P.leftLeg.sy, P.leftLeg.sw, P.leftLeg.sh, r.totalLegLAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.hipX, r.hipY, P.rightLeg.lx, P.rightLeg.ly, P.rightLeg.sw, P.rightLeg.sh, P.rightLeg.sx, P.rightLeg.sy, P.rightLeg.sw, P.rightLeg.sh, r.totalLegRAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.hipX, r.hipY, P.coatTail.lx, P.coatTail.ly, P.coatTail.sw, P.coatTail.sh, P.coatTail.sx, P.coatTail.sy, P.coatTail.sw, P.coatTail.sh, r.totalTailAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.hipX, r.hipY, P.upperTorso.lx, P.upperTorso.ly, P.upperTorso.sw, P.upperTorso.sh, P.upperTorso.sx, P.upperTorso.sy, P.upperTorso.sw, P.upperTorso.sh, r.totalTorsoAngle, flipX, tint, 0, r.emBoost);
    engine.pushPartRotated(r.neckX, r.neckY, P.headHood.lx, P.headHood.ly, P.headHood.sw, P.headHood.sh, P.headHood.sx, P.headHood.sy, P.headHood.sw, P.headHood.sh, r.totalHeadAngle, flipX, tint, 0, r.emBoost);
  }

  drawCombatRig(engine) {
    const r = this.rig || this.computeRig();
    const dir = this.facing;

    // 1. Multi-frame persistent fading Bayer-dithered sword smear ribbon!
    if (this.bladeTrail.length >= 2) {
      for (let i = 0; i < this.bladeTrail.length - 1; i++) {
        const a = this.bladeTrail[i];
        const b = this.bladeTrail[i + 1];
        const ageRatio = (i + 1) / (this.bladeTrail.length - 1) * (b.life / b.maxLife);
        const col = b.isMagenta
          ? (ageRatio > 0.65 ? SMEAR_MAG_HI : ageRatio > 0.35 ? SMEAR_MAG_MID : SMEAR_MAG_TAIL)
          : (ageRatio > 0.65 ? SMEAR_CYAN_HI : ageRatio > 0.35 ? SMEAR_CYAN_MID : SMEAR_CYAN_TAIL);
        const em = b.isMagenta
          ? [BLADE_MAG_EM[0] * ageRatio * 0.8, BLADE_MAG_EM[1] * ageRatio * 0.8, BLADE_MAG_EM[2] * ageRatio * 0.8]
          : [BLADE_CYAN_EM[0] * ageRatio * 0.8, BLADE_CYAN_EM[1] * ageRatio * 0.8, BLADE_CYAN_EM[2] * ageRatio * 0.8];

        // Outer glowing crescent ribbon (mid -> tip)
        engine.pushPolyQuad(
          a.mx, a.my, a.tx, a.ty,
          b.tx, b.ty, b.mx, b.my,
          [col[0], col[1], col[2], Math.min(1, ageRatio * 1.15)],
          em, 0, 1, i
        );
        // Inner tapered band (guard -> mid) on newest frames
        if (ageRatio > 0.4) {
          engine.pushPolyQuad(
            lerp(a.gx, a.mx, 0.45), lerp(a.gy, a.my, 0.45), a.mx, a.my,
            b.mx, b.my, lerp(b.gx, b.mx, 0.45), lerp(b.gy, b.my, 0.45),
            [col[0], col[1], col[2], ageRatio * 0.55],
            [em[0] * 0.45, em[1] * 0.45, em[2] * 0.45], 0, 1, i + 10
          );
        }
      }
    }

    // 2. Interfacing raised cyber-arm during terminal hack
    if (this.state === 'hack') {
      const ex = r.shX + dir * 7;
      const ey = r.shY - 2;
      const hx = ex + dir * 7;
      const hy = ey - 3;
      drawCapsule(engine, r.shX, r.shY, ex, ey, 2.8, OUTLINE);
      drawCapsule(engine, ex, ey, hx, hy, 2.5, OUTLINE);
      drawCapsule(engine, r.shX, r.shY, ex, ey, 1.9, ARM_MID);
      drawCapsule(engine, ex, ey, hx, hy, 1.6, ARM_DARK);
      drawCapsule(engine, hx - dir * 2, hy + 0.5, hx, hy, 1.5, ARM_CUFF, ARM_CUFF_EM);
      engine.pushQuad(hx, hy - 1, 2, 2, HAND_COL);
      return;
    }

    // 3. Wall-braced arm during wall_slide
    if (this.state === 'wall_slide') {
      const wDir = this.wallSlideDir || dir;
      const hx = r.shX + wDir * 8;
      const hy = r.shY - 7;
      drawCapsule(engine, r.shX, r.shY, hx, hy, 2.5, OUTLINE);
      drawCapsule(engine, r.shX, r.shY, hx, hy, 1.6, ARM_MID);
      engine.pushQuad(hx - 1, hy - 1, 2, 2, HAND_COL);
      return;
    }

    if (!r.hasWeapon) return;

    const g = this.computeWeaponGeom(r);
    const heavy = this.state === 'slash3';
    const edgeCol = r.isMagenta ? BLADE_MAG : BLADE_CYAN;
    const edgeEm = r.isMagenta ? BLADE_MAG_EM : BLADE_CYAN_EM;
    const coreCol = r.isMagenta ? BLADE_MAG_CORE : BLADE_CORE;

    // Physical curved tapered Cyber-Katana with crisp dark hilt outline
    drawCapsule(engine, g.hiltStartX, g.hiltStartY, g.guardX, g.guardY, 2.0, OUTLINE);
    drawCapsule(engine, g.hiltStartX, g.hiltStartY, g.guardX, g.guardY, 1.1, HILT_DARK);

    // 2-segment curved tapered plasma blade (base wider -> razor point at tip!)
    const baseW = heavy ? 2.4 : 1.7;
    const midW = heavy ? 1.8 : 1.25;
    drawTaperedSeg(engine, g.guardX, g.guardY, g.midX, g.midY, baseW, midW, edgeCol, edgeEm);
    drawTaperedSeg(engine, g.midX, g.midY, g.tipX, g.tipY, midW, 0.35, edgeCol, edgeEm);
    // Razor white-hot inner core
    drawTaperedSeg(engine, g.guardX + g.bx, g.guardY + g.by, g.midX, g.midY, baseW * 0.45, midW * 0.4, coreCol, edgeEm);
    drawTaperedSeg(engine, g.midX, g.midY, g.tipX - g.bx * 0.5, g.tipY - g.by * 0.5, midW * 0.4, 0.2, coreCol, edgeEm);

    // Tsuba crossguard with outline
    const gxN = -g.by * 3.1;
    const gyN = g.bx * 3.1;
    drawCapsule(engine, g.guardX - gxN, g.guardY - gyN, g.guardX + gxN, g.guardY + gyN, 1.6, OUTLINE);
    drawCapsule(engine, g.guardX - gxN, g.guardY - gyN, g.guardX + gxN, g.guardY + gyN, 0.9, GUARD_COL);

    // Foreground articulated cyber-arm with 1px dark outline matching the 1:1 sprite!
    drawCapsule(engine, r.shX, r.shY, g.elbowX, g.elbowY, 2.8, OUTLINE);
    drawCapsule(engine, g.elbowX, g.elbowY, g.handX, g.handY, 2.5, OUTLINE);
    drawCapsule(engine, r.shX, r.shY, g.elbowX, g.elbowY, 1.9, ARM_MID);
    drawCapsule(engine, r.shX, r.shY - 1, g.elbowX, g.elbowY - 1, 0.65, ARM_HI);
    drawCapsule(engine, g.elbowX, g.elbowY, g.handX, g.handY, 1.65, ARM_DARK);
    drawCapsule(
      engine,
      g.handX - dir * Math.cos(g.foreAng) * 2.6,
      g.handY - Math.sin(g.foreAng) * 2.6,
      g.handX, g.handY,
      1.55, ARM_CUFF, ARM_CUFF_EM
    );
    engine.pushQuad(g.handX - 1, g.handY - 1, 3, 3, HAND_COL);
  }
}
