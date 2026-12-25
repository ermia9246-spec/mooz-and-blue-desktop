'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('EmotionEngine transitions and decays to neutral', async () => {
  const modUrl = pathToFileURL(path.resolve(__dirname, '../../src/renderer/robot/emotionEngine.js')).href;
  const { EmotionEngine } = await import(modUrl);

  const engine = new EmotionEngine('neutral');
  const seen = [];
  engine.onChange((state) => seen.push(state));

  engine.setEmotion('surprised', 100);
  assert.equal(engine.getState(), 'surprised');
  assert.equal(engine.getConfig().shape, 'wide');

  // Before decay
  assert.equal(engine.update(engine.changedAt + 50), false);
  assert.equal(engine.getState(), 'surprised');

  // After decay
  assert.equal(engine.update(engine.changedAt + 120), true);
  assert.equal(engine.getState(), 'neutral');
  assert.deepEqual(seen, ['surprised', 'neutral']);

  // Sleepy does not auto-decay
  engine.setEmotion('sleepy');
  assert.equal(engine.update(engine.changedAt + 9999999), false);
  assert.equal(engine.getState(), 'sleepy');
});
