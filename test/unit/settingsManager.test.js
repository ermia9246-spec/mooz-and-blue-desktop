'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SettingsManager } = require('../../src/main/settingsManager');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'emo-settings-test-'));
}

test('SettingsManager persists settings atomically and clamps values', () => {
  const dir = makeTempDir();
  try {
    const sm = new SettingsManager({ storageDir: dir });
    const updated = sm.update({
      general: { scale: 9.9, fpsCap: 144, alwaysOnTop: false, walkAround: false, windowX: 120, windowY: 240 },
    });
    assert.equal(updated.general.scale, 2.0);
    assert.equal(updated.general.fpsCap, 30);
    assert.equal(updated.general.alwaysOnTop, false);
    assert.equal(updated.general.windowX, 120);

    // Reload from disk
    const sm2 = new SettingsManager({ storageDir: dir });
    const loaded = sm2.getAll();
    assert.equal(loaded.general.scale, 2.0);
    assert.equal(loaded.general.windowY, 240);
    assert.equal(loaded.general.walkAround, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('SettingsManager encrypts API keys when safeStorage available and redacts public output', () => {
  const dir = makeTempDir();
  const fakeSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (str) => Buffer.from(str.split('').reverse().join(''), 'utf8'),
    decryptString: (buf) => buf.toString('utf8').split('').reverse().join(''),
  };

  try {
    const sm = new SettingsManager({ storageDir: dir, safeStorage: fakeSafeStorage });
    const pub = sm.update({ ai: { provider: 'openai', apiKey: 'sk-secret-12345' } });
    assert.equal(pub.ai.hasApiKey, true);
    assert.equal(pub.ai.encryptionAvailable, true);
    assert.equal(pub.ai.apiKeyEncrypted, undefined);
    assert.equal(sm.getApiKey(), 'sk-secret-12345');

    // Disk file must NOT contain plaintext key
    const rawDisk = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
    assert.equal(rawDisk.includes('sk-secret-12345'), false);
    assert.equal(rawDisk.includes('enc:'), true);

    // Clear key
    const afterClear = sm.update({ ai: { apiKey: '__CLEAR__' } });
    assert.equal(afterClear.ai.hasApiKey, false);
    assert.equal(sm.getApiKey(), '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
