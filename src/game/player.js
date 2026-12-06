import { hex } from '../engine/webgl.js';
import { CHAR_W, CHAR_H } from './compiled_assets.js';

const SLASH_CYAN = hex('#d4ffff');
const SLASH_EMISSIVE_CYAN = [0.38, 1.0, 1.0];
const SLASH_MAGENTA = hex('#ffb0dc');
const SLASH_EMISSIVE_MAG = [1.0, 0.32, 0.68];

// Articulated anatomical slices of the 32x54 extracted 1:1 Cyber-Runner
const PARTS = {
  headHood:   { sx: 0,  sy: 0,  sw: 32, sh: 17 },
  upperTorso: { sx: 0,  sy: 17, sw: 32, sh: 18 },
  coatTail:   { sx: 0,  sy: 35, sw: 32, sh: 8  },
  leftLeg:    { sx: 6,  sy: 43, sw: 11, sh: 11 },
  rightLeg:   { sx: 17, sy: 43, sw: 12, sh: 11 },
};

export class CyberPlayer {
  constructor(x, y, audio, particles) {
    this.x = x; // center X (starts at 156 matching anchor_locked.jpg)
    this.y = y; // bottom feet Y (starts at 191 matching anchor_locked.jpg)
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
    this.slashDuration = 0.14;
    this.slashCooldown = 0;
    this.comboStep = 0;
    this.comboWindow = 0;
    this.plungeActive = false;

    this.hackTimer = 0;
    this.hackTargetX = x;

    this.animTime = 0;
    this.stepAccum = 0;
    this.state = 'idle';
    this.shakeTimer = 0;

    this.audio = audio;
    this.particles = particles;
    this.afterimages = [];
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
    if (this.doubleJumpAnimTimer > 0) this.doubleJumpAnimTimer -= dt;
    if (this.wallJumpLock > 0) this.wallJumpLock -= dt;
    if (this.hackTimer > 0) {
      this.hackTimer -= dt;
      if (Math.random() < 0.45) {
        this.particles.spawnHackBits(this.x + this.facing * 8, this.y - 38, this.hackTargetX, this.y - 30);
      }
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    const moveDir = this.wallJumpLock > 0 ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Skid detection on rapid direction reversal
    if (this.onGround && this.dashTimer <= 0 && this.slideTimer <= 0 && moveDir !== 0 && moveDir !== this.facing && Math.abs(this.vx) > 75) {
      this.skidTimer = 0.12;
      this.particles.spawnSplash(this.x, this.y, 4);
    }

    if (moveDir !== 0 && this.dashTimer <= 0 && this.slideTimer <= 0) {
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

    // Ladder detection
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

    this.crouching = this.onGround && !this.onLadder && input.down && this.slideTimer <= 0 && this.dashTimer <= 0;

    // Cyber-slide (crouch + Shift/Space) vs Standing Cyber-dash (Shift)
    if ((input.dashPressed || (this.crouching && input.jumpPressed)) && this.dashCooldown <= 0 && this.slideTimer <= 0 && this.dashTimer <= 0) {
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

    // Plunge Dive (S + J in mid-air) OR 3-Hit Melee Combo (J)
    if (input.slashPressed && this.slashCooldown <= 0 && !this.onLadder) {
      if (!this.onGround && input.down && !this.plungeActive) {
        this.plungeActive = true;
        this.dashTimer = 0;
        this.vy = 360;
        this.vx *= 0.25;
        this.slashDuration = 0.26;
        this.slashTimer = 0.26;
        this.slashCooldown = 0.26;
        this.audio.playSlash(2);
      } else {
        this.comboStep = (this.comboStep % 3) + 1;
        this.comboWindow = 0.44;
        this.slashDuration = this.comboStep === 3 ? 0.18 : 0.14;
        this.slashTimer = this.slashDuration;
        this.slashCooldown = this.comboStep === 3 ? 0.28 : 0.17;
        this.shakeTimer = this.comboStep === 3 ? 0.12 : 0.06;
        this.vx += this.facing * (this.comboStep === 3 ? 90 : 48);
        this.audio.playSlash(this.comboStep);
        const pal = this.comboStep === 2 ? 'magenta' : 'cyan';
        this.particles.spawnSparks(this.x + this.facing * 22, this.y - 26, this.facing, this.comboStep === 3 ? 16 : 10, pal);
      }
    }

    this.h = this.crouching || this.slideTimer > 0 ? 30 : 50;

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimages.push({ x: this.x, y: this.y, facing: this.facing, crouch: false, life: 0.20, maxLife: 0.20 });
        this.afterimageTimer = 0.032;
      }
    } else if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.vx *= Math.pow(0.25, dt * 2.4);
      this.vy += 780 * dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimages.push({ x: this.x, y: this.y, facing: this.facing, crouch: true, life: 0.18, maxLife: 0.18 });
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
      const maxSpeed = this.crouching ? 0 : 128;
      const accel = this.onGround ? 1050 : 720;
      const decel = this.onGround ? 1280 : 460;
      if (moveDir !== 0 && !this.crouching) {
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
          this.doubleJumpAnimTimer = 0.26;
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
        this.landTimer = 0.16;
        this.hardLand = true;
        this.shakeTimer = 0.13;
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
    else if (this.slashTimer > 0) this.state = `slash${this.comboStep || 1}`;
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
  }

  pushSlice(engine, x0, y0, part, flipX, ox = 0, oy = 0, dw = part.sw, dh = part.sh, tint = [1, 1, 1, 1], mode = 0, emBoost = 1.0) {
    const drawX = flipX ? x0 + (CHAR_W - part.sx - dw) - ox : x0 + part.sx + ox;
    engine.pushPart(drawX, y0 + part.sy + oy, dw, dh, part.sx, part.sy, part.sw, part.sh, flipX, tint, mode, emBoost);
  }

  drawParts(engine) {
    const flipX = this.facing < 0;

    // 1. Silhouette afterimages for dash & cyber-slide
    for (const a of this.afterimages) {
      const ax0 = Math.round(a.x - CHAR_W * 0.5);
      const ay0 = Math.round(a.y - (CHAR_H - 1));
      const af = a.facing < 0;
      const ratio = a.life / a.maxLife;
      const tint = [0.16, 0.85, 1.0, ratio * 0.85];
      if (a.crouch) {
        this.pushSlice(engine, ax0, ay0, PARTS.upperTorso, af, -2, 13, PARTS.upperTorso.sw, 13, tint, 1, 0.8);
        this.pushSlice(engine, ax0, ay0, PARTS.headHood, af, 1, 17, PARTS.headHood.sw, PARTS.headHood.sh, tint, 1, 0.8);
      } else {
        engine.pushPart(ax0, ay0, CHAR_W, CHAR_H, 0, 0, CHAR_W, CHAR_H, af, tint, 1, 0.8);
      }
    }

    // Origin aligns exact 1:1 with (CHAR_ORIGIN_X=140, CHAR_ORIGIN_Y=138) when x=156, y=191
    const x0 = Math.round(this.x - 16);
    const y0 = Math.round(this.y - 53);
    const runPhase = (this.animTime * 13.0) % (Math.PI * 2);

    let headOx = 0, headOy = 0;
    let torsoOx = 0, torsoOy = 0, torsoDh = PARTS.upperTorso.sh;
    let tailOx = 0, tailOy = 0, tailDh = PARTS.coatTail.sh;
    let legLOx = 0, legLOy = 0, legLDw = PARTS.leftLeg.sw, legLDh = PARTS.leftLeg.sh;
    let legROx = 0, legROy = 0, legRDw = PARTS.rightLeg.sw, legRDh = PARTS.rightLeg.sh;
    let emBoost = 1.0;

    if (this.state === 'idle') {
      const breath = Math.sin(this.animTime * 2.4) > 0.65 ? 1 : 0;
      headOy = breath;
      torsoOy = breath;
    } else if (this.state === 'run') {
      const s = Math.round(Math.sin(runPhase) * 4.5);
      const liftL = Math.max(0, Math.round(Math.cos(runPhase) * 3));
      const liftR = Math.max(0, Math.round(-Math.cos(runPhase) * 3));
      const bob = Math.round(Math.abs(Math.sin(runPhase)) * -2);
      legLOx = -s; legLOy = -liftL;
      legROx = s;  legROy = -liftR;
      tailOx = -2; tailOy = bob;
      torsoOx = 2; torsoOy = bob;
      headOx = 3;  headOy = bob;
    } else if (this.state === 'skid') {
      legLOx = 3; legROx = -2;
      tailOx = 2;
      torsoOx = -2; torsoOy = 1;
      headOx = -3; headOy = 1;
    } else if (this.state === 'crouch') {
      legLOy = 3; legLDh = 8;
      legROy = 3; legRDh = 8;
      tailOx = -1; tailOy = 6; tailDh = 6;
      torsoOx = 2; torsoOy = 10; torsoDh = 15;
      headOx = 4; headOy = 13;
    } else if (this.state === 'slide') {
      legLOx = -4; legLOy = 5; legLDh = 6;
      legROx = 6;  legROy = 4; legRDw = 14; legRDh = 7;
      tailOx = -5; tailOy = 9; tailDh = 5;
      torsoOx = -2; torsoOy = 13; torsoDh = 13;
      headOx = 1; headOy = 17;
    } else if (this.state === 'jump') {
      legLOx = -2; legLOy = -2;
      legROx = 2;  legROy = -4; legRDh = 9;
      tailOx = -1; tailOy = 1;
      torsoOx = 1; headOx = 1;
    } else if (this.state === 'double_jump') {
      legLOx = -2; legLOy = -5; legLDh = 9;
      legROx = 2;  legROy = -6; legRDh = 9;
      tailOx = -2; tailOy = -2;
      torsoOx = 2; torsoOy = -2;
      headOx = 3;  headOy = -2;
      emBoost = 1.4;
    } else if (this.state === 'fall' || this.state === 'plunge') {
      legLOx = -2; legROx = 2;
      tailOx = -2; tailOy = -2;
      torsoOy = -1; headOy = -1;
    } else if (this.state === 'land') {
      const sq = this.hardLand ? 4 : 2;
      legLOy = sq; legLDh = 11 - sq;
      legROy = sq; legRDh = 11 - sq;
      tailOy = sq; torsoOy = sq; headOy = sq + 1;
    } else if (this.state === 'wall_slide') {
      legLOx = 2; legLOy = -2;
      legROx = 3; legROy = -4; legRDh = 9;
      tailOx = -2;
      torsoOx = -1; headOx = -1;
    } else if (this.state === 'climb') {
      const cs = Math.abs(this.vy) > 5 ? Math.round(Math.sin(this.animTime * 11) * 3) : 0;
      legLOy = -Math.max(0, cs);
      legROy = -Math.max(0, -cs);
      torsoOy = Math.round(Math.abs(cs) * -0.5);
      headOy = torsoOy;
    } else if (this.state === 'dash') {
      legLOx = -4; legROx = 4;
      tailOx = -4; tailOy = 2;
      torsoOx = 3; torsoOy = 3;
      headOx = 5;  headOy = 3;
      emBoost = 1.45;
    } else if (this.state.startsWith('slash')) {
      legLOx = -2; legROx = 4;
      tailOx = -2;
      torsoOx = 3; torsoOy = 1;
      headOx = 4;  headOy = 1;
      emBoost = 1.35;
    } else if (this.state === 'hack') {
      headOx = 2; headOy = 1;
      torsoOx = 1;
      emBoost = 1.65;
    }

    const tint = [1, 1, 1, 1];
    this.pushSlice(engine, x0, y0, PARTS.leftLeg,    flipX, legLOx, legLOy, legLDw, legLDh, tint, 0, emBoost);
    this.pushSlice(engine, x0, y0, PARTS.rightLeg,   flipX, legROx, legROy, legRDw, legRDh, tint, 0, emBoost);
    this.pushSlice(engine, x0, y0, PARTS.coatTail,   flipX, tailOx, tailOy, PARTS.coatTail.sw, tailDh, tint, 0, emBoost);
    this.pushSlice(engine, x0, y0, PARTS.upperTorso, flipX, torsoOx, torsoOy, PARTS.upperTorso.sw, torsoDh, tint, 0, emBoost);
    this.pushSlice(engine, x0, y0, PARTS.headHood,   flipX, headOx, headOy, PARTS.headHood.sw, PARTS.headHood.sh, tint, 0, emBoost);
  }

  drawSlashEffects(batch) {
    if (this.slashTimer <= 0) return;
    const px = Math.round(this.x);
    const py = Math.round(this.y);
    const dir = this.facing;
    const progress = 1 - this.slashTimer / this.slashDuration;

    if (this.plungeActive) {
      batch.pushQuad(px - 2, py - 14, 4, 20, SLASH_CYAN, SLASH_EMISSIVE_CYAN);
      batch.pushQuad(px - 6, py - 16, 12, 3, SLASH_CYAN, SLASH_EMISSIVE_CYAN);
      return;
    }

    if (this.comboStep === 2) {
      // Upward magenta-cyan backhand crescent arc
      const sx = px + dir * (12 + Math.round(progress * 8));
      const sy = py - 38;
      for (let i = 0; i < 20; i++) {
        const angle = 1.25 - (i / 19) * 2.5;
        const arcX = sx + dir * Math.round(Math.cos(angle) * 18);
        const arcY = sy + 12 + Math.round(Math.sin(angle) * 18);
        batch.pushQuad(arcX, arcY, 4, 2, SLASH_MAGENTA, SLASH_EMISSIVE_MAG);
      }
      return;
    }

    // Combo 1 & Combo 3 finisher
    const rx = this.comboStep === 3 ? 24 : 17;
    const ry = this.comboStep === 3 ? 21 : 17;
    const sx = px + dir * (12 + Math.round(progress * 9));
    const sy = py - 40;
    for (let i = 0; i < 22; i++) {
      const angle = -1.25 + (i / 21) * 2.5;
      const arcX = sx + dir * Math.round(Math.cos(angle) * rx);
      const arcY = sy + 13 + Math.round(Math.sin(angle) * ry);
      batch.pushQuad(arcX, arcY, this.comboStep === 3 ? 5 : 4, 2, SLASH_CYAN, SLASH_EMISSIVE_CYAN);
    }
  }
}
