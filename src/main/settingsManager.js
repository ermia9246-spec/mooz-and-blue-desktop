'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = Object.freeze({
  general: {
    scale: 1.0,
    alwaysOnTop: true,
    startWithWindows: false,
    fpsCap: 30,
    walkAround: true,
    sleepTimeoutMinutes: 5,
    windowX: null,
    windowY: null,
    showOnStartup: true,
    soundEnabled: true,
    browser: 'edge', // 'edge' | 'default'
    season: 'auto', // 'auto' | 'off' | 'winter' | 'spring' | 'summer' | 'autumn'
  },
  ai: {
    provider: 'offline', // 'offline' | 'openai' | 'openrouter' | 'groq' | 'ollama' | 'gemini' | 'custom'
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKeyEncrypted: '', // base64 string encrypted via safeStorage (or plain fallback prefixed with 'plain:')
    systemPrompt:
      'You are Mooz, a cheerful, playful, loyal yellow 3D desktop robot buddy. You live beside your cute, energetic, slightly mischievous little blue brother Blue, who has his own separate chat panel and voice. Keep your tone warm, casual, and friendly—like a fun robot friend. Keep replies concise (1-3 short sentences). Always reply in English unless the user speaks another language. Always start your reply with one emotion tag in brackets from: [happy], [curious], [surprised], [love], [sad], [angry], [sleepy], [neutral], [excited], [wink], [dizzy], [cool], [confused], [shy], [laughing], [scared], [proud], [thinking]. If the user asks you to dance, walk, jump, or sleep, you may also include [action:dance], [action:walk], [action:jump], or [action:sleep].',
  },
  voice: {
    ttsEnabled: false,
    voiceName: '',
    rate: 1.05,
    pitch: 1.15,
    volume: 0.9,
    pttKey: 'V',
    sttProvider: 'none', // 'none' | 'groq' | 'openai'
    sttLanguage: 'en', // 'en' | 'auto' | 'fa'
    sttKeyEncrypted: '',
    handsFree: false,
  },
});

