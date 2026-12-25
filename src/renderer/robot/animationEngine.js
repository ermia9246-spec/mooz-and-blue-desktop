/**
 * Animation Engine: procedural tweened clips for idle breathing, random blinking,
 * cursor tracking (eye offset + head yaw/pitch), walking across the desktop,
 * dancing, jumping, sleeping, dragging dangle, and click reactions.
 */

export const DANCE_STYLES = Object.freeze([
  { id: 'bounce', name: 'Bounce', fa: 'جهشی' },
  { id: 'twist', name: 'Twist', fa: 'پیچشی' },
  { id: 'robot', name: 'Robot', fa: 'رباتی' },
  { id: 'moonwalk', name: 'Moonwalk', fa: 'مون‌واک' },
  { id: 'disco', name: 'Disco', fa: 'دیسکو' },
  { id: 'hiphop', name: 'Hip-Hop', fa: 'هیپ‌هاپ' },
  { id: 'headbang', name: 'Headbang', fa: 'هدبنگ' },
  { id: 'wobble', name: 'Wobble', fa: 'لرزشی' },
  { id: 'spinDance', name: 'Spin Dance', fa: 'چرخشی' },
  { id: 'waveDance', name: 'Wave', fa: 'موجی' },
  { id: 'shuffle', name: 'Shuffle', fa: 'شافل' },
  { id: 'salsa', name: 'Salsa', fa: 'سالسا' },
  { id: 'jumpJack', name: 'Jump Jack', fa: 'پروانه' },
  { id: 'waltz', name: 'Waltz', fa: 'والس' },
  { id: 'march', name: 'March', fa: 'رژه' },
  { id: 'groovy', name: 'Groovy', fa: 'گرووی' },
  { id: 'zigzag', name: 'Zigzag', fa: 'زیگزاگ' },
  { id: 'hopSpin', name: 'Hop & Spin', fa: 'پرش و چرخش' },
  { id: 'pendulum', name: 'Pendulum', fa: 'پاندولی' },
  { id: 'party', name: 'Party', fa: 'پارتی' },
]);

export class AnimationEngine {
  constructor({ robotEngine, emotionEngine, energyManager = null, onMoveDelta = null, onStateChange = null }) {
    this.robot = robotEngine;
    this.energy = energyManager;
    this.chargeStartedAt = 0;
    this.emotion = emotionEngine;
    this.onMoveDelta = onMoveDelta;
    this.onStateChange = onStateChange;

    this.state = 'idle'; // 'idle' | 'walk' | 'dance' | 'jump' | 'sleep' | 'drag' | 'react'
    this.elapsed = 0;
    this.stateTime = 0;
    this.stateDuration = 0;

    // Cursor look target
    this.targetLookX = 0;
    this.targetLookY = 0;
    this.lookX = 0;
    this.lookY = 0;

    // Blinking
    this.blinkTimer = 0;
    this.nextBlinkIn = 2.4 + Math.random() * 3.0;
    this.blinkProgress = 0;

    // Walk state
    this.walkDirection = 1; // 1 = right, -1 = left
    this.walkAccum = 0;
    this.walkEnabled = true;
    this.nextAutoWalkIn = 18 + Math.random() * 20;

    // Sleep idle tracking
    this.lastActivityAt = Date.now();
    this.sleepTimeoutMs = 5 * 60 * 1000;

    // Talking mouth animation
    this.talkLevel = 0;
    this.isTalking = false;

    // 20 dance styles
    this.danceStyleIndex = 0;
  }

  markActivity(healAmount = 4) {
    this.lastActivityAt = Date.now();
    if (this.energy && healAmount > 0 && !this.energy.isSick()) {
      this.energy.markInteraction(healAmount);
    }
    if (this.state === 'sleep') {
      this.setState('idle');
      this.emotion.setEmotion('curious', 2500);
    }
  }

  triggerHeal() {
    if (this.energy) this.energy.care(100);
    this.lastActivityAt = Date.now();
    this.setState('wave', 2.0);
    this.emotion.setEmotion('love', 5000);
  }

