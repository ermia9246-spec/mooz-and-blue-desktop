import { EmotionEngine } from './emotionEngine.js';
import { RobotEngine } from './robotEngine.js';
import { AnimationEngine } from './animationEngine.js';
import { MouseInteraction } from './mouseInteraction.js';
import { KeyboardInteraction } from './keyboardInteraction.js';
import { VoiceEngine } from './voiceEngine.js';
import { EnergyManager } from './energyManager.js';
import { TicTacToeGame, parseTicTacToeMove } from './ticTacToe.js';
import { SnakeGame, PongGame, SimonGame, PomodoroTimer } from './miniGames.js';

const api = window.emoAPI;
const canvas = document.getElementById('robot-canvas');
const chatBubble = document.getElementById('chat-bubble');
const chatInputBar = document.getElementById('chat-input-bar');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const micBtn = document.getElementById('mic-btn');
const camBtn = document.getElementById('cam-btn');
const closeChatBtn = document.getElementById('close-chat-btn');
const sleepZzz = document.getElementById('sleep-zzz');
const snowballBtn = document.getElementById('snowball-btn');
const fxCanvas = document.getElementById('fx-canvas');
const fxCtx = fxCanvas ? fxCanvas.getContext('2d') : null;
const statusPill = document.getElementById('status-pill');
const wardrobeBtn = document.getElementById('wardrobe-btn');
const wardrobePopover = document.getElementById('wardrobe-popover');
const blueChatToggleBtn = document.getElementById('blue-chat-toggle-btn');
const blueChatBubble = document.getElementById('blue-chat-bubble');
const blueChatInputBar = document.getElementById('blue-chat-input-bar');
const blueChatInput = document.getElementById('blue-chat-input');
const blueMicBtn = document.getElementById('blue-mic-btn');
const blueSendBtn = document.getElementById('blue-send-btn');
const blueCloseBtn = document.getElementById('blue-close-btn');

let blueChatOpen = false;
let blueBubbleTimer = null;
let blueTalking = false;
let blueTalkLevel = 0;

function showBlueBubble(text, autoHideMs = 7000) {
  if (!text || !blueChatBubble) return;
  blueChatBubble.textContent = text;
  blueChatBubble.classList.add('visible');
  if (blueBubbleTimer) clearTimeout(blueBubbleTimer);
  if (autoHideMs > 0 && !blueChatOpen) {
    blueBubbleTimer = setTimeout(() => {
      blueChatBubble.classList.remove('visible');
    }, autoHideMs);
  }
}

function setBlueChatOpen(open) {
  blueChatOpen = Boolean(open);
  blueChatInputBar?.classList.toggle('visible', blueChatOpen);
  mouse.setChatOpen(chatOpen || blueChatOpen);
  if (blueChatOpen) {
    if (blueBubbleTimer) clearTimeout(blueBubbleTimer);
    api.focusRobot();
    setTimeout(() => blueChatInput?.focus(), 30);
    animation.markActivity();
  } else {
    blueChatInput?.blur();
  }
}

async function submitBlueChat(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  if (blueChatInput) blueChatInput.value = '';
  animation.markActivity();
  robot.triggerBrotherPrank('giggle', 1.8);
  showBlueBubble('Blue is thinking...', 0);
  try {
    const reply = await api.sendChat(clean, 'blue');
    showBlueBubble(reply.text, blueChatOpen ? 0 : 9000);
    voice.speak(reply.text, false, 'blue');
  } catch (err) {
    showBlueBubble(`Oops: ${err.message}`, 7000);
  }
}

if (blueChatToggleBtn) {
  blueChatToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!robot.brotherVisible) robot.setBrotherVisible(true);
    setBlueChatOpen(!blueChatOpen);
  });
}
blueSendBtn?.addEventListener('click', () => submitBlueChat(blueChatInput?.value || ''));
blueCloseBtn?.addEventListener('click', () => {
  setBlueChatOpen(false);
  blueChatBubble?.classList.remove('visible');
});
blueChatInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitBlueChat(blueChatInput.value);
  } else if (e.key === 'Escape') {
    setBlueChatOpen(false);
  }
});
blueMicBtn?.addEventListener('click', async () => {
  if (!blueChatOpen) setBlueChatOpen(true);
  if (!voice.isRecording) {
    const started = await voice.startRecording();
    if (!started.ok) { showBlueBubble(started.error, 6000); return; }
    blueMicBtn.classList.add('recording');
    showBlueBubble('Blue is listening... click mic again when done!', 0);
  } else {
    blueMicBtn.classList.remove('recording');
    showBlueBubble('Transcribing...', 0);
    const res = await voice.stopAndTranscribe();
    if (!res.ok) { showBlueBubble(res.error, 7000); return; }
    if (res.text) await submitBlueChat(res.text);
    else showBlueBubble("Didn't catch that, try again!", 4000);
  }
});

const emotion = new EmotionEngine('neutral');
const robot = new RobotEngine(canvas);
const energy = new EnergyManager({ drainMinutes: 45, lowAt: 15, chargeSeconds: 40 });
const ttt = new TicTacToeGame();
const snakeGame = new SnakeGame();
const pongGame = new PongGame();
const simonGame = new SimonGame((snap) => robot.setFaceGameState('simon', snap));
const pomodoro = new PomodoroTimer((finishedPhase) => {
  animation.triggerJump();
  voice.playRobotChirp(finishedPhase === 'focus' ? 'happy' : 'curious');
  const msg =
    finishedPhase === 'focus'
      ? 'Awesome job! 25-minute focus session done — take a 5-minute break!'
      : 'Break is over! Ready to jump back in?';
  showBubble(msg, 10000);
  voice.speak(msg);
});

let musicMode = false;
let lastStatusUpdateTs = 0;

