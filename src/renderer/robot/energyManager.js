/**
 * Energy & Health Manager:
 * - Tracks Mooz's virtual battery (energy 0..100) -> hover charging board when low.
 * - Tracks Mooz's virtual health & loneliness (health 0..100, persisted across restarts).
 *   If Ermia leaves Mooz alone too long, Mooz misses him and eventually gets sick
 *   until cared for (medicine, feeding, petting, loving words, or playing).
 */
const STORAGE_KEY = 'mooz_pet_vitals_v1';

export class EnergyManager {
  constructor({ drainMinutes = 45, lowAt = 15, chargeSeconds = 40 } = {}) {
    this.energy = 100; // percent
    this.drainPerSec = 100 / (drainMinutes * 60);
    this.lowAt = lowAt;
    this.chargeRate = 100 / chargeSeconds;

    // Health / loneliness state (persisted)
    this.health = 100;
    this.lastInteractionAt = Date.now();
    this.awayMsOnLaunch = 0;
    this._lastSaveAt = 0;
    this._load();
  }

  _load() {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Number.isFinite(saved.health)) {
        this.health = Math.max(0, Math.min(100, saved.health));
      }
      if (Number.isFinite(saved.lastInteractionAt)) {
        this.lastInteractionAt = saved.lastInteractionAt;
        this.awayMsOnLaunch = Math.max(0, Date.now() - saved.lastInteractionAt);
        // Apply realistic sickness penalty if left alone for hours while closed
        const awayHours = this.awayMsOnLaunch / (1000 * 60 * 60);
        if (awayHours >= 2) {
          const penalty = Math.min(75, Math.round((awayHours - 1) * 18));
          this.health = Math.max(15, this.health - penalty);
        }
      }
    } catch {
      // Ignore storage errors (e.g., unit tests)
    }
  }

  _save(force = false) {
    const now = Date.now();
    if (!force && now - this._lastSaveAt < 15000) return;
    this._lastSaveAt = now;
    try {
      globalThis.localStorage?.setItem(
        STORAGE_KEY,
        JSON.stringify({
          health: Math.round(this.health),
          lastInteractionAt: this.lastInteractionAt,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  setDrainMinutes(m) {
    const v = Math.max(1, Number(m) || 45);
    this.drainPerSec = 100 / (v * 60);
  }

  drain(dt, multiplier = 1) {
    this.energy = Math.max(0, this.energy - this.drainPerSec * dt * multiplier);
  }

  charge(dt) {
    this.energy = Math.min(100, this.energy + this.chargeRate * dt);
    return this.energy >= 100;
  }

  isLow() {
    return this.energy <= this.lowAt;
  }

  isSick() {
    return this.health <= 35;
  }

  isLonely() {
    return !this.isSick() && Date.now() - this.lastInteractionAt > 35 * 1000;
  }

  markInteraction(healAmount = 8) {
    this.lastInteractionAt = Date.now();
    if (healAmount > 0 && this.health < 100) {
      this.health = Math.min(100, this.health + healAmount);
    }
    this._save(true);
  }

  care(amount = 40) {
    this.lastInteractionAt = Date.now();
    this.health = Math.min(100, this.health + Math.max(1, amount));
    this._save(true);
    return Math.round(this.health);
  }

  updateHealth(dt) {
    const idleSec = (Date.now() - this.lastInteractionAt) / 1000;
    // If left completely alone (no webcam presence / no interaction) for > 1 minute, Mooz gets sick!
    if (idleSec >= 60) {
      const drainPerSec = 10; // drops to sick (<= 35%) within a few seconds after the 1-minute mark
      this.health = Math.max(15, this.health - drainPerSec * dt);
      this._save(false);
    } else if (idleSec >= 35 && this.health > 55) {
      this.health = Math.max(55, this.health - 1.5 * dt);
      this._save(false);
    }
  }
}
