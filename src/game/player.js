import { hex } from '../engine/webgl.js';

const CLOAK_OUTLINE = hex('#070c12');
const CLOAK_DARK = hex('#141c24');
const CLOAK_MID = hex('#1f2d3a');
const CLOAK_RIM = hex('#345066');
const HOOD_HI = hex('#426680');
const VISOR_CORE = hex('#c4ffff');
const VISOR_EMISSIVE = [0.28, 0.98, 1.0];
const COLLAR_GREEN = hex('#40f59b');
const COLLAR_EMISSIVE = [0.14, 0.72, 0.42];
const EMBLEM_CYAN = hex('#28f0ff');
const EMBLEM_EMISSIVE = [0.18, 0.85, 0.95];
const SATCHEL_COL = hex('#5c4033');
const SKIN_HAND = hex('#c9997c');
const SLASH_CYAN = hex('#d4ffff');
const SLASH_EMISSIVE_CYAN = [0.35, 1.0, 1.0];
const SLASH_MAGENTA = hex('#ffb0dc');
const SLASH_EMISSIVE_MAG = [1.0, 0.30, 0.68];

export class CyberPlayer {
  constructor(x, y, audio, particles) {
    this.x = x;
    this.y = y; // bottom center (feet)
    this.vx = 0;
    this.vy = 0;
    this.w = 10;
    this.h = 28;
    this.facing = 1;

    this.onGround = false;
    this.onMetal = false;
    this.onLadder = false;
    this.wallSlideDir = 0; // -1 left wall, 1 right wall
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

    // 5-node Verlet trailing cloak physics
    this.cloakNodes = [];
    for (let i = 0; i < 5; i++) {
      this.cloakNodes.push({ x: x - i * 2, y: y - 20 + i * 2.6 });
    }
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
        this.particles.spawnHackBits(this.x + this.facing * 6, this.y - 22, this.hackTargetX, this.y - 26);
      }
    }

    const moveDir = this.wallJumpLock > 0 ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Skid detection on rapid horizontal direction reversal
    if (this.onGround && this.dashTimer <= 0 && this.slideTimer <= 0 && moveDir !== 0 && moveDir !== this.facing && Math.abs(this.vx) > 65) {
      this.skidTimer = 0.12;
      this.particles.spawnSplash(this.x, this.y, 3);
    }

    if (moveDir !== 0 && this.dashTimer <= 0 && this.slideTimer <= 0) {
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
      this.doubleJumpAvailable = true;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
    }

    // Ladder detection
    const lad = level.ladder;
    const touchingLadder = this.rectOverlap(
      this.x - 4, this.y - this.h, 8, this.h,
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

    // Crouch state (holding down while grounded and not sliding/on ladder)
    this.crouching = this.onGround && !this.onLadder && input.down && this.slideTimer <= 0 && this.dashTimer <= 0;

    // Cyber-slide (crouch + Shift or Space) vs Standing Cyber-dash (Shift)
    if ((input.dashPressed || (this.crouching && input.jumpPressed)) && this.dashCooldown <= 0 && this.slideTimer <= 0 && this.dashTimer <= 0) {
      if (this.crouching) {
        this.slideTimer = 0.26;
        this.dashCooldown = 0.38;
        this.jumpBuffer = 0;
        this.vx = this.facing * 245;
        this.vy = 0;
        this.audio.playDash(true);
        this.particles.spawnSplash(this.x, this.y, 6);
        this.particles.spawnSparks(this.x, this.y - 4, -this.facing, 6, 'cyan');
      } else {
        this.onLadder = false;
        this.plungeActive = false;
        this.dashTimer = 0.14;
        this.dashCooldown = 0.42;
        this.afterimageTimer = 0;
        this.vy = 0;
        this.vx = this.facing * 275;
        this.audio.playDash(false);
        this.particles.spawnSparks(this.x, this.y - 14, -this.facing, 7, 'cyan');
      }
    }

    // Plunge Dive (S + J in mid-air) OR 3-Hit Melee Combo (J)
    if (input.slashPressed && this.slashCooldown <= 0 && !this.onLadder) {
      if (!this.onGround && input.down && !this.plungeActive) {
        this.plungeActive = true;
        this.dashTimer = 0;
        this.vy = 320;
        this.vx *= 0.25;
        this.slashDuration = 0.25;
        this.slashTimer = 0.25;
        this.slashCooldown = 0.25;
        this.audio.playSlash(2);
      } else {
        this.comboStep = (this.comboStep % 3) + 1;
        this.comboWindow = 0.42;
        this.slashDuration = this.comboStep === 3 ? 0.18 : 0.14;
        this.slashTimer = this.slashDuration;
        this.slashCooldown = this.comboStep === 3 ? 0.28 : 0.17;
        this.shakeTimer = this.comboStep === 3 ? 0.12 : 0.06;
        this.vx += this.facing * (this.comboStep === 3 ? 80 : 42);
        this.audio.playSlash(this.comboStep);
        const pal = this.comboStep === 2 ? 'magenta' : 'cyan';
        this.particles.spawnSparks(this.x + this.facing * 16, this.y - 16, this.facing, this.comboStep === 3 ? 14 : 9, pal);
      }
    }

    // Update hitbox height dynamically for crouch/slide
    this.h = this.crouching || this.slideTimer > 0 ? 18 : 28;

    // Movement branch
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.particles.spawnAfterimage(this.x - 6, this.y - 30, this.facing, 12, 28);
        this.afterimageTimer = 0.032;
      }
    } else if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.vx *= Math.pow(0.25, dt * 2.5);
      this.vy += 680 * dt;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.particles.spawnAfterimage(this.x - 7, this.y - 18, this.facing, 14, 16);
        this.particles.spawnSplash(this.x, this.y, 2);
        this.afterimageTimer = 0.045;
      }
    } else if (this.onLadder) {
      const climbDir = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      this.vy = climbDir * 84;
      this.vx = moveDir * 48;
      if (moveDir === 0) {
        const ladCenter = lad.x + lad.w * 0.5;
        this.x += (ladCenter - this.x) * Math.min(1, dt * 12);
      }
      if (this.jumpBuffer > 0) {
        this.onLadder = false;
        this.vy = -218;
        this.jumpBuffer = 0;
        this.doubleJumpAvailable = true;
        this.audio.playJump(false);
      }
    } else {
      const maxSpeed = this.crouching ? 0 : 114;
      const accel = this.onGround ? 940 : 660;
      const decel = this.onGround ? 1150 : 420;
      if (moveDir !== 0 && !this.crouching) {
        this.vx += moveDir * accel * dt;
        if (Math.abs(this.vx) > maxSpeed) {
          this.vx = Math.sign(this.vx) * maxSpeed;
        }
      } else {
        const drop = decel * dt;
        if (Math.abs(this.vx) <= drop) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * drop;
      }

      // Gravity (capped softly during wall-slide)
      if (!this.plungeActive) {
        this.vy += 680 * dt;
        if (this.wallSlideDir !== 0 && this.vy > 44) {
          this.vy = 44;
          if (Math.random() < 0.28) {
            this.particles.spawnSparks(this.x + this.wallSlideDir * 5, this.y - 14, -this.wallSlideDir, 1, 'amber');
          }
        } else if (this.vy > 315) {
          this.vy = 315;
        }
      }

      // Jump execution: Ground/Coyote -> Wall Kick -> Air Double Jump
      if (this.jumpBuffer > 0) {
        if (this.coyoteTimer > 0) {
          this.vy = -238;
          this.onGround = false;
          this.coyoteTimer = 0;
          this.jumpBuffer = 0;
          this.audio.playJump(false);
          this.particles.spawnSplash(this.x, this.y, 4);
        } else if (this.wallSlideDir !== 0) {
          this.vx = -this.wallSlideDir * 170;
          this.vy = -224;
          this.facing = -this.wallSlideDir;
          this.wallJumpLock = 0.12;
          this.wallSlideDir = 0;
          this.jumpBuffer = 0;
          this.doubleJumpAvailable = true;
          this.audio.playWallKick();
          this.particles.spawnSparks(this.x, this.y - 14, this.facing, 6, 'cyan');
        } else if (this.doubleJumpAvailable) {
          this.doubleJumpAvailable = false;
          this.doubleJumpAnimTimer = 0.24;
          this.plungeActive = false;
          this.vy = -218;
          this.jumpBuffer = 0;
          this.audio.playJump(true);
          this.particles.spawnThrusterRing(this.x, this.y - 2);
        }
      }

      // Variable jump height cut
      if (!input.jumpHeld && this.vy < -65 && this.doubleJumpAnimTimer <= 0) {
        this.vy *= 0.58;
      }
    }

    // Move & collide X + detect wall-slide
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
        // Also stick to wall if holding direction flush against it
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
        if (prevY <= s.y + 3 && this.y >= s.y && this.x + this.w * 0.5 > s.x && this.x - this.w * 0.5 < s.x + s.w) {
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
        this.shakeTimer = 0.12;
        this.audio.playPlungeSlam();
        this.particles.spawnShockwave(this.x, this.y);
      } else {
        this.hardLand = preLandingVy > 220;
        this.landTimer = this.hardLand ? 0.12 : 0.08;
        this.audio.playLand(this.hardLand);
        this.particles.spawnSplash(this.x, this.y, this.hardLand ? 6 : 3);
      }
    }

    if (this.onGround && Math.abs(this.vx) > 25 && this.slideTimer <= 0) {
      this.stepAccum += Math.abs(this.vx) * dt;
      if (this.stepAccum >= 26) {
        this.stepAccum = 0;
        this.audio.playStep(this.onMetal);
      }
    } else {
      this.stepAccum = 18;
    }

    // Resolve active animation state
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

    // Update 5-node Verlet cloak physics
    const cloakAnchorY = this.crouching || this.slideTimer > 0 ? this.y - 13 : this.y - 20;
    const anchorX = this.x - this.facing * 2;
    this.cloakNodes[0].x = anchorX;
    this.cloakNodes[0].y = cloakAnchorY;
    for (let i = 1; i < this.cloakNodes.length; i++) {
      const prev = this.cloakNodes[i - 1];
      const cur = this.cloakNodes[i];
      const windX = -this.facing * (
        this.state === 'run' ? 2.5 :
        this.state === 'dash' || this.state === 'slide' ? 4.8 :
        this.state === 'skid' ? -1.8 : 0.85
      );
      const liftY = this.vy > 80 ? -1.4 : this.vy < -80 ? 3.8 : 2.6;
      const wave = Math.sin(this.animTime * 6.5 - i * 1.0) * 0.45;
      cur.x += (prev.x + windX - cur.x) * Math.min(1, dt * 16);
      cur.y += (prev.y + liftY + wave - cur.y) * Math.min(1, dt * 16);
    }
  }

  drawOpaque(batch, camX) {
    const px = Math.round(this.x - camX);
    const py = Math.round(this.y);
    const dir = this.facing;

    const runPhase = (this.animTime * 12.5) % (Math.PI * 2);
    const isLow = this.state === 'crouch' || this.state === 'slide';
    const squash = this.state === 'land' ? (this.hardLand ? 3 : 2) : isLow ? 7 : 0;
    const bob =
      this.state === 'run'
        ? Math.round(Math.abs(Math.sin(runPhase)) * -2)
        : this.state === 'idle'
        ? (Math.sin(this.animTime * 2.4) > 0.35 ? -1 : 0)
        : squash;

    const lean =
      this.state === 'run' || this.state === 'dash' ? dir * 2 :
      this.state === 'slide' ? dir * 3 :
      this.state === 'skid' ? -dir * 2 : 0;

    // 1. 5-node trailing simulated cloak behind body
    for (let i = 1; i < this.cloakNodes.length; i++) {
      const n = this.cloakNodes[i];
      const w = 5 + i;
      const ny = Math.min(py - 2, Math.round(n.y));
      batch.pushQuad(Math.round(n.x - camX - w * 0.5), ny, w, 4, i % 2 ? CLOAK_DARK : CLOAK_MID);
      batch.pushQuad(Math.round(n.x - camX - dir * (w * 0.5)), ny, 1, 3, CLOAK_RIM);
    }

    // 2. Articulated legs & boots
    if (this.state === 'slide') {
      // Extended forward cyber-slide leg & tucked trailing knee
      batch.pushQuad(px + (dir > 0 ? 1 : -9), py - 4, 9, 3, CLOAK_MID);
      batch.pushQuad(px + (dir > 0 ? 8 : -10), py - 3, 3, 3, HOOD_HI);
      batch.pushQuad(px - dir * 5, py - 6, 4, 5, CLOAK_DARK);
    } else if (this.state === 'crouch') {
      batch.pushQuad(px - 4, py - 6, 4, 6, CLOAK_DARK);
      batch.pushQuad(px + 1, py - 6, 4, 6, CLOAK_MID);
    } else if (this.state === 'run') {
      const stride = Math.round(Math.sin(runPhase) * 4);
      batch.pushQuad(px - stride - 1, py - 9 + bob, 3, 7, CLOAK_DARK);
      batch.pushQuad(px - stride - 1, py - 2, 4, 2, CLOAK_RIM);
      batch.pushQuad(px + stride - 1, py - 9 + bob, 3, 7, CLOAK_MID);
      batch.pushQuad(px + stride - 1, py - 2, 4, 2, HOOD_HI);
    } else if (this.state === 'double_jump') {
      // Tucked airborne knee spin
      batch.pushQuad(px - 4, py - 12, 4, 5, CLOAK_MID);
      batch.pushQuad(px + 1, py - 11, 4, 5, CLOAK_DARK);
    } else if (this.state === 'jump' || this.state === 'fall' || this.state === 'plunge') {
      batch.pushQuad(px - 3, py - 10, 3, 7, CLOAK_DARK);
      batch.pushQuad(px + 1, py - 8, 3, 6, CLOAK_MID);
    } else if (this.state === 'wall_slide') {
      const wDir = this.wallSlideDir || dir;
      batch.pushQuad(px - 3, py - 10, 3, 7, CLOAK_DARK);
      batch.pushQuad(px + wDir * 2, py - 8, 3, 6, HOOD_HI);
    } else if (this.state === 'climb') {
      const climbStep = Math.round(Math.sin(this.animTime * 10) * 2);
      batch.pushQuad(px - 4, py - 10 + climbStep, 3, 8, CLOAK_DARK);
      batch.pushQuad(px + 1, py - 10 - climbStep, 3, 8, CLOAK_MID);
    } else {
      batch.pushQuad(px - 4, py - 9 + Math.min(2, squash), 3, 9 - Math.min(2, squash), CLOAK_DARK);
      batch.pushQuad(px + 1, py - 9 + Math.min(2, squash), 3, 9 - Math.min(2, squash), CLOAK_MID);
    }

    // 3. Torso techwear trenchcoat & satchel
    const torsoY = py - 21 + bob;
    const torsoX = px + lean;
    batch.pushQuad(torsoX - 6, torsoY, 12, 12 - Math.floor(squash * 0.4), CLOAK_OUTLINE);
    batch.pushQuad(torsoX - 5, torsoY, 10, 12 - Math.floor(squash * 0.4), CLOAK_MID);
    // Coat split & front highlight rim
    batch.pushQuad(torsoX + (dir > 0 ? 4 : -5), torsoY + 1, 1, 10 - Math.floor(squash * 0.4), CLOAK_RIM);
    batch.pushQuad(torsoX - dir * 5 - 1, torsoY + 4, 3, 5, SATCHEL_COL);
    // Tiny glowing cyan shoulder/sleeve emblem matching anchor_locked.jpg
    batch.pushQuad(torsoX - dir * 3, torsoY + 3, 2, 2, EMBLEM_CYAN, EMBLEM_EMISSIVE);

    // 4. Arm & gloved hand (poses per action)
    if (this.state === 'hack') {
      // Raised arm reaching toward terminal
      batch.pushQuad(torsoX + dir * 4, torsoY + 1, 5, 3, CLOAK_MID);
      batch.pushQuad(torsoX + dir * 8, torsoY + 1, 2, 2, SKIN_HAND);
    } else if (this.state === 'wall_slide') {
      const wDir = this.wallSlideDir || dir;
      batch.pushQuad(torsoX + wDir * 4, torsoY - 3, 3, 6, CLOAK_RIM);
    } else {
      const armSwing = this.state === 'run' ? Math.round(-Math.sin(runPhase) * 3) : 0;
      batch.pushQuad(torsoX + dir * 2 + armSwing, torsoY + 3, 3, 5, CLOAK_DARK);
      batch.pushQuad(torsoX + dir * 2 + armSwing, torsoY + 7, 2, 2, SKIN_HAND);
    }

    // 5. Vibrant green cyber collar rim
    batch.pushQuad(torsoX - 4, torsoY - 1, 8, 2, COLLAR_GREEN, COLLAR_EMISSIVE);

    // 6. Sculpted draped cyber-hood & twin-pixel glowing cyan visor
    const headY = torsoY - 9;
    batch.pushQuad(torsoX - 5, headY + 2, 10, 8, CLOAK_OUTLINE);
    batch.pushQuad(torsoX - 4, headY + 1, 8, 8, CLOAK_MID);
    batch.pushQuad(torsoX - 3, headY, 5, 2, HOOD_HI); // curved top hood crown
    batch.pushQuad(torsoX - dir * 5 - (dir > 0 ? 1 : 0), headY + 2, 3, 5, CLOAK_DARK); // trailing draped hood peak
    batch.pushQuad(torsoX + (dir > 0 ? -1 : -4), headY + 3, 5, 5, CLOAK_OUTLINE); // deep hood face shadow
    // Two crisp glowing cyan visor pixels matching anchor_locked.jpg
    const eyeBaseX = torsoX + (dir > 0 ? 0 : -4);
    batch.pushQuad(eyeBaseX, headY + 4, 2, 2, VISOR_CORE, VISOR_EMISSIVE);
    batch.pushQuad(eyeBaseX + 3, headY + 4, 1, 2, VISOR_CORE, VISOR_EMISSIVE);

    // 7. 3-Hit Combo Crescent Arcs & Plunge Energy Spear
    if (this.slashTimer > 0) {
      const progress = 1 - this.slashTimer / this.slashDuration;
      if (this.plungeActive) {
        // Vertical downward cyan energy spear
        batch.pushQuad(px - 2, py - 8, 4, 14, SLASH_CYAN, SLASH_EMISSIVE_CYAN);
        batch.pushQuad(px - 4, py - 12, 8, 3, SLASH_CYAN, SLASH_EMISSIVE_CYAN);
      } else if (this.comboStep === 2) {
        // Upward magenta-cyan dual-tone backhand arc
        const sx = px + dir * (10 + Math.round(progress * 7));
        const sy = py - 24;
        for (let i = 0; i < 16; i++) {
          const angle = 1.15 - (i / 15) * 2.3;
          const arcX = sx + dir * Math.round(Math.cos(angle) * 12);
          const arcY = sy + 7 + Math.round(Math.sin(angle) * 12);
          batch.pushQuad(arcX, arcY, 3, 2, SLASH_MAGENTA, SLASH_EMISSIVE_MAG);
        }
      } else {
        // Combo 1 & Combo 3 (finisher is wider & thicker)
        const radiusX = this.comboStep === 3 ? 15 : 11;
        const radiusY = this.comboStep === 3 ? 13 : 11;
        const sx = px + dir * (10 + Math.round(progress * 8));
        const sy = py - 24;
        for (let i = 0; i < 18; i++) {
          const angle = -1.2 + (i / 17) * 2.4;
          const arcX = sx + dir * Math.round(Math.cos(angle) * radiusX);
          const arcY = sy + 8 + Math.round(Math.sin(angle) * radiusY);
          batch.pushQuad(arcX, arcY, this.comboStep === 3 ? 4 : 3, 2, SLASH_CYAN, SLASH_EMISSIVE_CYAN);
        }
      }
    }
  }
}