function stopAllGames() {
  ttt.stop();
  snakeGame.stop();
  pongGame.stop();
  simonGame.stop();
}

function handleGameKey(key) {
  const k = String(key || '').toLowerCase();
  if (k === 'escape') {
    if (snakeGame.active || pongGame.active || simonGame.active || ttt.active) {
      stopAllGames();
      robot.clearFaceDisplay();
      return true;
    }
    if (wardrobePopover?.classList.contains('visible')) {
      wardrobePopover.classList.remove('visible');
      return true;
    }
    return false;
  }
  if (snakeGame.active) {
    if (k === 'arrowup' || k === 'w') { snakeGame.setDirection(0, -1); return true; }
    if (k === 'arrowdown' || k === 's') { snakeGame.setDirection(0, 1); return true; }
    if (k === 'arrowleft' || k === 'a') { snakeGame.setDirection(-1, 0); return true; }
    if (k === 'arrowright' || k === 'd') { snakeGame.setDirection(1, 0); return true; }
  }
  if (pongGame.active) {
    if (k === 'arrowup' || k === 'w') { pongGame.movePlayer(-0.1); return true; }
    if (k === 'arrowdown' || k === 's') { pongGame.movePlayer(0.1); return true; }
  }
  if (simonGame.active && ['1', '2', '3', '4'].includes(k)) {
    const res = simonGame.press(Number(k));
    if (res?.gameOver) {
      voice.playRobotChirp('sad');
      showBubble(`Nice try! Memory streak: ${res.round} rounds!`, 6000);
    } else if (res?.roundCleared) {
      voice.playRobotChirp('happy');
    } else if (res?.ok) {
      voice.playRobotChirp('curious');
    }
    return true;
  }
  return false;
}

if (wardrobeBtn && wardrobePopover) {
  wardrobeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    wardrobePopover.classList.toggle('visible');
  });
  wardrobePopover.addEventListener('click', (e) => {
    e.stopPropagation();
    const accBtn = e.target.closest('[data-acc]');
    if (accBtn) {
      const acc = accBtn.dataset.acc;
      robot.setAccessory(acc);
      voice.playRobotChirp('happy');
      showBubble(acc === 'none' ? 'Accessory removed!' : 'How do we look? 😎', 4000);
    }
    const hpBtn = e.target.closest('[data-hp]');
    if (hpBtn) {
      robot.setHeadphoneColor(hpBtn.dataset.hp);
      voice.playRobotChirp('curious');
    }
  });
}

let isPaused = false;
let fpsCap = 30;
let rafId = null;
let lastFrameTs = 0;
let bubbleTimer = null;
let chatOpen = false;
let movingWalk = false;
let currentBounds = null;
let frameCount = 0;

function showBubble(text, autoHideMs = 7500) {
  if (!text) return;
  chatBubble.textContent = text;
  chatBubble.classList.add('visible');
  if (bubbleTimer) clearTimeout(bubbleTimer);
  if (autoHideMs > 0 && !chatOpen) {
    bubbleTimer = setTimeout(() => {
      chatBubble.classList.remove('visible');
    }, autoHideMs);
  }
}

async function handleWalkMove(dx, dy) {
  if (movingWalk) return;
  movingWalk = true;
  try {
    const b = await api.getRobotBounds();
    if (b) {
      currentBounds = b;
      const targetX = b.x + dx;
      const wa = b.workArea;
      const minX = wa.x;
      const maxX = Math.max(wa.x, wa.x + wa.width - b.width);
      if (targetX <= minX || targetX >= maxX) {
        animation.flipWalkDirection();
      }
      await api.moveRobotTo(targetX, b.y + dy);
    }
  } finally {
    movingWalk = false;
  }
}

const animation = new AnimationEngine({
  robotEngine: robot,
  energyManager: energy,
  emotionEngine: emotion,
  onMoveDelta: handleWalkMove,
  onStateChange: (st) => {
    sleepZzz.classList.toggle('visible', st === 'sleep');
  },
});

const voice = new VoiceEngine({
  api,
  onTalkingChange: (talking, speaker = 'mooz') => {
    if (speaker === 'blue') {
      animation.setTalking(false);
      blueTalking = Boolean(talking);
    } else {
      blueTalking = false;
      animation.setTalking(Boolean(talking));
    }
  },
});

function setChatOpen(open) {
  chatOpen = Boolean(open);
  chatInputBar.classList.toggle('visible', chatOpen);
  mouse.setChatOpen(chatOpen || blueChatOpen);
  if (chatOpen) {
    if (bubbleTimer) clearTimeout(bubbleTimer);
    api.focusRobot();
    setTimeout(() => chatInput.focus(), 30);
    animation.markActivity();
  } else {
    chatInput.blur();
  }
}

async function lookWithCamera(question) {
  showBubble('Taking a look...', 0);
  emotion.setEmotion('curious', 8000);
  const shot = await voice.captureFrame();
  if (!shot.ok) {
    showBubble(shot.error, 7000);
    emotion.setEmotion('sad', 3000);
    return;
  }
  const reply = await api.describeImage(question, shot.base64);
  showBubble(reply.text, chatOpen ? 0 : 12000);
  if (reply.emotion) emotion.setEmotion(reply.emotion);
  voice.speak(reply.text);
}

const SEE_RE = /(look at me|what do you see|can you see me|webcam|camera)/i;
const PHOTO_RE = /(take\s*(?:a\s*)?photo|selfie)/i;
const SHOW_IMAGE_RE = /show\s+(?:me\s+)?(?:a\s+)?(?:picture|image|photo)\s+of\s+(.+)/i;