  triggerSick() {
    this.setState('sick', 0);
    this.emotion.setEmotion('sad');
  }

  setLookTarget(relX, relY) {
    this.targetLookX = Math.max(-1, Math.min(1, Number(relX) || 0));
    this.targetLookY = Math.max(-1, Math.min(1, Number(relY) || 0));
  }

  setWalkEnabled(enabled) {
    this.walkEnabled = Boolean(enabled);
    if (!this.walkEnabled && this.state === 'walk') {
      this.setState('idle');
    }
  }

  setSleepTimeoutMinutes(minutes) {
    const m = Number(minutes);
    this.sleepTimeoutMs = m > 0 ? m * 60 * 1000 : 0;
  }

  setTalking(talking) {
    this.isTalking = Boolean(talking);
  }

  triggerCharge() {
    this.setState('charge', 0);
    this.robot.setBoard(true);
  }

  setState(nextState, duration = 0) {
    if (this.state === 'charge' && nextState !== 'charge') {
      this.robot.setBoard(false);
    }
    this.state = nextState;
    this.stateTime = 0;
    this.stateDuration = duration;

    if (nextState === 'sleep') {
      this.emotion.setEmotion('sleepy');
    } else if (nextState === 'dance') {
      this.emotion.setEmotion('happy', (duration || 5.0) * 1000);
    } else if (nextState === 'jump') {
      this.emotion.setEmotion('surprised', 1400);
    } else if (nextState === 'react') {
      this.emotion.setEmotion('surprised', 1800);
    }

    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.state);
    }
  }

  triggerClickReaction() {
    this.markActivity();
    this.setState('react', 0.9);
  }

  triggerDance(duration = 5.5, styleIndex = null) {
    this.markActivity();
    if (Number.isInteger(styleIndex) && styleIndex >= 1 && styleIndex <= DANCE_STYLES.length) {
      this.danceStyleIndex = styleIndex - 1;
    } else {
      let next = Math.floor(Math.random() * DANCE_STYLES.length);
      if (next === this.danceStyleIndex) next = (next + 1) % DANCE_STYLES.length;
      this.danceStyleIndex = next;
    }
    this.setState('dance', duration);
    return DANCE_STYLES[this.danceStyleIndex];
  }

  getCurrentDanceStyle() {
    return DANCE_STYLES[this.danceStyleIndex] || DANCE_STYLES[0];
  }

  triggerJump() {
    this.markActivity();
    this.setState('jump', 0.72);
  }

  triggerWalk(duration = 4.0, direction = null) {
    this.markActivity();
    if (direction === 1 || direction === -1) this.walkDirection = direction;
    this.setState('walk', duration);
  }

  triggerSleep() {
    this.setState('sleep', 0);
  }

  triggerSpin() {
    this.markActivity();
    this.setState('spin', 1.15);
    this.emotion.setEmotion('happy', 2500);
  }

  triggerWave() {
    this.markActivity();
    this.setState('wave', 1.6);
    this.emotion.setEmotion('happy', 2500);
  }

  triggerPeekaboo() {
    this.markActivity();
    this.setState('peekaboo', 1.8);
    this.emotion.setEmotion('surprised', 2400);
  }

  triggerSneeze() {
    this.markActivity();
    this.setState('sneeze', 1.2);
    this.emotion.setEmotion('surprised', 2000);
  }

  triggerEat() {
    this.markActivity();
    if (this.energy) this.energy.energy = 100;
    this.setState('eat', 2.4);
    this.emotion.setEmotion('love', 3500);
  }

  triggerChase(duration = 7.0) {
    this.markActivity();
    this.setState('chase', duration);
    this.emotion.setEmotion('curious', duration * 1000);
  }

  setDragging(dragging) {
    if (dragging) {
      this.markActivity();
      this.setState('drag', 0);
      this.emotion.setEmotion('surprised');
    } else if (this.state === 'drag') {
      this.setState('idle');
      this.emotion.setEmotion('curious', 2000);
    }
  }

  flipWalkDirection() {
    this.walkDirection *= -1;
  }

  update(dt) {
    const safeDt = Math.min(0.1, Math.max(0.001, dt));
    this.elapsed += safeDt;
    this.stateTime += safeDt;

    // Auto emotion decay
    this.emotion.update();

    // Smooth look interpolation
    const lookLerp = Math.min(1, safeDt * 10);
    this.lookX += (this.targetLookX - this.lookX) * lookLerp;
    this.lookY += (this.targetLookY - this.lookY) * lookLerp;

    // Blinking
    if (this.state !== 'sleep') {
      this.blinkTimer += safeDt;
      if (this.blinkTimer >= this.nextBlinkIn) {
        const bp = (this.blinkTimer - this.nextBlinkIn) / 0.16;
        if (bp <= 0.5) this.blinkProgress = bp * 2;
        else if (bp <= 1.0) this.blinkProgress = (1 - bp) * 2;
        else {
          this.blinkProgress = 0;
          this.blinkTimer = 0;
          this.nextBlinkIn = 2.2 + Math.random() * 4.0;
        }
      }
    } else {
      this.blinkProgress = 1;
    }

    // Talking mouth envelope
    if (this.isTalking) {
      this.talkLevel = 0.45 + 0.5 * Math.abs(Math.sin(this.elapsed * 16));
    } else {
      this.talkLevel = Math.max(0, this.talkLevel - safeDt * 6);
    }

    // Energy drain / low battery -> hover charging board, plus health/loneliness check
    if (this.energy) {
      this.energy.updateHealth(safeDt);
      if (this.state === 'charge') {
        if (this.energy.charge(safeDt)) {
          this.setState('idle');
          this.emotion.setEmotion('happy', 4000);
          this.markActivity(0);
        }
      } else {
        const mult = this.state === 'dance' || this.state === 'walk' || this.state === 'jump' ? 2.5 : this.state === 'sleep' ? 0.3 : 1;
        this.energy.drain(safeDt, mult);
        if (this.energy.isLow() && this.state !== 'drag') this.triggerCharge();
        else if (this.energy.isSick() && this.state === 'idle') this.triggerSick();
      }
    }
    const boardArrival = this.robot.updateBoard ? this.robot.updateBoard(safeDt) : 0;

    // Auto-sleep check
    if (
      this.sleepTimeoutMs > 0 &&
      this.state === 'idle' &&
      Date.now() - this.lastActivityAt > this.sleepTimeoutMs
    ) {
      this.triggerSleep();
    }

    // Auto-walk patrol occasionally when enabled and idle
    if (this.walkEnabled && this.state === 'idle') {
      this.nextAutoWalkIn -= safeDt;
      if (this.nextAutoWalkIn <= 0) {
        this.walkDirection = Math.random() > 0.5 ? 1 : -1;
        this.triggerWalk(3.0 + Math.random() * 2.5, this.walkDirection);
        this.nextAutoWalkIn = 22 + Math.random() * 26;
      }
    }

    // Reset default joint targets
    let bodyY = 0;
    let bodyRotZ = 0;
    let bodyRotY = 0;
    let headRotX = -this.lookY * 0.20;
    let headRotY = this.lookX * 0.34;
    let headRotZ = 0;
    let headY = 0.62;
    let leftLegX = 0;
    let rightLegX = 0;
    let shadowScale = 1.0;

    switch (this.state) {
      case 'idle': {
        const breathe = Math.sin(this.elapsed * 2.2);
        headY = 0.62 + breathe * 0.028;
        headRotZ = Math.sin(this.elapsed * 1.1) * 0.035;
        bodyY = Math.max(0, breathe) * 0.012;
        break;
      }

      case 'walk': {
        const phase = this.stateTime * 9.0;
        const swing = Math.sin(phase) * 0.42;
        leftLegX = swing;
        rightLegX = -swing;
        bodyY = Math.abs(Math.cos(phase)) * 0.055;
        bodyRotY = this.walkDirection * 0.32;
        bodyRotZ = Math.sin(phase) * 0.05;
        headRotZ = -Math.sin(phase) * 0.04;
        headRotY = this.walkDirection * 0.14 + this.lookX * 0.12;
        shadowScale = 1 - bodyY * 0.6;

        // Move window horizontally via throttled accumulator
        if (typeof this.onMoveDelta === 'function') {
          this.walkAccum += this.walkDirection * 58 * safeDt;
          if (Math.abs(this.walkAccum) >= 2) {
            const dx = Math.trunc(this.walkAccum);
            this.walkAccum -= dx;
            this.onMoveDelta(dx, 0);
          }
        }
        if (this.stateDuration > 0 && this.stateTime >= this.stateDuration) {
          this.setState('idle');
        }
        break;
      }

      case 'dance': {
        const t = this.stateTime;
        const beat = t * 7.8;
        const styleId = (DANCE_STYLES[this.danceStyleIndex] || DANCE_STYLES[0]).id;
        switch (styleId) {
          case 'bounce':
            bodyY = Math.abs(Math.sin(beat)) * 0.24;
            bodyRotZ = Math.sin(beat * 0.5) * 0.14;
            headRotX = Math.sin(beat) * 0.12;
            leftLegX = Math.sin(beat) * 0.28;
            rightLegX = Math.sin(beat) * 0.28;
            break;
          case 'twist':
            bodyRotY = Math.sin(beat * 0.9) * 0.65;
            headRotY = -Math.sin(beat * 0.9) * 0.5;
            bodyY = Math.abs(Math.sin(beat * 0.9)) * 0.08;
            leftLegX = Math.sin(beat * 0.9) * 0.22;
            rightLegX = -Math.sin(beat * 0.9) * 0.22;
            break;
          case 'robot': {
            const step = Math.floor(t * 3.2);
            bodyRotZ = step % 2 === 0 ? 0.16 : -0.16;
            headRotY = ((step % 3) - 1) * 0.45;
            headRotZ = step % 2 === 0 ? -0.2 : 0.2;
            leftLegX = step % 2 === 0 ? 0.4 : -0.2;
            rightLegX = step % 2 === 0 ? -0.2 : 0.4;
            bodyY = (step % 2) * 0.06;
            break;
          }
          case 'moonwalk':
            leftLegX = Math.sin(beat * 0.8) * 0.52;
            rightLegX = -Math.sin(beat * 0.8) * 0.52;
            bodyRotY = -0.35;
            headRotX = 0.18;
            bodyY = Math.abs(Math.cos(beat * 0.8)) * 0.05;
            if (typeof this.onMoveDelta === 'function') {
              this.walkAccum += Math.cos(t * 1.4) * 52 * safeDt;
              if (Math.abs(this.walkAccum) >= 2) {
                const dx = Math.trunc(this.walkAccum);
                this.walkAccum -= dx;
                this.onMoveDelta(dx, 0);
              }
            }
            break;
          case 'disco':
            bodyRotZ = Math.sin(beat * 0.6) * 0.26;
            bodyRotY = Math.cos(beat * 0.6) * 0.42;
            headRotZ = Math.sin(beat * 0.6) * 0.28;
            bodyY = Math.abs(Math.sin(beat)) * 0.16;
            leftLegX = Math.sin(beat) * 0.35;
            rightLegX = -Math.sin(beat) * 0.35;
            break;
          case 'hiphop':
            bodyY = Math.pow(Math.abs(Math.sin(beat * 0.75)), 2) * 0.22;
            headRotX = Math.sin(beat * 1.5) * 0.28;
            bodyRotZ = Math.sin(beat * 0.38) * 0.2;
            leftLegX = Math.sin(beat * 0.75) * 0.4;
            rightLegX = -Math.sin(beat * 0.75) * 0.4;
            break;
          case 'headbang':
            headRotX = Math.sin(t * 14) * 0.42;
            bodyY = Math.abs(Math.sin(t * 14)) * 0.1;
            headRotZ = Math.sin(t * 7) * 0.12;
            leftLegX = 0.18;
            rightLegX = -0.18;
            break;
          case 'wobble':
            bodyRotZ = Math.sin(t * 12) * 0.28;
            headRotZ = -Math.sin(t * 12) * 0.32;
            headY = 0.62 + Math.sin(t * 24) * 0.04;
            break;
          case 'spinDance':
            bodyRotY = t * 4.2;
            bodyY = Math.abs(Math.sin(beat * 0.7)) * 0.16;
            headRotZ = Math.sin(beat * 0.7) * 0.18;
            leftLegX = Math.sin(beat) * 0.3;
            rightLegX = -Math.sin(beat) * 0.3;
            break;
          case 'waveDance':
            bodyRotZ = Math.sin(beat * 0.65) * 0.24;
            headRotZ = Math.sin(beat * 0.65 - 0.8) * 0.32;
            headY = 0.62 + Math.sin(beat * 0.65 - 1.2) * 0.08;
            bodyY = Math.sin(beat * 0.65) * 0.06 + 0.06;
            break;
          case 'shuffle':
            leftLegX = Math.sin(t * 13) * 0.5;
            rightLegX = -Math.sin(t * 13) * 0.5;
            bodyY = Math.abs(Math.sin(t * 13)) * 0.12;
            bodyRotZ = Math.sin(t * 6.5) * 0.14;
            break;
          case 'salsa':
            bodyRotY = Math.sin(beat * 0.75) * 0.52;
            bodyRotZ = Math.cos(beat * 0.75) * 0.18;
            headRotY = -Math.sin(beat * 0.75) * 0.25;
            leftLegX = Math.sin(beat * 1.5) * 0.3;
            rightLegX = -Math.sin(beat * 1.5) * 0.3;
            bodyY = Math.abs(Math.sin(beat * 1.5)) * 0.1;
            break;
          case 'jumpJack':
            bodyY = Math.abs(Math.sin(beat * 0.9)) * 0.38;
            leftLegX = Math.sin(beat * 0.9) * 0.48;
            rightLegX = Math.sin(beat * 0.9) * 0.48;
            headRotZ = Math.sin(beat * 0.45) * 0.18;
            break;
          case 'waltz':
            bodyRotY = Math.sin(t * 3.1) * 0.7;
            bodyRotZ = Math.sin(t * 3.1) * 0.14;
            bodyY = Math.abs(Math.sin(t * 4.6)) * 0.11;
            headRotX = Math.cos(t * 3.1) * 0.12;
            break;
          case 'march':
            leftLegX = Math.sin(t * 9.5) * 0.62;
            rightLegX = -Math.sin(t * 9.5) * 0.62;
            bodyY = Math.abs(Math.sin(t * 9.5)) * 0.12;
            headRotX = -0.1;
            bodyRotZ = Math.sin(t * 4.75) * 0.08;
            break;
          case 'groovy':
            bodyY = Math.abs(Math.sin(beat * 0.6)) * 0.14;
            bodyRotZ = Math.sin(beat * 0.3) * 0.22;
            bodyRotY = Math.sin(beat * 0.6) * 0.3;
            headRotZ = -Math.sin(beat * 0.3) * 0.28;
            headRotY = Math.sin(beat * 0.3) * 0.35;
            break;
          case 'zigzag':
            bodyRotZ = Math.sin(t * 9) * 0.22;
            bodyY = Math.abs(Math.sin(t * 9)) * 0.16;
            if (typeof this.onMoveDelta === 'function') {
              this.walkAccum += Math.sin(t * 3.5) * 80 * safeDt;
              if (Math.abs(this.walkAccum) >= 2) {
                const dx = Math.trunc(this.walkAccum);
                this.walkAccum -= dx;
                this.onMoveDelta(dx, 0);
              }
            }
            break;
          case 'hopSpin':
            bodyY = Math.abs(Math.sin(t * 6.5)) * 0.36;
            bodyRotY = Math.sin(t * 3.25) * Math.PI;
            leftLegX = Math.sin(t * 6.5) * 0.35;
            rightLegX = -Math.sin(t * 6.5) * 0.35;
            break;
          case 'pendulum':
            bodyRotZ = Math.sin(t * 4.8) * 0.34;
            headRotZ = -Math.sin(t * 4.8) * 0.22;
            leftLegX = Math.sin(t * 4.8) * 0.28;
            rightLegX = Math.sin(t * 4.8) * 0.28;
            bodyY = (1 - Math.cos(Math.sin(t * 4.8) * 0.34)) * 0.28;
            break;
          case 'party':
          default:
            bodyY = Math.abs(Math.sin(beat * 1.1)) * 0.26;
            bodyRotZ = Math.sin(beat * 0.55) * 0.24;
            bodyRotY = Math.sin(beat * 0.45) * 0.52;
            headRotZ = -Math.sin(beat * 0.55) * 0.26;
            headRotX = Math.sin(beat * 1.1) * 0.2;
            leftLegX = Math.sin(beat * 1.1) * 0.42;
            rightLegX = -Math.sin(beat * 1.1) * 0.42;
            break;
        }
        shadowScale = Math.max(0.62, 1 - bodyY * 1.0);

        if (this.stateDuration > 0 && this.stateTime >= this.stateDuration) {
          this.setState('idle');
        }
        break;
      }

      case 'jump': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 0.72));
        const arc = Math.sin(p * Math.PI);
        bodyY = arc * 0.68;
        headRotX = -arc * 0.18;
        leftLegX = arc * 0.35;
        rightLegX = arc * 0.35;
        shadowScale = Math.max(0.5, 1 - arc * 0.45);
        if (p >= 1) {
          this.setState('idle');
        }
        break;
      }

      case 'react': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 0.9));
        const bounce = Math.sin(p * Math.PI * 2.5) * (1 - p);
        bodyY = Math.abs(bounce) * 0.18;
        headRotZ = bounce * 0.24;
        headRotY = Math.sin(p * Math.PI * 4) * 0.22 * (1 - p);
        if (p >= 1) {
          this.setState('idle');
        }
        break;
      }

      case 'drag': {
        const dangle = Math.sin(this.elapsed * 9.5);
        bodyRotZ = dangle * 0.14;
        leftLegX = dangle * 0.45 + 0.15;
        rightLegX = -dangle * 0.45 + 0.15;
        headRotX = -0.14;
        shadowScale = 0.6;
        break;
      }

      case 'spin': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 1.15));
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        bodyRotY = eased * Math.PI * 2;
        bodyY = Math.sin(p * Math.PI) * 0.34;
        leftLegX = Math.sin(p * Math.PI) * 0.25;
        rightLegX = -Math.sin(p * Math.PI) * 0.25;
        shadowScale = Math.max(0.6, 1 - bodyY * 0.9);
        if (p >= 1) this.setState('idle');
        break;
      }

      case 'wave': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 1.6));
        const w = Math.sin(this.stateTime * 11.5);
        bodyRotZ = w * 0.12;
        headRotZ = -w * 0.18;
        bodyY = Math.abs(w) * 0.08;
        if (p >= 1) this.setState('idle');
        break;
      }

      case 'peekaboo': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 1.8));
        if (p < 0.35) {
          bodyY = -(p / 0.35) * 0.55;
        } else if (p < 0.6) {
          bodyY = -0.55;
        } else {
          const pop = (p - 0.6) / 0.4;
          bodyY = -0.55 * (1 - pop) + Math.sin(pop * Math.PI) * 0.32;
        }
        if (p >= 1) this.setState('idle');
        break;
      }

      case 'sneeze': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 1.2));
        if (p < 0.55) {
          headRotX = -0.22 * (p / 0.55);
          bodyRotZ = Math.sin(this.stateTime * 48) * 0.06;
        } else {
          const recoil = Math.sin(((p - 0.55) / 0.45) * Math.PI);
          headRotX = recoil * 0.35;
          bodyY = recoil * 0.22;
        }
        if (p >= 1) this.setState('idle');
        break;
      }

      case 'eat': {
        const p = Math.min(1, this.stateTime / (this.stateDuration || 2.4));
        const chew = Math.abs(Math.sin(this.stateTime * 10.5));
        headRotX = 0.12 * Math.sin(this.stateTime * 10.5);
        bodyY = chew * 0.11;
        this.talkLevel = Math.max(this.talkLevel, chew * 0.8);
        if (p >= 1) this.setState('idle');
        break;
      }

      case 'chase': {
        const dir = this.lookX > 0.12 ? 1 : this.lookX < -0.12 ? -1 : 0;
        if (dir !== 0) {
          this.walkDirection = dir;
          const phase = this.stateTime * 11.0;
          leftLegX = Math.sin(phase) * 0.45;
          rightLegX = -Math.sin(phase) * 0.45;
          bodyY = Math.abs(Math.cos(phase)) * 0.07;
          bodyRotY = dir * 0.32;
          if (typeof this.onMoveDelta === 'function') {
            this.walkAccum += dir * 92 * safeDt;
            if (Math.abs(this.walkAccum) >= 2) {
              const dx = Math.trunc(this.walkAccum);
              this.walkAccum -= dx;
              this.onMoveDelta(dx, 0);
            }
          }
        } else {
          bodyY = Math.abs(Math.sin(this.elapsed * 4.5)) * 0.05;
        }
        if (this.stateDuration > 0 && this.stateTime >= this.stateDuration) {
          this.setState('idle');
        }
        break;
      }

      case 'charge': {
        const breathe = Math.sin(this.elapsed * 1.4);
        headY = 0.56 + breathe * 0.018;
        headRotX = 0.22;
        this.emotion.setEmotion('sleepy');
        break;
      }

      case 'sick': {
        const shiver = Math.sin(this.elapsed * 18) * 0.04;
        const droop = Math.sin(this.elapsed * 1.4) * 0.02;
        headY = 0.56 + droop;
        headRotX = 0.22;
        headRotZ = 0.08 + shiver;
        bodyRotZ = shiver * 0.6;
        if (!this.energy || !this.energy.isSick()) {
          this.setState('idle');
        }
        break;
      }

      case 'sleep': {
        const breathe = Math.sin(this.elapsed * 1.25);
        headY = 0.56 + breathe * 0.022;
        headRotX = 0.26;
        headRotY = -0.08;
        headRotZ = 0.10;
        break;
      }
    }

    // Apply transforms to Three.js groups
    const r = this.robot;
    if (r && r.bodyGroup && r.headGroup) {
      r.bodyGroup.position.y = bodyY + 0.09 * boardArrival;
      r.bodyGroup.rotation.set(0, bodyRotY, bodyRotZ);
      r.headGroup.position.y = headY;
      r.headGroup.rotation.set(headRotX, headRotY, headRotZ);
      r.leftLegPivot.rotation.x = leftLegX;
      r.rightLegPivot.rotation.x = rightLegX;
      if (r.shadowMesh) {
        r.shadowMesh.scale.set(shadowScale, shadowScale, 1);
      }
      r.drawFace({
        emotionConfig: this.emotion.getConfig(),
        lookX: this.state === 'sleep' ? 0 : this.lookX,
        lookY: this.state === 'sleep' ? 0 : this.lookY,
        blink: this.blinkProgress,
        isSleeping: this.state === 'sleep' || this.state === 'charge',
        talkLevel: this.talkLevel,
        charge: this.state === 'charge' && this.energy ? this.energy.energy / 100 : -1,
        isSick: Boolean(this.energy && this.energy.isSick()),
      });
      if (r.setSickGear) {
        r.setSickGear(Boolean(this.energy && this.energy.isSick()));
      }
    }
  }
}