const PROVIDER_DEFAULTS = Object.freeze({
  offline: { baseUrl: '', model: '' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.1-8b-instant' },
  ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.1-flash-lite' },
  custom: { baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model' },
});

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function clampNumber(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const g = src.general && typeof src.general === 'object' ? src.general : {};
  const a = src.ai && typeof src.ai === 'object' ? src.ai : {};
  const v = src.voice && typeof src.voice === 'object' ? src.voice : {};

  const allowedProviders = Object.keys(PROVIDER_DEFAULTS);
  const provider = allowedProviders.includes(a.provider) ? a.provider : DEFAULT_SETTINGS.ai.provider;

  return {
    general: {
      scale: clampNumber(g.scale, 0.5, 2.0, DEFAULT_SETTINGS.general.scale),
      alwaysOnTop: typeof g.alwaysOnTop === 'boolean' ? g.alwaysOnTop : DEFAULT_SETTINGS.general.alwaysOnTop,
      startWithWindows:
        typeof g.startWithWindows === 'boolean' ? g.startWithWindows : DEFAULT_SETTINGS.general.startWithWindows,
      fpsCap: Number(g.fpsCap) === 60 ? 60 : 30,
      walkAround: typeof g.walkAround === 'boolean' ? g.walkAround : DEFAULT_SETTINGS.general.walkAround,
      sleepTimeoutMinutes: clampNumber(
        g.sleepTimeoutMinutes,
        0,
        60,
        DEFAULT_SETTINGS.general.sleepTimeoutMinutes
      ),
      windowX: Number.isFinite(Number(g.windowX)) && g.windowX !== null ? Math.round(Number(g.windowX)) : null,
      windowY: Number.isFinite(Number(g.windowY)) && g.windowY !== null ? Math.round(Number(g.windowY)) : null,
      showOnStartup: typeof g.showOnStartup === 'boolean' ? g.showOnStartup : DEFAULT_SETTINGS.general.showOnStartup,
      soundEnabled: typeof g.soundEnabled === 'boolean' ? g.soundEnabled : DEFAULT_SETTINGS.general.soundEnabled,
      browser: g.browser === 'default' ? 'default' : 'edge',
      season: ['auto', 'off', 'winter', 'spring', 'summer', 'autumn'].includes(g.season) ? g.season : 'auto',
    },
    ai: {
      provider,
      baseUrl: typeof a.baseUrl === 'string' ? a.baseUrl.trim().slice(0, 300) : DEFAULT_SETTINGS.ai.baseUrl,
      model: typeof a.model === 'string' ? a.model.trim().slice(0, 120) : DEFAULT_SETTINGS.ai.model,
      apiKeyEncrypted: typeof a.apiKeyEncrypted === 'string' ? a.apiKeyEncrypted : '',
      systemPrompt:
        typeof a.systemPrompt === 'string' && a.systemPrompt.trim()
          ? a.systemPrompt.trim().slice(0, 2000)
          : DEFAULT_SETTINGS.ai.systemPrompt,
    },
    voice: {
      ttsEnabled: typeof v.ttsEnabled === 'boolean' ? v.ttsEnabled : DEFAULT_SETTINGS.voice.ttsEnabled,
      voiceName: typeof v.voiceName === 'string' ? v.voiceName.slice(0, 150) : '',
      rate: clampNumber(v.rate, 0.5, 2.0, DEFAULT_SETTINGS.voice.rate),
      pitch: clampNumber(v.pitch, 0.5, 2.0, DEFAULT_SETTINGS.voice.pitch),
      volume: clampNumber(v.volume, 0.0, 1.0, DEFAULT_SETTINGS.voice.volume),
      pttKey: typeof v.pttKey === 'string' && v.pttKey.trim() ? v.pttKey.trim().slice(0, 16) : 'V',
      sttProvider: ['none', 'groq', 'openai', 'gemini'].includes(v.sttProvider) ? v.sttProvider : 'none',
      sttLanguage: ['fa', 'en', 'auto'].includes(v.sttLanguage) ? v.sttLanguage : 'en',
      sttKeyEncrypted: typeof v.sttKeyEncrypted === 'string' ? v.sttKeyEncrypted : '',
      handsFree: typeof v.handsFree === 'boolean' ? v.handsFree : false,
    },
  };
}

class SettingsManager {
  /**
   * @param {object} options
   * @param {string} options.storageDir
   * @param {object} [options.safeStorage] Electron safeStorage module
   */
  constructor({ storageDir, safeStorage = null } = {}) {
    if (!storageDir) {
      throw new Error('SettingsManager requires storageDir');
    }
    this.storageDir = storageDir;
    this.filePath = path.join(storageDir, 'settings.json');
    this.safeStorage = safeStorage;
    this.settings = deepClone(DEFAULT_SETTINGS);
    this._load();
  }

  _canEncrypt() {
    try {
      return Boolean(
        this.safeStorage &&
          typeof this.safeStorage.isEncryptionAvailable === 'function' &&
          this.safeStorage.isEncryptionAvailable()
      );
    } catch {
      return false;
    }
  }

  encryptSecret(plain) {
    if (!plain || typeof plain !== 'string') return '';
    const trimmed = plain.trim();
    if (!trimmed) return '';
    if (this._canEncrypt()) {
      const buf = this.safeStorage.encryptString(trimmed);
      return 'enc:' + buf.toString('base64');
    }
    // Fallback encoding only when OS keychain/DPAPI is unavailable (e.g. unit tests)
    return 'plain:' + Buffer.from(trimmed, 'utf8').toString('base64');
  }

  decryptSecret(encoded) {
    if (!encoded || typeof encoded !== 'string') return '';
    try {
      if (encoded.startsWith('enc:')) {
        if (!this._canEncrypt()) return '';
        const buf = Buffer.from(encoded.slice(4), 'base64');
        return this.safeStorage.decryptString(buf);
      }
      if (encoded.startsWith('plain:')) {
        return Buffer.from(encoded.slice(6), 'base64').toString('utf8');
      }
      return encoded;
    } catch {
      return '';
    }
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        this.settings = sanitizeSettings(DEFAULT_SETTINGS);
        return;
      }
      const rawText = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(rawText);
      this.settings = sanitizeSettings(parsed);
    } catch {
      this.settings = sanitizeSettings(DEFAULT_SETTINGS);
    }
  }

  _saveAtomic() {
    fs.mkdirSync(this.storageDir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.settings, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getAll() {
    return deepClone(this.settings);
  }

  /** Return settings safe for renderer display (no raw API key). */
  getPublicSettings() {
    const copy = deepClone(this.settings);
    const hasKey = Boolean(this.getApiKey());
    delete copy.ai.apiKeyEncrypted;
    copy.voice.hasSttKey = Boolean(this.getSttKey());
    delete copy.voice.sttKeyEncrypted;
    copy.ai.hasApiKey = hasKey;
    copy.ai.encryptionAvailable = this._canEncrypt();
    copy.providerDefaults = PROVIDER_DEFAULTS;
    return copy;
  }

  getApiKey() {
    return this.decryptSecret(this.settings.ai.apiKeyEncrypted);
  }

  getSttKey() {
    return this.decryptSecret(this.settings.voice.sttKeyEncrypted);
  }

  update(partial) {
    if (!partial || typeof partial !== 'object') return this.getPublicSettings();
    const merged = deepClone(this.settings);

    if (partial.general && typeof partial.general === 'object') {
      Object.assign(merged.general, partial.general);
    }
    if (partial.ai && typeof partial.ai === 'object') {
      const aiPatch = { ...partial.ai };
      if (Object.prototype.hasOwnProperty.call(aiPatch, 'apiKey')) {
        const keyVal = typeof aiPatch.apiKey === 'string' ? aiPatch.apiKey : '';
        if (keyVal === '__CLEAR__') {
          merged.ai.apiKeyEncrypted = '';
        } else if (keyVal.trim().length > 0) {
          merged.ai.apiKeyEncrypted = this.encryptSecret(keyVal);
        }
        delete aiPatch.apiKey;
      }
      delete aiPatch.hasApiKey;
      delete aiPatch.encryptionAvailable;
      delete aiPatch.apiKeyEncrypted;
      Object.assign(merged.ai, aiPatch);
    }
    if (partial.voice && typeof partial.voice === 'object') {
      const vPatch = { ...partial.voice };
      if (Object.prototype.hasOwnProperty.call(vPatch, 'sttKey')) {
        const k = typeof vPatch.sttKey === 'string' ? vPatch.sttKey : '';
        if (k === '__CLEAR__') merged.voice.sttKeyEncrypted = '';
        else if (k.trim()) merged.voice.sttKeyEncrypted = this.encryptSecret(k);
        delete vPatch.sttKey;
      }
      delete vPatch.hasSttKey;
      delete vPatch.sttKeyEncrypted;
      Object.assign(merged.voice, vPatch);
    }

    this.settings = sanitizeSettings(merged);
    this._saveAtomic();
    return this.getPublicSettings();
  }

  reset() {
    this.settings = sanitizeSettings(DEFAULT_SETTINGS);
    this._saveAtomic();
    return this.getPublicSettings();
  }
}

module.exports = {
  SettingsManager,
  DEFAULT_SETTINGS,
  PROVIDER_DEFAULTS,
  sanitizeSettings,
};