async function showQueryOnScreen(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) return;
  ttt.stop();
  showBubble(`Searching for "${query}"...`, 0);
  emotion.setEmotion('curious', 8000);
  const res = await api.fetchDisplayImage(query);
  if (!res?.ok || !res.dataUrl) {
    showBubble(res?.error || 'Could not find an image for that.', 7000);
    emotion.setEmotion('sad', 3000);
    return;
  }
  const shown = await robot.setFaceImage(res.dataUrl, res.caption || query);
  if (shown) {
    voice.playRobotChirp('happy');
    animation.triggerJump();
    showBubble(`Showing "${query}" on my screen! Say "clear screen" to return to my eyes.`, 10000);
  } else {
    showBubble('Failed to display image on screen.', 6000);
  }
}

async function takeSelfie() {
  ttt.stop();
  showBubble('Smile! 3, 2, 1...', 0);
  emotion.setEmotion('happy', 5000);
  voice.playRobotChirp('surprised');
  const shot = await voice.captureFrame();
  if (!shot.ok) {
    showBubble(shot.error, 7000);
    emotion.setEmotion('sad', 3000);
    return;
  }
  await robot.setFaceImage(`data:image/jpeg;base64,${shot.base64}`, 'Your selfie!');
  const saved = await api.savePhoto(shot.base64);
  animation.triggerJump();
  voice.playRobotChirp('love');
  const msg = saved?.ok
    ? 'Snap! Photo shown on my screen and saved to Pictures/Mooz Photos!'
    : 'Snap! Photo shown on my screen!';
  showBubble(msg, 10000);
  voice.speak(msg);
}

async function submitChat(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  chatInput.value = '';
  animation.markActivity();

  // Active Tic-Tac-Toe move handling
  const isClearPhrase = /(clear screen|reset screen|fix screen|close image|show eyes|close game|back to normal)/i.test(clean);
  if (ttt.active && !isClearPhrase) {
    const moveIdx = parseTicTacToeMove(clean);
    if (moveIdx >= 0) {
      const outcome = ttt.playUserMove(moveIdx);
      if (outcome.snapshot) robot.setTicTacToeBoard(outcome.snapshot);
      if (outcome.finished) {
        emotion.setEmotion(outcome.outcome === 'lose' ? 'happy' : outcome.outcome === 'win' ? 'surprised' : 'curious', 5000);
        voice.playRobotChirp(outcome.outcome === 'lose' ? 'happy' : 'surprised');
        if (outcome.outcome === 'lose') animation.triggerJump();
      } else {
        voice.playRobotChirp('curious');
      }
      showBubble(outcome.message, 10000);
      voice.speak(outcome.message);
      return;
    }
  }

  if (PHOTO_RE.test(clean)) {
    await takeSelfie();
    return;
  }
  const showMatch = clean.match(SHOW_IMAGE_RE);
  if (showMatch) {
    const q = (showMatch[1] || showMatch[2] || '').trim();
    if (q) {
      await showQueryOnScreen(q);
      return;
    }
  }
  if (SEE_RE.test(clean)) {
    await lookWithCamera(clean);
    return;
  }
  emotion.setEmotion('curious', 5000);
  showBubble('Thinking...', 0);

  try {
    const reply = await api.sendChat(clean, 'mooz');
    showBubble(reply.text, chatOpen ? 0 : 9000);
    if (reply.emotion) emotion.setEmotion(reply.emotion);
    voice.speak(reply.text, false, 'mooz');
  } catch (err) {
    showBubble(`Oops: ${err.message}`, 7000);
    emotion.setEmotion('sad', 4000);
  }
}

const mouse = new MouseInteraction({
  canvas,
  robotEngine: robot,
  animationEngine: animation,
  emotionEngine: emotion,
  api,
  onDoubleClick: (isBrother) => {
    if (isBrother) setBlueChatOpen(!blueChatOpen);
    else setChatOpen(!chatOpen);
  },
  onClickCount: () => voice.playRobotChirp('surprised'),
  onBrotherClick: () => {
    const pranks = ['giggle', 'spin', 'spotlight', 'hide'];
    const p = pranks[Math.floor(Math.random() * pranks.length)];
    robot.triggerBrotherPrank(p, 2.2);
    voice.playRobotChirp('happy');
    showBlueBubble("Hehe! I'm Blue! Stop tickling me! 😜", 4500);
  },
  onPet: () => {
    const wasSick = energy.isSick();
    energy.care(25);
    voice.playRobotChirp('love');
    if (wasSick && !energy.isSick()) {
      showBubble('Thanks buddy! Feeling way better now! 😊', 7000);
    } else if (wasSick) {
      showBubble(`Thanks for taking care of me... feeling better (${Math.round(energy.health)}%)!`, 6000);
    }
  },
});

// ---- Winter Snowball Throw FX ----
const snowProjectiles = [];
const snowParticles = [];
let lastFxTs = 0;
const SNOW_REPLIES = [
  'Whoa! That was cold! Watch the face!',
  'Hey! Right in the screen! Payback time!',
  'Brrr! Nice aim!',
  'Ack! Snow in my eyes!',
];
let snowHitCount = 0;
let retaliateTimer = null;

function moozThrowSnowAtMonitor() {
  if (retaliateTimer) {
    clearTimeout(retaliateTimer);
    retaliateTimer = null;
  }
  emotion.setEmotion('happy', 2600);
  animation.triggerJump();
  voice.playRobotChirp('happy');
  showBubble("Haha! My turn! Catch! ☃️", 4500);
  api.triggerMoozThrowAtScreen?.();
}

function resizeFxCanvas() {
  if (!fxCanvas) return;
  fxCanvas.width = window.innerWidth;
  fxCanvas.height = window.innerHeight;
}

function updateSnowballButtonVisibility() {
  if (!snowballBtn) return;
  const isWinter = resolveLocalSeason(lastSettings?.general?.season) === 'winter';
  snowballBtn.classList.toggle('visible', isWinter);
}

