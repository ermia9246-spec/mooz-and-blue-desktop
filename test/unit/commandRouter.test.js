'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCommand } = require('../../src/main/commandRouter');

test('opens websites and searches Google/YouTube', () => {
  assert.equal(parseCommand('open youtube').url, 'https://www.youtube.com');
  assert.equal(parseCommand('youtube').url, 'https://www.youtube.com');
  const g = parseCommand('search google for cute cats');
  assert.match(g.url, /google\.com\/search\?q=/);
  const y = parseCommand('play lofi music on youtube');
  assert.match(y.url, /youtube\.com\/results\?search_query=lofi/);
});

test('apps, volume, and unknown text', () => {
  assert.equal(parseCommand('open calculator').app, 'calc');
  assert.equal(parseCommand('open edge').app, 'edge');
  assert.equal(parseCommand('volume up').kind, 'keys');
  assert.equal(parseCommand('new tab').kind, 'newtab');
  assert.equal(parseCommand('hello how are you doing today'), null);
});

test('mini-games, dances, pomodoro, and music mode', () => {
  const d = parseCommand('dance 15');
  assert.equal(d.action, 'dance');
  assert.equal(d.styleIndex, 15);
  assert.equal(parseCommand('tic tac toe').action, 'ttt-start');
  assert.equal(parseCommand('snake').action, 'snake-start');
  assert.equal(parseCommand('pong').action, 'pong-start');
  assert.equal(parseCommand('simon says').action, 'simon-start');
  assert.equal(parseCommand('rock').action, 'rps-visual');
  assert.equal(parseCommand('pomodoro').action, 'pomodoro-start');
  assert.equal(parseCommand('music mode').action, 'music-mode');
  assert.equal(parseCommand('clear screen').action, 'clear-screen');
});

test('seasons, snowballs, wardrobe, emotions, and brother Blue', () => {
  assert.equal(parseCommand('winter').season, 'winter');
  assert.equal(parseCommand('spring').season, 'spring');
  assert.equal(parseCommand('summer').season, 'summer');
  assert.equal(parseCommand('autumn').season, 'autumn');
  assert.equal(parseCommand('auto season').season, 'auto');
  assert.equal(parseCommand('season off').season, 'off');
  assert.equal(parseCommand('throw snowball').action, 'snowball');
  assert.equal(parseCommand('throw snow at me').action, 'snowball-screen');
  assert.equal(parseCommand('give medicine').action, 'heal');
  assert.equal(parseCommand('sunglasses').accessory, 'sunglasses');
  assert.equal(parseCommand('flower crown').accessory, 'flowerCrown');
  assert.equal(parseCommand('headphones purple').color, 'purple');
  assert.equal(parseCommand('wink').emotion, 'wink');
  assert.equal(parseCommand('laughing').emotion, 'laughing');
  assert.equal(parseCommand('excited').emotion, 'excited');
  assert.equal(parseCommand('show blue').action, 'brother-show');
  assert.equal(parseCommand('hide blue').action, 'brother-hide');
  assert.equal(parseCommand('blue mischief').action, 'brother-mischief');
  assert.equal(parseCommand('why is the sky blue today'), null);
});
