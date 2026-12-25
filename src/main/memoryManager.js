'use strict';

const fs = require('fs');
const path = require('path');

const MAX_HISTORY_DEFAULT = 50;
const MAX_FACTS_DEFAULT = 50;

class MemoryManager {
  /**
   * @param {object} options
   * @param {string} options.storageDir
   * @param {number} [options.maxMessages=50]
   * @param {number} [options.maxFacts=50]
   */
  constructor({ storageDir, maxMessages = MAX_HISTORY_DEFAULT, maxFacts = MAX_FACTS_DEFAULT } = {}) {
    if (!storageDir) {
      throw new Error('MemoryManager requires storageDir');
    }
    this.storageDir = storageDir;
    this.filePath = path.join(storageDir, 'memory.json');
    this.maxMessages = Math.max(1, Math.min(200, Number(maxMessages) || MAX_HISTORY_DEFAULT));
    this.maxFacts = Math.max(1, Math.min(200, Number(maxFacts) || MAX_FACTS_DEFAULT));
    this.messages = [];
    this.facts = [];
    this._load();
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (Array.isArray(parsed.messages)) {
        this.messages = parsed.messages
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .slice(-this.maxMessages);
      }
      if (Array.isArray(parsed.facts)) {
        this.facts = parsed.facts.filter((f) => typeof f === 'string' && f.trim()).slice(-this.maxFacts);
      }
    } catch {
      this.messages = [];
      this.facts = [];
    }
  }

  _saveAtomic() {
    fs.mkdirSync(this.storageDir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      messages: this.messages,
      facts: this.facts,
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  addMessage(role, content, meta = {}) {
    if (role !== 'user' && role !== 'assistant') {
      throw new Error(`Invalid message role: ${role}`);
    }
    const text = String(content ?? '').trim().slice(0, 4000);
    if (!text) return null;

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role,
      content: text,
      timestamp: new Date().toISOString(),
      emotion: typeof meta.emotion === 'string' ? meta.emotion : undefined,
      source: typeof meta.source === 'string' ? meta.source : undefined,
    };

    this.messages.push(entry);
    if (this.messages.length > this.maxMessages) {
      this.messages = this.messages.slice(-this.maxMessages);
    }

    if (role === 'user') {
      this._extractUserFacts(text);
    }

    this._saveAtomic();
    return entry;
  }

  _extractUserFacts(text) {
    // Simple safe pattern extraction for remembering user name (English & Persian)
    const nameMatch = text.match(/\bmy name is\s+([A-Za-z][A-Za-z0-9_-]{1,24})\b/i);
    if (nameMatch) {
      this.addFact(`User's name is ${nameMatch[1]}`);
      return;
    }
    const faMatch = text.match(/(?:اسمم|اسم\s+من)\s+([\u0600-\u06FF]{2,20})(?:\s+است|\s*هست|\.|!|؟|$)/);
    if (faMatch) {
      const cleanName = faMatch[1].replace(/(?:است|هست)$/, '').trim();
      if (cleanName.length >= 2) {
        this.addFact(`User's name is ${cleanName}`);
      }
    }
  }

  addFact(fact) {
    const clean = String(fact ?? '').trim().slice(0, 240);
    if (!clean) return false;
    if (this.facts.some((f) => f.toLowerCase() === clean.toLowerCase())) return false;
    this.facts.push(clean);
    if (this.facts.length > this.maxFacts) {
      this.facts = this.facts.slice(-this.maxFacts);
    }
    this._saveAtomic();
    return true;
  }

  removeFact(index) {
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= this.facts.length) return false;
    this.facts.splice(i, 1);
    this._saveAtomic();
    return true;
  }

  getHistory(limit = this.maxMessages) {
    const n = Math.max(1, Math.min(this.maxMessages, Number(limit) || this.maxMessages));
    return this.messages.slice(-n).map((m) => ({ ...m }));
  }

  getFacts() {
    return [...this.facts];
  }

  getSnapshot() {
    return {
      messages: this.getHistory(),
      facts: this.getFacts(),
      maxMessages: this.maxMessages,
      count: this.messages.length,
    };
  }

  clearMessages() {
    this.messages = [];
    this._saveAtomic();
  }

  clearAll() {
    this.messages = [];
    this.facts = [];
    this._saveAtomic();
  }
}

module.exports = { MemoryManager, MAX_HISTORY_DEFAULT };