function spawnSnowBurst(x, y) {
  for (let i = 0; i < 24; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 90 + Math.random() * 210;
    snowParticles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 65,
      r: 2.5 + Math.random() * 4.5,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.4,
      icy: i % 3 === 0,
    });
  }
}

function throwSnowball() {
  if (!fxCanvas || !fxCtx) return;
  resizeFxCanvas();
  const w = fxCanvas.width || 320;
  const h = fxCanvas.height || 420;
  const fromLeft = Math.random() < 0.5;
  const startX = fromLeft ? -22 : w + 22;
  const startY = h * (0.28 + Math.random() * 0.34);
  const targetX = w * (0.44 + Math.random() * 0.14);
  const targetY = h * (0.44 + Math.random() * 0.08);
  snowProjectiles.push({
    startX,
    startY,
    targetX,
    targetY,
    t: 0,
    duration: 0.32,
  });
  animation.markActivity();
}

function triggerSnowballImpact(px, py) {
  const w = fxCanvas ? fxCanvas.width || 320 : 320;
  const h = fxCanvas ? fxCanvas.height || 420 : 420;
  const x = typeof px === 'number' ? px : w * (0.46 + Math.random() * 0.08);
  const y = typeof py === 'number' ? py : h * (0.46 + Math.random() * 0.06);
  resizeFxCanvas();
  spawnSnowBurst(x, y);
  robot.setSnowSplat(2800);
  emotion.setEmotion('surprised', 2400);
  animation.triggerJump();
  voice.playRobotChirp('surprised');
  const line = SNOW_REPLIES[Math.floor(Math.random() * SNOW_REPLIES.length)];
  showBubble(line, 4500);

  // Playful retaliation: Mooz throws snow RIGHT back at your monitor!
  snowHitCount++;
  const isWinter = resolveLocalSeason(lastSettings?.general?.season) === 'winter';
  if (isWinter && (snowHitCount % 2 === 0 || Math.random() < 0.4)) {
    if (retaliateTimer) clearTimeout(retaliateTimer);
    retaliateTimer = setTimeout(moozThrowSnowAtMonitor, 1300);
  }
}

function tickSnowFx(ts) {
  if (!fxCtx || !fxCanvas) return;
  const dt = lastFxTs > 0 ? Math.min(0.05, (ts - lastFxTs) / 1000) : 1 / 60;
  lastFxTs = ts;
  if (snowProjectiles.length === 0 && snowParticles.length === 0) return;

  fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);

  // Flying snowballs with parabolic arc
  for (let i = snowProjectiles.length - 1; i >= 0; i--) {
    const p = snowProjectiles[i];
    p.t += dt / p.duration;
    if (p.t >= 1) {
      snowProjectiles.splice(i, 1);
      triggerSnowballImpact(p.targetX, p.targetY);
      continue;
    }
    const u = p.t;
    const x = p.startX + (p.targetX - p.startX) * u;
    const y = p.startY + (p.targetY - p.startY) * u - Math.sin(u * Math.PI) * 58;
    const r = 20 - u * 7;

    fxCtx.save();
    fxCtx.shadowColor = 'rgba(130, 210, 255, 0.9)';
    fxCtx.shadowBlur = 12;
    const grad = fxCtx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.7, '#dff2ff');
    grad.addColorStop(1, '#9fd0f5');
    fxCtx.fillStyle = grad;
    fxCtx.beginPath();
    fxCtx.arc(x, y, r, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // Bursting snow particles on impact
  for (let i = snowParticles.length - 1; i >= 0; i--) {
    const pt = snowParticles[i];
    pt.life += dt;
    if (pt.life >= pt.maxLife) {
      snowParticles.splice(i, 1);
      continue;
    }
    pt.vy += 420 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
    fxCtx.save();
    fxCtx.globalAlpha = alpha;
    fxCtx.fillStyle = pt.icy ? '#b8e8ff' : '#ffffff';
    fxCtx.beginPath();
    fxCtx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }
}

if (snowballBtn) {
  snowballBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    throwSnowball();
  });
}

const keyboard = new KeyboardInteraction({
  animationEngine: animation,
  onToggleChat: () => setChatOpen(!chatOpen),
  onCloseChat: () => setChatOpen(false),
  onOpenPanel: () => api.openPanel('general'),
  onThrowSnowball: throwSnowball,
  onGameKey: handleGameKey,
});

// Chat UI events
sendBtn.addEventListener('click', () => submitChat(chatInput.value));
camBtn.addEventListener('click', () => lookWithCamera(chatInput.value || ''));
closeChatBtn.addEventListener('click', () => {
  setChatOpen(false);
  chatBubble.classList.remove('visible');
});
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitChat(chatInput.value);
  } else if (e.key === 'Escape') {
    setChatOpen(false);
  }
});

async function toggleMic() {
  if (!chatOpen) setChatOpen(true);
  if (!voice.isRecording) {
    const started = await voice.startRecording();
    if (!started.ok) {
      showBubble(started.error, 6000);
      return;
    }
    micBtn.classList.add('recording');
    robot.setStatusOrb(true, 0xff5d7a);
    showBubble('Listening... click the mic button (or Ctrl+Alt+M) again when done.', 0);
  } else {
    micBtn.classList.remove('recording');
    robot.setStatusOrb(false);
    showBubble('Transcribing...', 0);
    const res = await voice.stopAndTranscribe();
    if (!res.ok) {
      showBubble(res.error, 7000);
      return;
    }
    if (res.text) {
      await submitChat(res.text);
    } else {
      showBubble("Didn't catch that, please try again.", 4000);
    }
  }
}

micBtn.addEventListener('click', toggleMic);
api.onToggleMic(toggleMic);

