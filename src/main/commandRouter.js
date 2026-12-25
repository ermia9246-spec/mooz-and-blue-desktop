'use strict';

/**
 * Command Router: turns a spoken or typed English command into a safe,
 * whitelisted action. Runs BEFORE the AI so real actions work even offline.
 * Arbitrary shell execution is deliberately NOT supported.
 */

const SITES = [
  { keys: ['youtube', 'yt'], url: 'https://www.youtube.com', name: 'YouTube' },
  { keys: ['google'], url: 'https://www.google.com', name: 'Google' },
  { keys: ['instagram', 'insta'], url: 'https://www.instagram.com', name: 'Instagram' },
  { keys: ['telegram'], url: 'https://web.telegram.org', name: 'Telegram' },
  { keys: ['whatsapp'], url: 'https://web.whatsapp.com', name: 'WhatsApp' },
  { keys: ['github'], url: 'https://github.com', name: 'GitHub' },
  { keys: ['wikipedia', 'wiki'], url: 'https://www.wikipedia.org', name: 'Wikipedia' },
  { keys: ['gmail', 'email', 'mail'], url: 'https://mail.google.com', name: 'Gmail' },
  { keys: ['twitter', 'x.com'], url: 'https://x.com', name: 'X' },
  { keys: ['maps', 'google maps'], url: 'https://www.google.com/maps', name: 'Maps' },
  { keys: ['netflix'], url: 'https://www.netflix.com', name: 'Netflix' },
  { keys: ['spotify'], url: 'https://open.spotify.com', name: 'Spotify' },
  { keys: ['reddit'], url: 'https://www.reddit.com', name: 'Reddit' },
];

const APPS = [
  { keys: ['notepad'], app: 'notepad', name: 'Notepad' },
  { keys: ['calculator', 'calc'], app: 'calc', name: 'Calculator' },
  { keys: ['explorer', 'file manager', 'files'], app: 'explorer', name: 'File Explorer' },
  { keys: ['paint', 'mspaint'], app: 'mspaint', name: 'Paint' },
  { keys: ['settings', 'windows settings'], app: 'settings', name: 'Windows Settings' },
  { keys: ['task manager', 'taskmgr'], app: 'taskmgr', name: 'Task Manager' },
  { keys: ['microsoft edge', 'edge', 'browser'], app: 'edge', name: 'Microsoft Edge' },
];

const OPEN_WORDS = ['open', 'launch', 'start', 'go to', 'run'];
const SEARCH_WORDS = ['search for', 'search', 'google', 'look up'];
const PLAY_WORDS = ['play'];

