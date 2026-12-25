'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MemoryManager } = require('../../src/main/memoryManager');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'emo-mem-test-'));
}

test('MemoryManager caps history at maxMessages and persists to disk', () => {
  const dir = makeTempDir();
  try {
    const mm = new MemoryManager({ storageDir: dir, maxMessages: 50 });
    for (let i = 1; i <= 65; i++) {
      mm.addMessage(i % 2 === 0 ? 'assistant' : 'user', `message ${i}`);
    }
    const hist = mm.getHistory();
    assert.equal(hist.length, 50);
    assert.equal(hist[0].content, 'message 16');
    assert.equal(hist[49].content, 'message 65');

    const mm2 = new MemoryManager({ storageDir: dir, maxMessages: 50 });
    assert.equal(mm2.getHistory().length, 50);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MemoryManager extracts user name fact and clears cleanly', () => {
  const dir = makeTempDir();
  try {
    const mm = new MemoryManager({ storageDir: dir });
    mm.addMessage('user', 'Hello, my name is Ermia');
    assert.deepEqual(mm.getFacts(), ["User's name is Ermia"]);

    assert.equal(mm.removeFact(0), true);
    assert.deepEqual(mm.getFacts(), []);

    mm.addMessage('assistant', 'Hi!');
    mm.clearAll();
    assert.equal(mm.getHistory().length, 0);
    assert.equal(mm.getFacts().length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