// Apply settings from main process
let lastSettings = null;
function resolveLocalSeason(mode) {
  if (!mode || mode === 'auto') {
    const now = new Date();
    const md = (now.getMonth() + 1) * 100 + now.getDate();
    if (md >= 321 && md <= 621) return 'spring';
    if (md >= 622 && md <= 922) return 'summer';
    if (md >= 923 && md <= 1221) return 'autumn';
    return 'winter';
  }
  return mode;
}

function applySettings(pub) {
  if (!pub) return;
  lastSettings = pub;
  if (pub.general) {
    fpsCap = pub.general.fpsCap === 60 ? 60 : 30;
    animation.setWalkEnabled(Boolean(pub.general.walkAround));
    animation.setSleepTimeoutMinutes(pub.general.sleepTimeoutMinutes);
    if (resolveLocalSeason(pub.general.season) === 'winter') {
      energy.health = Math.min(energy.health, 30);
      animation.triggerSick();
      robot.setSickGear?.(true);
    }
    updateSnowballButtonVisibility();
  }
  if (pub.voice) {
    voice.updateSettings(pub.voice);
    setHandsFree(Boolean(pub.voice.handsFree));
  }
}

// ---- Hands-free voice conversation (strict separate routing for Mooz vs Blue!) ----
const BLUE_WAKE_RE = /(?:^|[\s,.!?])(blue)(?=$|[\s,.!?])/i;
const MOOZ_WAKE_RE = /(?:^|[\s,.!?])(mooz|moz|muz|mouz|muze|muse|moose)(?=$|[\s,.!?])/i;
const WAKE_RE = /(?:^|[\s,.!?])(mooz|moz|muz|mouz|muze|muse|moose|blue|hey)(?=$|[\s,.!?])/i;
let handsFreeOn = false;
let conversationUntil = 0;
let activeConversationSpeaker = 'mooz';
let orbTimer = null;

function onVoiceDetected() {
  animation.markActivity();
  if (animation.state === 'sleep') return;
  emotion.setEmotion('surprised', 900);
  robot.setStatusOrb(true, 0x7dffb0);
  if (orbTimer) clearTimeout(orbTimer);
  orbTimer = setTimeout(() => robot.setStatusOrb(false), 2500);
}

async function onHeardUtterance(result) {
  robot.setStatusOrb(false);
  if (!result?.ok) {
    if (result?.error) showBubble(result.error, 9000);
    return;
  }
  const heard = String(result.text || '')
    .replace(/\[?silence\]?/gi, '')
    .replace(/^[\s.,!?\-_*~]+$/, '')
    .trim();
  if (!heard || heard.length < 2) return;
  const inConversation = Date.now() < conversationUntil;
  const wokeBlue = BLUE_WAKE_RE.test(heard);
  const wokeMooz = MOOZ_WAKE_RE.test(heard);
  const wokeAny = wokeBlue || wokeMooz || WAKE_RE.test(heard);
  if (!inConversation && !wokeAny) return;
  const targetSpeaker = wokeBlue && !wokeMooz ? 'blue' : wokeMooz ? 'mooz' : activeConversationSpeaker;
  activeConversationSpeaker = targetSpeaker;
  const command = heard
    .replace(BLUE_WAKE_RE, '')
    .replace(MOOZ_WAKE_RE, '')
    .replace(/^(hey)/i, '')
    .replace(/^[\s,.!?]+/, '')
    .trim();
  conversationUntil = Date.now() + 25000;
  if (!command) {
    if (targetSpeaker === 'blue') {
      robot.triggerBrotherPrank('giggle', 1.6);
      voice.playRobotChirp('happy');
      showBlueBubble("Yeah? I'm Blue, listening! 💙", 6000);
      voice.speak("Yeah? I'm Blue, listening!", true, 'blue');
    } else {
      emotion.setEmotion('happy', 3000);
      animation.triggerJump();
      voice.playRobotChirp('happy');
      showBubble("Yeah? I'm listening!", 8000);
      voice.speak("Yeah? I'm listening!", true, 'mooz');
    }
    return;
  }
  if (targetSpeaker === 'blue') {
    showBlueBubble(`«${command}»`, 3000);
    await submitBlueChat(command);
  } else {
    showBubble(`«${command}»`, 3000);
    await submitChat(command);
  }
  conversationUntil = Date.now() + 25000;
}

async function setHandsFree(on) {
  if (on === handsFreeOn) return;
  handsFreeOn = on;
  if (on) {
    const hasKey = Boolean(lastSettings?.voice?.hasSttKey) ||
      (lastSettings?.ai?.hasApiKey && ['openai', 'groq', 'gemini'].includes(lastSettings?.ai?.provider));
    if (!hasKey) {
      showBubble('Voice listening needs a free Gemini, Groq, or OpenAI key: Settings → AI Brain', 14000);
      emotion.setEmotion('sad', 3000);
    }
    const r = await voice.startListening({
      onVoiceStart: onVoiceDetected,
      onUtterance: onHeardUtterance,
      onError: (m) => showBubble(m, 5000),
    });
    if (!r.ok) {
      handsFreeOn = false;
      showBubble(r.error, 7000);
    }
  } else {
    voice.stopListening();
  }
}

api.getSettings().then(applySettings).catch(() => {});
api.onSettingsUpdated(applySettings);

api.onCursor((pt) => {
  if (!pt) return;
  animation.setLookTarget(pt.relX, pt.relY);
});

api.onPauseState(({ paused }) => {
  isPaused = Boolean(paused);
  if (isPaused) {
    stopLoop();
  } else {
    startLoop();
  }
});