function norm(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[?!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function includesAny(text, list) {
  return list.find((w) => text.includes(norm(w))) || null;
}

function stripWords(text, lists) {
  let out = text;
  for (const w of lists.flat().sort((a, b) => b.length - a.length)) {
    out = out.split(norm(w)).join(' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

function searchUrl(q) {
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

function youtubeSearchUrl(q) {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

function parseCommand(rawText) {
  const text = norm(rawText);
  if (!text) return null;

  // Media / volume keys
  const keyCommands = [
    { re: /(volume up|louder|turn up)/, keys: '[char]175', reply: 'Turned the volume up!', rep: 3 },
    { re: /(volume down|quieter|turn down)/, keys: '[char]174', reply: 'Turned the volume down!', rep: 3 },
    { re: /\b(mute|unmute)\b/, keys: '[char]173', reply: 'Toggled mute!', rep: 1 },
    { re: /(next track|next song|skip)/, keys: '[char]176', reply: 'Skipped to the next track!', rep: 1 },
    { re: /(previous track|previous song)/, keys: '[char]177', reply: 'Went back to the previous track!', rep: 1 },
    { re: /\b(pause|resume|play pause)\b/, keys: '[char]179', reply: 'Play/pause toggled!', rep: 1 },
  ];
  for (const c of keyCommands) {
    if (c.re.test(text)) {
      return { kind: 'keys', keys: c.keys, repeat: c.rep, reply: c.reply, emotion: 'happy' };
    }
  }

  if (/(new tab)/.test(text)) {
    return { kind: 'newtab', reply: 'Opened a new tab in your browser!', emotion: 'happy' };
  }
  if (/(lock (the )?(screen|pc|computer)|lock screen)/.test(text)) {
    return { kind: 'lock', reply: 'Locking the screen!', emotion: 'neutral' };
  }

  // Time & Date
  if (/(what time|current time|^time$)/.test(text)) {
    const t = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    return { kind: 'pet', action: 'wave', reply: `It is ${t} right now.`, emotion: 'curious' };
  }
  if (/(what date|today s date|^date$)/.test(text)) {
    const d = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    return { kind: 'pet', action: 'wave', reply: `Today is ${d}.`, emotion: 'curious' };
  }

  // Timer / Reminder
  const tMatch = text.match(/(?:set\s+(?:a\s+)?)?(?:timer|reminder)\s+(?:for\s+)?(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)?(?:\s+(.*))?/);
  if (tMatch) {
    const num = Math.max(1, Math.min(1440, Number(tMatch[1]) || 10));
    const unit = String(tMatch[2] || '').toLowerCase();
    let mult = 1;
    let unitLabel = 'second';
    if (unit.startsWith('min')) { mult = 60; unitLabel = 'minute'; }
    else if (unit.startsWith('hour') || unit.startsWith('hr')) { mult = 3600; unitLabel = 'hour'; }
    const plural = num === 1 ? unitLabel : `${unitLabel}s`;
    const message = String(tMatch[3] || '').trim() || `Your ${num} ${plural} timer is done!`;
    return {
      kind: 'timer',
      seconds: Math.min(86400, num * mult),
      message,
      action: 'jump',
      reply: `Timer set for ${num} ${plural}!`,
      emotion: 'happy',
    };
  }

  // Weather
  const weatherEn = text.match(/weather(?:\s+(?:in|for)\s+(.+))?$/);
  if (/\bweather\b/.test(text)) {
    const city = (weatherEn && weatherEn[1] ? weatherEn[1] : '').trim();
    return { kind: 'weather', city, action: 'curious', reply: 'Checking the weather...', emotion: 'curious' };
  }

  // Clear / Fix / Reset Face Display
  if (/(clear screen|reset screen|fix screen|close image|show eyes|close game|back to normal)/.test(text)) {
    return { kind: 'pet', action: 'clear-screen', reply: 'Back to normal! Eyes restored!', emotion: 'happy' };
  }

  // Face-screen Mini-Games
  if (/(tic tac toe|tictactoe)/.test(text)) {
    return { kind: 'pet', action: 'ttt-start', reply: "Let's play Tic-Tac-Toe! Pick a square from 1 to 9.", emotion: 'happy' };
  }
  if (/\bsnake\b/.test(text)) {
    return { kind: 'pet', action: 'snake-start', reply: 'Snake started! Use arrow keys or WASD to move (Esc to quit).', emotion: 'happy' };
  }
  if (/\bpong\b/.test(text)) {
    return { kind: 'pet', action: 'pong-start', reply: 'Pong started! Use Up/Down or W/S to move your paddle (Esc to quit).', emotion: 'happy' };
  }
  if (/(simon says|\bsimon\b|memory game|memory lights)/.test(text)) {
    return { kind: 'pet', action: 'simon-start', reply: 'Simon Says started! Repeat the lights using keys 1-4.', emotion: 'curious' };
  }

  // Pomodoro & Music Mode
  if (/(stop pomodoro|end pomodoro)/.test(text)) {
    return { kind: 'pet', action: 'pomodoro-stop', reply: 'Pomodoro timer stopped.', emotion: 'neutral' };
  }
  if (/(pomodoro|focus mode|start focus)/.test(text)) {
    return { kind: 'pet', action: 'pomodoro-start', reply: '25-minute focus timer started! You got this!', emotion: 'curious' };
  }
  if (/(stop music mode)/.test(text)) {
    return { kind: 'pet', action: 'music-mode', styleIndex: 0, reply: 'Music mode turned off.', emotion: 'neutral' };
  }
  if (/(music mode|beat sync)/.test(text)) {
    return { kind: 'pet', action: 'music-mode', styleIndex: 1, reply: 'Music mode ON! Vibing to the beat!', emotion: 'happy' };
  }

  // Wardrobe Accessories & Headphone Colors
  if (/(sunglasses|shades)/.test(text)) {
    return { kind: 'pet', action: 'accessory', accessory: 'sunglasses', reply: 'How do these shades look? 😎', emotion: 'cool' };
  }
  if (/(flower crown)/.test(text)) {
    return { kind: 'pet', action: 'accessory', accessory: 'flowerCrown', reply: 'Spring flower crown equipped! 🌸', emotion: 'happy' };
  }
  if (/(winter beanie|beanie)/.test(text)) {
    return { kind: 'pet', action: 'accessory', accessory: 'winterBeanie', reply: 'Cozy beanie on! 🧶', emotion: 'happy' };
  }
  if (/(party hat)/.test(text)) {
    return { kind: 'pet', action: 'accessory', accessory: 'partyHat', reply: 'Party time! 🎉', emotion: 'excited' };
  }
  if (/(remove hat|remove accessory|no accessory|take off)/.test(text)) {
    return { kind: 'pet', action: 'accessory', accessory: 'none', reply: 'Accessory removed!', emotion: 'neutral' };
  }
  if (/(splash water|cool down)/.test(text)) {
    return { kind: 'pet', action: 'water-cool', reply: 'Ahhh, refreshing! 💦', emotion: 'happy' };
  }
  if (/(headphone|headphones)/.test(text)) {
    const colors = ['yellow', 'purple', 'cyan', 'red', 'green', 'pink'];
    const match = colors.find((c) => text.includes(c));
    if (match) return { kind: 'pet', action: 'hp-color', color: match, reply: `Switched headphones to ${match}!`, emotion: 'happy' };
  }

  // Dice, Coin, Rock-Paper-Scissors
  if (/(roll (?:a )?dice|\bdice\b)/.test(text)) {
    const n = 1 + Math.floor(Math.random() * 6);
    return { kind: 'pet', action: 'jump', reply: `I rolled a ${n}!`, emotion: 'happy' };
  }
  if (/(flip (?:a )?coin|coin flip)/.test(text)) {
    const res = Math.random() < 0.5 ? 'Heads' : 'Tails';
    return { kind: 'pet', action: 'spin', reply: `Coin flip: ${res}!`, emotion: 'happy' };
  }
  if (/(rock paper scissors)/.test(text)) {
    return { kind: 'pet', action: 'wave', reply: 'Pick one: rock, paper, or scissors!', emotion: 'happy' };
  }
  if (['rock', 'paper', 'scissors'].includes(text)) {
    const choices = ['rock', 'paper', 'scissors'];
    const botPick = choices[Math.floor(Math.random() * 3)];
    const icons = { rock: '✊', paper: '✋', scissors: '✌️' };
    let outcome = "It's a tie!";
    let emotion = 'curious';
    if (
      (text === 'rock' && botPick === 'scissors') ||
      (text === 'paper' && botPick === 'rock') ||
      (text === 'scissors' && botPick === 'paper')
    ) {
      outcome = 'You win! Nice!';
      emotion = 'surprised';
    } else if (text !== botPick) {
      outcome = 'I win! GG!';
      emotion = 'happy';
    }
    return {
      kind: 'pet',
      action: 'rps-visual',
      rps: { userIcon: icons[text], botIcon: icons[botPick], label: outcome },
      reply: `You picked ${text}, I picked ${botPick}! ${outcome}`,
      emotion,
    };
  }

  // Desktop Seasons
  if (/(auto season|real season)/.test(text)) {
    return { kind: 'season', season: 'auto', reply: 'Desktop weather synced to the real-world season!', emotion: 'happy' };
  }
  if (/(stop season|turn off season|season off)/.test(text)) {
    return { kind: 'season', season: 'off', reply: 'Desktop season overlay turned off!', emotion: 'happy' };
  }
  if (/\bwinter\b/.test(text)) {
    return {
      kind: 'season',
      season: 'winter',
      reply: "Brrr! Winter is here — grab a snowball from the ground snowbank or give me medicine if I get cold!",
      emotion: 'sad',
    };
  }
  if (/\bspring\b/.test(text)) {
    return { kind: 'season', season: 'spring', reply: 'Spring is here! Cherry blossoms and butterflies!', emotion: 'happy' };
  }
  if (/\bsummer\b/.test(text)) {
    return { kind: 'season', season: 'summer', reply: 'Summer sunshine! Sunglasses on!', emotion: 'cool' };
  }
  if (/\b(autumn|fall)\b/.test(text)) {
    return { kind: 'season', season: 'autumn', reply: 'Autumn leaves are falling across your desktop!', emotion: 'curious' };
  }

  // Winter Snowball Fight
  if (/(throw snow at me|snow my screen|payback|retaliate)/.test(text)) {
    return { kind: 'pet', action: 'snowball-screen', reply: "Haha! My turn! Catch!", emotion: 'laughing' };
  }
  if (/(throw snowball|snowball)/.test(text)) {
    return { kind: 'pet', action: 'snowball', reply: 'Whoa! Cold! Hey, watch the face!', emotion: 'surprised' };
  }

  // Care & Health
  if (/(give medicine|take medicine|\bheal\b|medicine)/.test(text)) {
    return { kind: 'pet', action: 'heal', reply: 'Thanks buddy! Feeling way better already! 😊', emotion: 'happy' };
  }
  if (/(i love you|\bhug\b|you are awesome)/.test(text)) {
    return { kind: 'pet', action: 'love-ermia', reply: "Thanks friend! You're awesome to hang out with! 😊", emotion: 'happy' };
  }
  if (/(are you sick|how is your health|\bhealth\b)/.test(text)) {
    return { kind: 'pet', action: 'health-check', reply: 'Checking my status...', emotion: 'curious' };
  }

  // Expressive Emotions (18 total)
  const emotionTriggers = [
    { re: /\bexcited\b/, emotion: 'excited', reply: 'Woohoo! So excited! ⭐', action: 'jump' },
    { re: /\bwink\b/, emotion: 'wink', reply: 'Wink! 😉', action: 'emotion' },
    { re: /\bdizzy\b/, emotion: 'dizzy', reply: 'Whoa... my head is spinning!', action: 'spin' },
    { re: /\bcool\b/, emotion: 'cool', reply: 'Looking pretty cool, right? 😎', action: 'emotion' },
    { re: /\bconfused\b/, emotion: 'confused', reply: 'Huh? Wait what?', action: 'emotion' },
    { re: /\bshy\b/, emotion: 'shy', reply: 'Aw, shucks! ☺️', action: 'emotion' },
    { re: /\blaugh(ing)?\b/, emotion: 'laughing', reply: 'Hahaha! Good one! 😂', action: 'jump' },
    { re: /\bscared\b/, emotion: 'scared', reply: 'Yikes! You startled me! 😱', action: 'jump' },
    { re: /\bproud\b/, emotion: 'proud', reply: 'Pretty sharp robot, huh? 😌', action: 'emotion' },
    { re: /\bthinking\b/, emotion: 'thinking', reply: 'Hmm, let me think... 🤔', action: 'emotion' },
    { re: /\bangry\b/, emotion: 'angry', reply: 'Hmph! Mildly grumpy mode!', action: 'emotion' },
    { re: /\bsad\b/, emotion: 'sad', reply: 'Aww... feeling a little blue.', action: 'emotion' },
  ];
  for (const et of emotionTriggers) {
    if (et.re.test(text)) {
      return { kind: 'pet', action: et.action, emotion: et.emotion, reply: et.reply };
    }
  }

  // Little Blue Brother: Blue
  if (/(blue mischief|mischief|prank)/.test(text)) {
    return { kind: 'pet', action: 'brother-mischief', emotion: 'happy', reply: 'Hehe! Blue is up to mischief! 😜' };
  }
  if (/(hide brother|hide blue|send blue away)/.test(text)) {
    return { kind: 'pet', action: 'brother-hide', emotion: 'curious', reply: 'Blue went to take a nap!' };
  }
  if (/^(blue|brother)$/.test(text) || /(bring brother|show blue|bring blue|where is blue)/.test(text)) {
    return { kind: 'pet', action: 'brother-show', emotion: 'happy', reply: "Hey! I'm Blue, Mooz's mischievous little brother! 💙😜" };
  }

  // Pet Tricks
  if (/(\bspin\b|do a flip)/.test(text)) {
    return { kind: 'pet', action: 'spin', reply: 'Wheee! Spin!', emotion: 'happy' };
  }
  if (/(\bwave\b|say hi)/.test(text)) {
    return { kind: 'pet', action: 'wave', reply: 'Hey there! 👋', emotion: 'happy' };
  }
  if (/(peekaboo|peek a boo)/.test(text)) {
    return { kind: 'pet', action: 'peekaboo', reply: 'Peek-a-boo! Found you!', emotion: 'surprised' };
  }
  if (/(\bsneeze\b|achoo)/.test(text)) {
    return { kind: 'pet', action: 'sneeze', reply: 'Achoo! Excuse me!', emotion: 'surprised' };
  }
  if (/(\bsing\b|play music)/.test(text)) {
    return { kind: 'pet', action: 'sing', reply: 'Cue the robot jam! 🎵', emotion: 'happy' };
  }
  if (/(chase mouse|follow mouse)/.test(text)) {
    return { kind: 'pet', action: 'chase', reply: 'Move your cursor — I will chase it!', emotion: 'curious' };
  }
  if (/(\bfeed\b|\beat\b)/.test(text)) {
    return { kind: 'pet', action: 'eat', reply: 'Yum yum! Energy restored!', emotion: 'happy' };
  }
  if (/(\bcharge\b)/.test(text)) {
    return { kind: 'pet', action: 'charge', reply: 'Hopping onto my hover charging board...', emotion: 'sleepy' };
  }
  const danceNumMatch = text.match(/dance\s*(?:style|number|#)?\s*(\d{1,2})\b/);
  if (danceNumMatch) {
    const num = Math.max(1, Math.min(20, Number(danceNumMatch[1]) || 1));
    return { kind: 'pet', action: 'dance', styleIndex: num, reply: `Busting out dance move #${num}!`, emotion: 'happy' };
  }
  if (/\bdance\b/.test(text)) {
    return { kind: 'pet', action: 'dance', reply: "Let's dance! Woohoo!", emotion: 'happy' };
  }
  if (/\bjump\b/.test(text)) {
    return { kind: 'pet', action: 'jump', reply: 'Boing!', emotion: 'surprised' };
  }
  if (/\bwalk\b/.test(text)) {
    return { kind: 'pet', action: 'walk', reply: 'Going for a stroll!', emotion: 'curious' };
  }
  if (/(\bsleep\b|good night)/.test(text)) {
    return { kind: 'pet', action: 'sleep', reply: 'Good night... Zzz...', emotion: 'sleepy' };
  }

  // Play on YouTube
  const hasYoutube = includesAny(text, SITES[0].keys);
  const playWord = includesAny(text, PLAY_WORDS);
  if (hasYoutube && playWord) {
    const q = stripWords(text, [SITES[0].keys, PLAY_WORDS, OPEN_WORDS, ['on', 'in', 'from']]);
    if (q) return { kind: 'url', url: youtubeSearchUrl(q), reply: `Searching YouTube for "${q}"!`, emotion: 'happy' };
  }

  // Search
  const searchWord = includesAny(text, SEARCH_WORDS);
  if (searchWord) {
    let q = stripWords(text, [SEARCH_WORDS, ['in google', 'on google', 'about', 'for']]);
    if (hasYoutube) {
      q = stripWords(q, [SITES[0].keys, ['on', 'in']]);
      return { kind: 'url', url: q ? youtubeSearchUrl(q) : SITES[0].url, reply: q ? `Searching YouTube for "${q}"!` : 'Opening YouTube!', emotion: 'curious' };
    }
    if (q) return { kind: 'url', url: searchUrl(q), reply: `Searching Google for "${q}"!`, emotion: 'curious' };
  }

  // Open site / app
  const openWord = includesAny(text, OPEN_WORDS);
  if (openWord || text.split(' ').length <= 2) {
    for (const s of SITES) {
      if (includesAny(text, s.keys)) {
        if (openWord || text.split(' ').length <= 2) {
          return { kind: 'url', url: s.url, reply: `Opening ${s.name}!`, emotion: 'happy' };
        }
      }
    }
    if (openWord) {
      for (const a of APPS) {
        if (includesAny(text, a.keys)) {
          return { kind: 'app', app: a.app, reply: `Opening ${a.name}!`, emotion: 'happy' };
        }
      }
      const dom = text.match(/\b([a-z0-9-]+(\.[a-z0-9-]+)+)\b/);
      if (dom) return { kind: 'url', url: `https://${dom[1]}`, reply: `Opening ${dom[1]}!`, emotion: 'happy' };
    }
  }

  return null;
}

async function executeCommand(cmd, assistant) {
  if (!cmd) return { ok: false, error: 'no command' };
  if (cmd.kind === 'url') return assistant.openUrl(cmd.url);
  if (cmd.kind === 'app') return assistant.openApp(cmd.app);
  if (cmd.kind === 'newtab') return assistant.openNewTab();
  if (cmd.kind === 'keys') return assistant.sendMediaKey(cmd.keys, cmd.repeat || 1);
  if (cmd.kind === 'lock') return assistant.lockScreen();
  if (cmd.kind === 'pet') return { ok: true, reply: cmd.reply, emotion: cmd.emotion };
  if (cmd.kind === 'season') return { ok: true, reply: cmd.reply, emotion: cmd.emotion, season: cmd.season };
  if (cmd.kind === 'timer') return assistant.setReminder(cmd.message, cmd.seconds);
  if (cmd.kind === 'weather') {
    const w = await assistant.getWeather(cmd.city);
    if (!w.ok) return { ok: false, error: w.error };
    return {
      ok: true,
      reply: `Weather in ${w.city}: ${w.tempC}°C (feels like ${w.feelsLikeC}°C), ${w.desc}.`,
      emotion: 'curious',
    };
  }
  return { ok: false, error: 'unsupported command' };
}

module.exports = { parseCommand, executeCommand, norm };
