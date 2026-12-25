/**
 * Emotion Engine: manages Mooz's emotional state, decay to neutral,
 * and eye visual parameters (color, shape, glow, particle hint).
 */

export const EMOTIONS = Object.freeze({
  neutral: {
    color: '#fff176',
    glow: '#ffd600',
    shape: 'roundRect',
    scaleX: 1.0,
    scaleY: 1.0,
    tilt: 0,
    decayMs: 0,
    label: 'Neutral',
  },
  happy: {
    color: '#fff176',
    glow: '#ffd600',
    shape: 'happyArc',
    scaleX: 1.08,
    scaleY: 0.92,
    tilt: 0,
    decayMs: 7000,
    label: 'Happy',
  },
  curious: {
    color: '#fff59d',
    glow: '#ffca28',
    shape: 'curious',
    scaleX: 1.02,
    scaleY: 1.08,
    tilt: 0.14,
    decayMs: 6500,
    label: 'Curious',
  },
  surprised: {
    color: '#ffe66d',
    glow: '#ffb703',
    shape: 'wide',
    scaleX: 1.15,
    scaleY: 1.25,
    tilt: 0,
    decayMs: 3500,
    label: 'Surprised',
  },
  love: {
    color: '#ff6ba6',
    glow: '#ff3d8b',
    shape: 'heart',
    scaleX: 1.05,
    scaleY: 1.05,
    tilt: 0,
    decayMs: 6000,
    label: 'Love',
  },
  sleepy: {
    color: '#8aa4ff',
    glow: '#5c7cff',
    shape: 'sleepy',
    scaleX: 1.0,
    scaleY: 0.35,
    tilt: 0,
    decayMs: 0, // stays sleepy until woken
    label: 'Sleepy',
  },
  sad: {
    color: '#68a4ff',
    glow: '#3a7bfd',
    shape: 'sad',
    scaleX: 0.95,
    scaleY: 0.85,
    tilt: -0.18,
    decayMs: 7000,
    label: 'Sad',
  },
  angry: {
    color: '#ff5d5d',
    glow: '#ff2424',
    shape: 'angry',
    scaleX: 1.02,
    scaleY: 0.72,
    tilt: 0.28,
    decayMs: 6000,
    label: 'Angry',
  },
  excited: {
    color: '#29b6ff',
    glow: '#00e5ff',
    shape: 'star',
    scaleX: 1.12,
    scaleY: 1.12,
    tilt: 0,
    decayMs: 6000,
    label: 'Excited',
  },
  wink: {
    color: '#29b6ff',
    glow: '#00aaff',
    shape: 'wink',
    scaleX: 1.0,
    scaleY: 1.0,
    tilt: 0,
    decayMs: 4200,
    label: 'Wink',
  },
  dizzy: {
    color: '#7cc6ff',
    glow: '#3d9bff',
    shape: 'dizzy',
    scaleX: 1.0,
    scaleY: 1.0,
    tilt: 0,
    decayMs: 4800,
    label: 'Dizzy',
  },
  cool: {
    color: '#29b6ff',
    glow: '#00d0ff',
    shape: 'cool',
    scaleX: 1.1,
    scaleY: 0.45,
    tilt: 0,
    decayMs: 7000,
    label: 'Cool',
  },
  confused: {
    color: '#4fc3f7',
    glow: '#00a8e8',
    shape: 'confused',
    scaleX: 1.0,
    scaleY: 1.0,
    tilt: 0.16,
    decayMs: 5500,
    label: 'Confused',
  },
  shy: {
    color: '#4fc3f7',
    glow: '#ff80ab',
    shape: 'shy',
    scaleX: 0.88,
    scaleY: 0.78,
    tilt: 0,
    decayMs: 6000,
    label: 'Shy',
  },
  laughing: {
    color: '#29b6ff',
    glow: '#00e5ff',
    shape: 'laughing',
    scaleX: 1.08,
    scaleY: 1.0,
    tilt: 0,
    decayMs: 5500,
    label: 'Laughing',
  },
  scared: {
    color: '#80d8ff',
    glow: '#40c4ff',
    shape: 'scared',
    scaleX: 1.14,
    scaleY: 1.24,
    tilt: 0,
    decayMs: 4800,
    label: 'Scared',
  },
  proud: {
    color: '#29b6ff',
    glow: '#ffd600',
    shape: 'proud',
    scaleX: 1.06,
    scaleY: 0.72,
    tilt: -0.1,
    decayMs: 6000,
    label: 'Proud',
  },
  thinking: {
    color: '#4fc3f7',
    glow: '#00b0ff',
    shape: 'thinking',
    scaleX: 0.96,
    scaleY: 0.92,
    tilt: 0,
    decayMs: 6000,
    label: 'Thinking',
  },
});

export class EmotionEngine {
  constructor(initial = 'neutral') {
    this.current = EMOTIONS[initial] ? initial : 'neutral';
    this.previous = this.current;
    this.changedAt = Date.now();
    this.customDurationMs = null;
    this.listeners = new Set();
  }

  onChange(cb) {
    if (typeof cb === 'function') this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  getState() {
    return this.current;
  }

  getConfig() {
    return EMOTIONS[this.current] || EMOTIONS.neutral;
  }

  setEmotion(name, durationMs = null) {
    const target = EMOTIONS[name] ? name : 'neutral';
    this.previous = this.current;
    this.current = target;
    this.changedAt = Date.now();
    this.customDurationMs = typeof durationMs === 'number' && durationMs > 0 ? durationMs : null;

    for (const cb of this.listeners) {
      try {
        cb(this.current, this.getConfig());
      } catch {
        // Ignore subscriber errors
      }
    }
    return this.current;
  }

  /**
   * Called by animation loop to auto-decay temporary emotions to neutral.
   */
  update(now = Date.now()) {
    if (this.current === 'neutral') return false;
    const cfg = this.getConfig();
    const limit = this.customDurationMs ?? cfg.decayMs;
    if (limit > 0 && now - this.changedAt >= limit) {
      this.setEmotion('neutral');
      return true;
    }
    return false;
  }
}