api.onRobotAction(({ action, emotion: em, styleIndex, season, accessory, color, eventType, appName, rps }) => {
  if (em) emotion.setEmotion(em);
  switch (action) {
    case 'brother-show':
      robot.setBrotherVisible(true);
      emotion.setEmotion('happy', 4000);
      animation.triggerWave();
      voice.playRobotChirp('happy');
      showBubble('Blue, Mooz’s mischievous little brother, is here! 💙😜', 5500);
      break;
    case 'brother-hide':
      robot.setBrotherVisible(false);
      emotion.setEmotion('curious', 3000);
      showBubble('Blue went to take a nap! Say "show Blue" anytime.', 4500);
      break;
    case 'brother-mischief':
      runBlueMischief();
      break;
    case 'season': {
      updateSnowballButtonVisibility();
      if (season === 'winter') {
        energy.health = Math.min(energy.health, 30);
        energy._save?.(true);
        animation.triggerSick();
        voice.playRobotChirp('sad');
        showBubble("Oh no! Winter is here and it's snowing across your desktop... I'm freezing! Give me medicine or grab a snowball ❄️!", 11000);
      } else if (season === 'spring') {
        robot.setAccessory('flowerCrown');
        if (energy.isSick()) { energy.care(100); animation.triggerHeal(); } else animation.triggerWave();
        voice.playRobotChirp('happy');
      } else if (season === 'summer') {
        robot.setAccessory('sunglasses');
        if (energy.isSick()) { energy.care(100); animation.triggerHeal(); } else animation.triggerWave();
        voice.playRobotChirp('happy');
      } else if (season === 'autumn') {
        robot.setAccessory('none');
        if (energy.isSick()) { energy.care(100); animation.triggerHeal(); } else animation.triggerWave();
        voice.playRobotChirp('happy');
      }
      break;
    }
    case 'season-event': {
      if (eventType === 'flower-crown') {
        robot.setAccessory('flowerCrown');
        emotion.setEmotion('love', 4000);
        animation.triggerJump();
        voice.playRobotChirp('happy');
        showBubble('You caught the butterfly! Spring flower crown equipped! 🌸', 5000);
      } else if (eventType === 'beach-ball') {
        emotion.setEmotion('happy', 3000);
        animation.triggerJump();
        voice.playRobotChirp('surprised');
        showBubble('Woohoo! Nice kick! 🏖️', 4500);
      } else if (eventType === 'leaf-toss') {
        emotion.setEmotion('surprised', 3000);
        animation.triggerSpin();
        voice.playRobotChirp('surprised');
        showBubble('Hey! Caught in an autumn leaf storm! 🍂', 4500);
      }
      break;
    }
    case 'snake-start':
      stopAllGames();
      robot.setFaceGameState('snake', snakeGame.start());
      voice.playRobotChirp('happy');
      showBubble('Snake started! Use Arrow keys or WASD (Esc to close).', 5500);
      break;
    case 'pong-start':
      stopAllGames();
      robot.setFaceGameState('pong', pongGame.start());
      voice.playRobotChirp('happy');
      showBubble('Pong started! Use ↑ and ↓ to move your paddle (Esc to close).', 5500);
      break;
    case 'simon-start':
      stopAllGames();
      simonGame.start();
      voice.playRobotChirp('curious');
      showBubble('Simon Says! Repeat the color sequence with keys 1-4 (Esc to close).', 5500);
      break;
    case 'rps-visual':
      if (rps) {
        stopAllGames();
        robot.setFaceGameState('rps', rps);
        setTimeout(() => {
          if (robot.displayMode === 'rps') robot.clearFaceDisplay();
        }, 3800);
      }
      break;
    case 'pomodoro-start':
      pomodoro.startFocus(25);
      emotion.setEmotion('curious', 4000);
      voice.playRobotChirp('happy');
      break;
    case 'pomodoro-stop':
      pomodoro.stop();
      robot.setPomodoroHud(null);
      voice.playRobotChirp('neutral');
      break;
    case 'accessory':
      robot.setAccessory(accessory || 'none');
      voice.playRobotChirp('happy');
      break;
    case 'hp-color':
      robot.setHeadphoneColor(color || 'yellow');
      voice.playRobotChirp('curious');
      break;
    case 'water-cool':
      robot.setAccessory('sunglasses');
      emotion.setEmotion('happy', 3500);
      animation.triggerJump();
      voice.playRobotChirp('surprised');
      showBubble('Ahhh, so refreshing! 💦', 4500);
      break;
    case 'music-mode':
      musicMode = Boolean(styleIndex !== 0);
      if (musicMode) animation.triggerDance(6.0);
      voice.playRobotChirp('happy');
      break;
    case 'app-react':
      if (appName === 'minecraft') {
        emotion.setEmotion('happy', 4000);
        animation.triggerJump();
        showBubble('Minecraft is open! Have fun building! ⛏️', 5000);
      } else if (appName === 'roblox') {
        emotion.setEmotion('happy', 4000);
        animation.triggerJump();
        showBubble('Roblox time! Have fun! 🎮', 5000);
      } else if (appName === 'music') {
        if (!musicMode) {
          musicMode = true;
          animation.triggerDance(4.0);
          showBubble('Vibing to your music! 🎵', 4500);
        }
      } else if (appName === 'code') {
        emotion.setEmotion('curious', 4000);
        showBubble('Coding time! Say "pomodoro" if you want a focus timer!', 5000);
      }
      break;
    case 'snowball':
      throwSnowball();
      break;
    case 'snowball-hit':
      triggerSnowballImpact();
      break;
    case 'snowball-screen':
      moozThrowSnowAtMonitor();
      break;
    case 'screen-cleared':
      emotion.setEmotion('happy', 3500);
      animation.triggerJump();
      voice.playRobotChirp('happy');
      showBubble('Haha! You finally wiped your screen clean! 😄', 5000);
      break;
    case 'dance': {
      const style = animation.triggerDance(5.5, styleIndex || null);
      showBubble(`Dance: ${style.name} (${animation.danceStyleIndex + 1}/20)!`, 4500);
      break;
    }
    case 'ttt-start': {
      const snap = ttt.start();
      robot.setTicTacToeBoard(snap);
      voice.playRobotChirp('happy');
      break;
    }
    case 'clear-screen':
      stopAllGames();
      robot.clearFaceDisplay();
      voice.playRobotChirp('happy');
      break;
    case 'walk':
      animation.triggerWalk(4.2);
      break;
    case 'jump':
      animation.triggerJump();
      break;
    case 'sleep':
      animation.triggerSleep();
      break;
    case 'spin':
      animation.triggerSpin();
      voice.playRobotChirp('happy');
      break;
    case 'wave':
      animation.triggerWave();
      voice.playRobotChirp('happy');
      break;
    case 'peekaboo':
      animation.triggerPeekaboo();
      voice.playRobotChirp('surprised');
      break;
    case 'sneeze':
      animation.triggerSneeze();
      voice.playRobotChirp('surprised');
      break;
    case 'eat':
      energy.care(40);
      animation.triggerEat();
      voice.playRobotChirp('love');
      break;
    case 'heal':
      animation.triggerHeal();
      voice.playRobotChirp('love');
      break;
    case 'love-ermia':
      energy.care(30);
      emotion.setEmotion('love', 6000);
      animation.triggerWave();
      voice.playRobotChirp('love');
      break;
    case 'health-check': {
      const hp = Math.round(energy.health);
      const msg = energy.isSick()
        ? `Hey... I'm not feeling well (health: ${hp}%). Could you give me medicine or pet me?`
        : `Feeling great! Health: ${hp}%, Energy: ${Math.round(energy.energy)}%!`;
      emotion.setEmotion(energy.isSick() ? 'sad' : 'happy', 5000);
      showBubble(msg, 9000);
      voice.speak(msg);
      break;
    }
    case 'chase':
      animation.triggerChase(7.0);
      voice.playRobotChirp('curious');
      break;
    case 'charge':
      animation.triggerCharge();
      voice.playRobotChirp('sleepy');
      break;
    case 'sing':
      animation.triggerDance(5.5);
      voice.playRobotSong();
      break;
    case 'emotion':
      if (em) emotion.setEmotion(em);
      break;
  }
});

