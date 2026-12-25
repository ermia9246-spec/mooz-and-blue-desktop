/**
 * Face-screen mini-games (Snake, Pong, Simon Says memory lights) and Pomodoro Focus Timer.
 */

export class SnakeGame {
  constructor() {
    this.active = false;
    this.cols = 14;
    this.rows = 10;
    this.snake = [];
    this.dir = { x: 1, y: 0 };
    this.nextDir = { x: 1, y: 0 };
    this.food = { x: 7, y: 5 };
    this.score = 0;
    this.status = '';
    this.accum = 0;
  }

  start() {
    this.active = true;
    this.snake = [{ x: 4, y: 5 }, { x: 3, y: 5 }, { x: 2, y: 5 }];
    this.dir = { x: 1, y: 0 };
    this.nextDir = { x: 1, y: 0 };
    this.score = 0;
    this.status = '';
    this.accum = 0;
    this._spawnFood();
    return this.snapshot();
  }

  stop() {
    this.active = false;
  }

  setDirection(dx, dy) {
    if (!this.active) return;
    if (dx === -this.dir.x && dy === -this.dir.y) return;
    this.nextDir = { x: dx, y: dy };
  }

  _spawnFood() {
    for (let tries = 0; tries < 40; tries++) {
      const fx = Math.floor(Math.random() * this.cols);
      const fy = Math.floor(Math.random() * this.rows);
      if (!this.snake.some((s) => s.x === fx && s.y === fy)) {
        this.food = { x: fx, y: fy };
        return;
      }
    }
  }

  tick(dt) {
    if (!this.active || this.status) return false;
    this.accum += dt;
    if (this.accum < 0.22) return false;
    this.accum = 0;
    this.dir = this.nextDir;
    const head = {
      x: (this.snake[0].x + this.dir.x + this.cols) % this.cols,
      y: (this.snake[0].y + this.dir.y + this.rows) % this.rows,
    };
    if (this.snake.some((s) => s.x === head.x && s.y === head.y)) {
      this.status = `Game Over! Score: ${this.score} (Esc to close)`;
      return true;
    }
    this.snake.unshift(head);
    if (head.x === this.food.x && head.y === this.food.y) {
      this.score += 10;
      this._spawnFood();
    } else {
      this.snake.pop();
    }
    return true;
  }

  snapshot() {
    return {
      cols: this.cols,
      rows: this.rows,
      snake: this.snake,
      food: this.food,
      score: this.score,
      status: this.status,
    };
  }
}

export class PongGame {
  constructor() {
    this.active = false;
    this.pY = 0.4;
    this.aiY = 0.4;
    this.bX = 0.5;
    this.bY = 0.5;
    this.bVX = 0.55;
    this.bVY = 0.38;
    this.pScore = 0;
    this.aiScore = 0;
    this.status = '';
  }

  start() {
    this.active = true;
    this.pY = 0.4;
    this.aiY = 0.4;
    this.pScore = 0;
    this.aiScore = 0;
    this.status = '';
    this._resetBall(1);
    return this.snapshot();
  }

  stop() {
    this.active = false;
  }

  movePlayer(delta) {
    if (!this.active) return;
    this.pY = Math.max(0.02, Math.min(0.76, this.pY + delta));
  }

  _resetBall(dir = 1) {
    this.bX = 0.5;
    this.bY = 0.5;
    this.bVX = dir * 0.62;
    this.bVY = (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.25);
  }

  tick(dt) {
    if (!this.active) return false;
    this.bX += this.bVX * dt;
    this.bY += this.bVY * dt;
    if (this.bY <= 0.03 || this.bY >= 0.97) {
      this.bVY *= -1;
      this.bY = Math.max(0.03, Math.min(0.97, this.bY));
    }
    // Gentle AI paddle
    const targetAi = this.bY - 0.11;
    this.aiY += Math.max(-0.55 * dt, Math.min(0.55 * dt, targetAi - this.aiY));
    this.aiY = Math.max(0.02, Math.min(0.76, this.aiY));

    if (this.bX <= 0.06 && this.bY >= this.pY - 0.04 && this.bY <= this.pY + 0.27) {
      this.bVX = Math.abs(this.bVX) * 1.04;
      this.bX = 0.06;
    } else if (this.bX >= 0.94 && this.bY >= this.aiY - 0.04 && this.bY <= this.aiY + 0.27) {
      this.bVX = -Math.abs(this.bVX) * 1.04;
      this.bX = 0.94;
    }

    if (this.bX < 0) {
      this.aiScore++;
      this._resetBall(1);
    } else if (this.bX > 1) {
      this.pScore++;
      this._resetBall(-1);
    }
    return true;
  }

