'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AIBrain, parseReplyTags } = require('../../src/main/aiBrain');

test('parseReplyTags extracts emotion and action tags cleanly', () => {
  const res = parseReplyTags('[happy] [action:dance] Let us boogie!');
  assert.equal(res.emotion, 'happy');
  assert.equal(res.action, 'dance');
  assert.equal(res.text, 'Let us boogie!');

  const plain = parseReplyTags('Just a normal reply.');
  assert.equal(plain.emotion, 'neutral');
  assert.equal(plain.action, null);
  assert.equal(plain.text, 'Just a normal reply.');
});

test('AIBrain offline mode handles commands and greetings', async () => {
  const brain = new AIBrain();
  const dance = await brain.chat({
    userText: 'please dance!',
    aiConfig: { provider: 'offline' },
  });
  assert.equal(dance.source, 'offline');
  assert.equal(dance.action, 'dance');
  assert.equal(dance.emotion, 'happy');

  const greet = await brain.chat({
    userText: 'hello',
    facts: ["User's name is Ali"],
    aiConfig: { provider: 'offline' },
  });
  assert.match(greet.text, /Ali/);
  assert.match(greet.text, /Offline/i);
});

test('AIBrain retries transient 500 errors and succeeds', async () => {
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    if (calls < 3) {
      return { ok: false, status: 500, statusText: 'Server Error', text: async () => 'boom' };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '[love] Back online!' } }],
      }),
    };
  };

  const brain = new AIBrain({ fetchFn: mockFetch, maxRetries: 3, baseDelayMs: 5 });
  const reply = await brain.chat({
    userText: 'hi',
    aiConfig: { provider: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt-4o-mini' },
    apiKey: 'sk-test',
  });
  assert.equal(calls, 3);
  assert.equal(reply.source, 'openai');
  assert.equal(reply.emotion, 'love');
  assert.equal(reply.text, 'Back online!');
});

test('AIBrain falls back to offline mode after repeated network failure', async () => {
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    throw new Error('ECONNRESET');
  };

  const brain = new AIBrain({ fetchFn: mockFetch, maxRetries: 3, baseDelayMs: 5 });
  const reply = await brain.chat({
    userText: 'tell me a joke',
    aiConfig: { provider: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt-4o-mini' },
    apiKey: 'sk-test',
  });
  assert.equal(calls, 3);
  assert.equal(reply.source, 'offline-fallback');
  assert.match(reply.text, /AI connection failed/);
});

test('AIBrain Gemini adapter parses candidate text', async () => {
  let seenUrl = '';
  const mockFetch = async (url) => {
    seenUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '[curious] Hello from Gemini!' }] } }],
      }),
    };
  };
  const brain = new AIBrain({ fetchFn: mockFetch, maxRetries: 1 });
  const reply = await brain.chat({
    userText: 'test',
    aiConfig: { provider: 'gemini', model: 'gemini-2.0-flash' },
    apiKey: 'gem-key',
  });
  assert.match(seenUrl, /generateContent/);
  assert.equal(reply.emotion, 'curious');
  assert.equal(reply.text, 'Hello from Gemini!');
});