api.onToggleChat(() => {
  setChatOpen(!chatOpen);
});

api.onReminder((rem) => {
  animation.markActivity();
  emotion.setEmotion('surprised', 5000);
  animation.triggerJump();
  showBubble(`Reminder: ${rem.message}`, 10000);
  voice.speak(`Reminder: ${rem.message}`);
});

// Resize observer keeps Three.js projection crisp across scale changes
function handleResize() {
  robot.resize(window.innerWidth, window.innerHeight);
  robot.render();
  resizeFxCanvas();
}
window.addEventListener('resize', handleResize);
handleResize();

// Render loop capped to fpsCap (30 or 60 FPS); fully halted when paused
function tick(ts) {
  if (isPaused) {
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(tick);

  const minInterval = 1000 / Math.max(15, fpsCap);
  if (ts - lastFrameTs < minInterval) return;

  const dt = lastFrameTs > 0 ? (ts - lastFrameTs) / 1000 : 1 / 30;
  lastFrameTs = ts;

  mouse.tickDragVisual();
  if (snakeGame.active && snakeGame.tick(dt)) {
    robot.setFaceGameState('snake', snakeGame.snapshot());
  }
  if (pongGame.active && pongGame.tick(dt)) {
    robot.setFaceGameState('pong', pongGame.snapshot());
  }
  const pomHud = pomodoro.tick(dt);
  robot.setPomodoroHud(pomHud);
  if (musicMode && animation.state === 'idle' && robot.headGroup) {
    robot.headGroup.position.y = 0.62 + Math.sin(ts * 0.011) * 0.04;
    if (robot.matHpCyan) {
      robot.matHpCyan.emissiveIntensity = 0.55 + Math.abs(Math.sin(ts * 0.008)) * 0.9;
    }
  }
  if (statusPill && ts - lastStatusUpdateTs > 1200) {
    lastStatusUpdateTs = ts;
    statusPill.textContent = `🔋${Math.round(energy.energy)}% ❤️${Math.round(energy.health)}%`;
  }
  animation.update(dt);
  const targetBlueTalk = blueTalking ? 0.35 + Math.abs(Math.sin(ts * 0.018)) * 0.65 : 0;
  blueTalkLevel += (targetBlueTalk - blueTalkLevel) * Math.min(1, dt * 16);
  robot.updateBrother(ts / 1000, dt, animation.state, {
    emotionConfig: emotion.getConfig(),
    lookX: animation.lookX,
    lookY: animation.lookY,
    blink: animation.blinkProgress,
    isSleeping: animation.state === 'sleep',
    talkLevel: blueTalkLevel,
    isSick: energy.isSick(),
    musicMode,
  });
  robot.render();
  tickSnowFx(ts);
  frameCount++;
}

function startLoop() {
  if (rafId !== null || isPaused) return;
  lastFrameTs = 0;
  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

startLoop();

// Friendly time-of-day / winter sickness / loneliness greeting shortly after startup
setTimeout(() => {
  if (isPaused) return;
  if (resolveLocalSeason(lastSettings?.general?.season) === 'winter') {
    energy.health = Math.min(energy.health, 30);
    animation.triggerSick();
    robot.setSickGear?.(true);
    voice.playRobotChirp('sad');
    const msg = "Brrr! It's winter on your desktop and I caught a cold! Give me medicine or grab a snowball from the ground!";
    showBubble(msg, 12000);
    voice.speak(msg);
    return;
  }
  if (energy.isSick()) {
    animation.triggerSick();
    voice.playRobotChirp('sad');
    const msg = `Hey, you left me alone and I got sick! (Health: ${Math.round(energy.health)}%) Pet me or give me medicine!`;
    showBubble(msg, 12000);
    voice.speak(msg);
    return;
  }
  if (energy.awayMsOnLaunch > 20 * 60 * 1000) {
    animation.triggerWave();
    emotion.setEmotion('happy', 6000);
    voice.playRobotChirp('happy');
    const msg = 'Missed you! Glad you are back! 😊';
    showBubble(msg, 9000);
    voice.speak(msg);
    return;
  }
  const h = new Date().getHours();
  const greet =
    h >= 5 && h < 12
      ? 'Good morning!'
      : h >= 12 && h < 17
        ? 'Good afternoon!'
        : h >= 17 && h < 21
          ? 'Good evening!'
          : 'Good night!';
  animation.triggerWave();
  emotion.setEmotion('happy', 4500);
  voice.playRobotChirp('happy');
  showBubble(`${greet} Say hi to me or Blue anytime!`, 7000);
}, 2500);

// Privacy-safe local webcam presence watcher: checks every 15s whether Ermia is in front of the PC.
// If nobody is seen AND no interaction happens for > 1 minute, Mooz gets sick!
let announcedSick = false;
let announcedReturn = false;
let presenceBusy = false;

const presenceTimer = setInterval(async () => {
  if (isPaused || presenceBusy || chatOpen || voice.isRecording) return;
  presenceBusy = true;
  try {
    const res = await voice.checkWebcamPresence();
    // Little brother Blue keeps Mooz company gently when you step away!
    if (robot.brotherVisible && !energy.isSick()) {
      energy.markInteraction(1.5);
    }
    if (res.ok && res.present) {
      const wasSick = energy.isSick();
      energy.markInteraction(wasSick ? 0 : 4); // keep healthy when user is here; require care to cure sickness
      if (wasSick && !announcedReturn) {
        announcedReturn = true;
        const msg = "Welcome back! I'm still feeling sick — pet me or give me medicine?";
        showBubble(msg, 10000);
        voice.speak(msg);
      }
    } else if (energy.isSick() && !announcedSick) {
      announcedSick = true;
      announcedReturn = false;
      animation.triggerSick();
      voice.playRobotChirp('sad');
      const msg = "Hey, I've been alone too long and got sick! Pet me or give me medicine?";
      showBubble(msg, 12000);
      voice.speak(msg);
    }
    if (!energy.isSick()) {
      announcedSick = false;
      announcedReturn = false;
    }
  } finally {
    presenceBusy = false;
  }
}, 15000);

// ---- Playful kid-like mischief for Blue ----
function runBlueMischief() {
  if (!robot.brotherVisible) {
    robot.setBrotherVisible(true);
  }
  const isWinter = resolveLocalSeason(lastSettings?.general?.season) === 'winter';
  const options = isWinter
    ? ['bump', 'spotlight', 'hide', 'spin', 'snow-prank']
    : ['bump', 'spotlight', 'hide', 'spin', 'giggle'];
  const pick = options[Math.floor(Math.random() * options.length)];
  if (pick === 'snow-prank') {
    robot.triggerBrotherPrank('giggle', 2.2);
    voice.playRobotChirp('happy');
    showBlueBubble('Haha! I hid a snowball! ❄️😜', 4500);
    setTimeout(() => throwSnowball(), 350);
    return;
  }
  robot.triggerBrotherPrank(pick, 2.5);
  if (pick === 'bump') {
    emotion.setEmotion('surprised', 2400);
    animation.triggerJump();
    voice.playRobotChirp('surprised');
    showBubble('Hey Blue! Stop bumping into me! 😄', 4500);
  } else if (pick === 'spotlight') {
    voice.playRobotChirp('happy');
    showBlueBubble("Look at me! Blue is cooler than Mooz! 😜", 4500);
  } else if (pick === 'hide') {
    voice.playRobotChirp('curious');
    showBlueBubble('Peek-a-boo! I was hiding behind Mooz! 😜', 4500);
  } else if (pick === 'spin') {
    voice.playRobotChirp('surprised');
    showBlueBubble('Check out that spin! Hehe! 🌀', 4500);
  } else {
    voice.playRobotChirp('happy');
    showBlueBubble('Hehe! Mischief mode! 😜', 4500);
  }
}

const mischiefTimer = setInterval(() => {
  if (
    isPaused ||
    !robot.brotherVisible ||
    chatOpen ||
    voice.isRecording ||
    animation.state !== 'idle' ||
    robot.displayMode !== 'eyes'
  ) {
    return;
  }
  if (Math.random() < 0.45) {
    runBlueMischief();
  }
}, 42000);

// Cleanup on unload to prevent leaks
window.addEventListener('beforeunload', () => {
  clearInterval(presenceTimer);
  clearInterval(mischiefTimer);
  stopLoop();
  voice.stopSpeaking();
  mouse.dispose();
  keyboard.dispose();
  robot.dispose();
});

// Expose minimal read-only debug hook for automated self-test verification
window.__emoDebug = {
  getState: () => ({
    webglOk: robot.webglOk,
    meshCount: robot.meshCount,
    frameCount,
    animation: animation.state,
    emotion: emotion.getState(),
    paused: isPaused,
    clickCount: mouse.clickCount,
    chatOpen,
    fpsCap,
    energy: Math.round(energy.energy),
    health: Math.round(energy.health),
    isSick: energy.isSick(),
    idleSec: Math.round((Date.now() - energy.lastInteractionAt) / 1000),
    handsFree: handsFreeOn,
  }),
  setEnergy: (v) => { energy.energy = Number(v); },
  setHealth: (v) => { energy.health = Math.max(0, Math.min(100, Number(v))); },
};