  snapshot() {
    return {
      pY: this.pY,
      aiY: this.aiY,
      bX: this.bX,
      bY: this.bY,
      pScore: this.pScore,
      aiScore: this.aiScore,
      status: this.status,
    };
  }
}

export class SimonGame {
  constructor(onUpdate) {
    this.onUpdate = onUpdate;
    this.active = false;
    this.sequence = [];
    this.inputIdx = 0;
    this.activePad = 0;
    this.round = 0;
    this.showing = false;
    this.status = '';
    this._timers = [];
  }

  _clearTimers() {
    this._timers.forEach((t) => clearTimeout(t));
    this._timers = [];
  }

  start() {
    this._clearTimers();
    this.active = true;
    this.sequence = [];
    this.round = 0;
    this.status = '';
    this.nextRound();
  }

  stop() {
    this._clearTimers();
    this.active = false;
    this.activePad = 0;
    this.showing = false;
  }

  nextRound() {
    this.round++;
    this.sequence.push(1 + Math.floor(Math.random() * 4));
    this.inputIdx = 0;
    this.showing = true;
    this.status = `Round ${this.round}: Watch closely...`;
    this.onUpdate?.(this.snapshot());

    let delay = 420;
    this.sequence.forEach((pad) => {
      this._timers.push(
        setTimeout(() => {
          this.activePad = pad;
          this.onUpdate?.(this.snapshot());
        }, delay)
      );
      delay += 420;
      this._timers.push(
        setTimeout(() => {
          this.activePad = 0;
          this.onUpdate?.(this.snapshot());
        }, delay)
      );
      delay += 220;
    });
    this._timers.push(
      setTimeout(() => {
        this.showing = false;
        this.status = `Your turn! Keys 1-4`;
        this.onUpdate?.(this.snapshot());
      }, delay)
    );
  }

  press(pad) {
    if (!this.active || this.showing) return null;
    this.activePad = pad;
    this.onUpdate?.(this.snapshot());
    this._timers.push(
      setTimeout(() => {
        this.activePad = 0;
        this.onUpdate?.(this.snapshot());
      }, 180)
    );
    if (pad !== this.sequence[this.inputIdx]) {
      this.status = `Oops! Best: ${this.round - 1} (Esc)`;
      this.active = false;
      this.onUpdate?.(this.snapshot());
      return { ok: false, gameOver: true, round: this.round - 1 };
    }
    this.inputIdx++;
    if (this.inputIdx >= this.sequence.length) {
      this._timers.push(setTimeout(() => this.nextRound(), 450));
      return { ok: true, roundCleared: true };
    }
    return { ok: true };
  }

  snapshot() {
    return { activePad: this.activePad, round: this.round, status: this.status };
  }
}

export class PomodoroTimer {
  constructor(onComplete) {
    this.onComplete = onComplete;
    this.active = false;
    this.phase = 'focus'; // 'focus' | 'break'
    this.remainingSec = 0;
  }

  startFocus(minutes = 25) {
    this.active = true;
    this.phase = 'focus';
    this.remainingSec = Math.max(10, Math.round(minutes * 60));
  }

  startBreak(minutes = 5) {
    this.active = true;
    this.phase = 'break';
    this.remainingSec = Math.max(10, Math.round(minutes * 60));
  }

  stop() {
    this.active = false;
    this.remainingSec = 0;
  }

  tick(dt) {
    if (!this.active) return null;
    this.remainingSec -= dt;
    if (this.remainingSec <= 0) {
      const finishedPhase = this.phase;
      if (finishedPhase === 'focus') {
        this.startBreak(5);
      } else {
        this.stop();
      }
      this.onComplete?.(finishedPhase);
    }
    if (!this.active) return null;
    const s = Math.max(0, Math.ceil(this.remainingSec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return { phase: this.phase, label: `${mm}:${ss}` };
  }
}
