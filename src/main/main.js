'use strict';

const fs = require('fs');
const path = require('path');
const { app, ipcMain, globalShortcut, shell, powerMonitor, safeStorage } = require('electron');

const { SettingsManager } = require('./settingsManager');
const { MemoryManager } = require('./memoryManager');
const { AIBrain } = require('./aiBrain');
const { WindowsAssistant } = require('./assistant');
const { WindowsIntegration } = require('./windowsIntegration');
const { BackgroundProcessManager } = require('./backgroundManager');
const { parseCommand, executeCommand } = require('./commandRouter');

const IS_SELF_TEST = process.argv.includes('--self-test');

// Memory/CPU tuning: merge the GPU process into the browser process and cap JS heaps.
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=96');
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,CalculateNativeWinOcclusion');

// Enforce single instance (skip lock only in isolated self-test if needed â€” still enforce)
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let settingsManager = null;
let memoryManager = null;
let assistant = null;
let aiBrain = null;
let windowsIntegration = null;
let backgroundManager = null;
let selfTestRendererReport = null;

function broadcastSettings() {
  const pub = settingsManager.getPublicSettings();
  for (const win of [windowsIntegration?.robotWindow, windowsIntegration?.panelWindow]) {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('settings:updated', pub);
    }
  }
}

function sendRobotAction(action, payload = {}) {
  const win = windowsIntegration?.robotWindow;
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send('robot:action', { action, ...payload });
  }
}

function resolveSeason(season) {
  if (season === 'auto' || !season) {
    const now = new Date();
    const md = (now.getMonth() + 1) * 100 + now.getDate();
    if (md >= 321 && md <= 621) return 'spring';
    if (md >= 622 && md <= 922) return 'summer';
    if (md >= 923 && md <= 1221) return 'autumn';
    return 'winter';
  }
  return ['off', 'winter', 'spring', 'summer', 'autumn'].includes(season) ? season : 'off';
}

function applyAndBroadcastSeason(season) {
  const valid = ['auto', 'off', 'winter', 'spring', 'summer', 'autumn'];
  const saved = valid.includes(season) ? season : 'auto';
  const effective = resolveSeason(saved);
  settingsManager.update({ general: { season: saved } });
  windowsIntegration.applySeason(saved);
  sendRobotAction('season', { season: effective, mode: saved });
  broadcastSettings();
}

function toggleChatBubble() {
  if (!windowsIntegration) return;
  if (!windowsIntegration.isRobotVisible()) {
    windowsIntegration.showRobot();
  }
  const win = windowsIntegration.robotWindow;
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.show();
    win.focus();
    win.webContents.send('robot:toggle-chat');
  }
}

function collectMetrics() {
  const appMetrics = app.getAppMetrics().map((m) => ({
    pid: m.pid,
    type: m.type,
    cpuPercent: Number((m.cpu?.percentCPUUsage || 0).toFixed(2)),
    memoryMB: Number(((m.memory?.workingSetSize || 0) / 1024).toFixed(2)),
  }));
  const totalMemoryMB = Number(appMetrics.reduce((s, m) => s + m.memoryMB, 0).toFixed(2));
  const totalCpuPercent = Number(appMetrics.reduce((s, m) => s + m.cpuPercent, 0).toFixed(2));
  return { processes: appMetrics, totalMemoryMB, totalCpuPercent };
}

function registerIPC() {
  // Settings
  ipcMain.handle('settings:get', () => settingsManager.getPublicSettings());
  ipcMain.handle('settings:update', (_e, patch) => {
    const pub = settingsManager.update(patch);
    const all = settingsManager.getAll();
    windowsIntegration.applyRobotSettings(all);
    if (assistant) assistant.setPreferredBrowser(all.general.browser);
    broadcastSettings();
    return pub;
  });
  ipcMain.handle('settings:reset', () => {
    const pub = settingsManager.reset();
    const all = settingsManager.getAll();
    windowsIntegration.applyRobotSettings(all);
    if (assistant) assistant.setPreferredBrowser(all.general.browser);
    broadcastSettings();
    return pub;
  });

  // Robot window interaction
  ipcMain.on('robot:ignore-mouse', (_e, ignore) => {
    windowsIntegration.setIgnoreMouseEvents(Boolean(ignore));
  });
  ipcMain.handle('robot:move-to', (_e, coords) => {
    if (!coords || typeof coords !== 'object') return null;
    const x = Number(coords.x);
    const y = Number(coords.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return windowsIntegration.moveRobotTo(x, y);
  });
  ipcMain.handle('robot:get-bounds', () => {
    const win = windowsIntegration.robotWindow;
    if (!win || win.isDestroyed()) return null;
    const [x, y] = win.getPosition();
    const [width, height] = win.getSize();
    const clamped = windowsIntegration.clampToNearestDisplay(x, y, width, height);
    return {
      x,
      y,
      width,
      height,
      workArea: clamped.display ? clamped.display.workArea : { x: 0, y: 0, width: 1920, height: 1080 },
    };
  });
  ipcMain.on('robot:context-menu', () => {
    windowsIntegration.showRobotContextMenu();
  });
  ipcMain.on('robot:focus', () => {
    const win = windowsIntegration.robotWindow;
    if (win && !win.isDestroyed()) win.focus();
  });
  ipcMain.on('robot:reset-position', () => {
    windowsIntegration.resetRobotPosition();
  });
  ipcMain.on('panel:open', (_e, tab) => {
    windowsIntegration.showPanel(typeof tab === 'string' ? tab : 'general');
  });
  ipcMain.on('app:open-external', (_e, rawUrl) => {
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        require('electron').shell.openExternal(parsed.toString());
      }
    } catch {
      // Ignore invalid URLs
    }
  });
  ipcMain.on('season:set', (_e, season) => {
    applyAndBroadcastSeason(season);
  });
  ipcMain.on('season:ignore-mouse', (_e, ignore) => {
    windowsIntegration.setSeasonIgnoreMouseEvents(Boolean(ignore));
  });
  ipcMain.on('season:snowball-hit', () => {
    sendRobotAction('snowball-hit', { emotion: 'surprised' });
  });
  ipcMain.on('season:mooz-throw-screen', () => {
    // Ensure season window exists so Mooz can always splat snow onto the monitor
    const sWin = windowsIntegration.createSeasonWindow();
    const sendNow = () => {
      if (!sWin.isDestroyed() && !sWin.webContents.isDestroyed()) {
        sWin.showInactive();
        sWin.webContents.send('season:mooz-throw-screen', {});
      }
    };
    if (sWin.webContents.isLoading()) sWin.webContents.once('did-finish-load', sendNow);
    else sendNow();
  });
  ipcMain.on('season:screen-cleared', () => {
    sendRobotAction('screen-cleared', { emotion: 'happy' });
  });
  ipcMain.on('season:event', (_e, evt) => {
    if (evt && typeof evt.type === 'string') {
      sendRobotAction('season-event', { eventType: evt.type, emotion: evt.emotion || 'happy' });
    }
  });

  // AI chat
  ipcMain.handle('ai:chat', async (_e, payload) => {
    const rawText = typeof payload === 'string' ? payload : payload?.text;
    const speaker = typeof payload === 'object' && payload?.speaker === 'blue' ? 'blue' : 'mooz';
    const text = String(rawText || '').trim().slice(0, 2000);
    if (!text) return { text: 'Say something first!', emotion: 'curious', source: 'local', speaker };

    const history = memoryManager.getHistory(16);
    const facts = memoryManager.getFacts();
    memoryManager.addMessage('user', speaker === 'blue' ? `[To Blue]: ${text}` : text);

    // Real system commands (open sites/apps, volume, search...) run first, even offline.
    const cmd = parseCommand(text);
    if (cmd) {
      const res = await executeCommand(cmd, assistant);
      if (cmd.kind === 'season' && cmd.season) {
        applyAndBroadcastSeason(cmd.season);
      }
      const replyText = res.reply || cmd.reply;
      const reply = res.ok
        ? {
            text: replyText,
            emotion: res.emotion || cmd.emotion || 'happy',
            action: cmd.kind === 'season' ? 'season' : cmd.action || 'jump',
            season: cmd.season || null,
            styleIndex: cmd.styleIndex || null,
            source: 'command',
            command: cmd.kind,
          }
        : {
            text: `Could not do that: ${res.error}`,
            emotion: 'sad',
            action: null,
            source: 'command',
            error: res.error,
          };
      memoryManager.addMessage('assistant', reply.text, { emotion: reply.emotion, source: reply.source });
      if (cmd.kind !== 'season') {
        sendRobotAction(reply.action || 'emotion', {
          emotion: reply.emotion,
          styleIndex: reply.styleIndex,
          accessory: cmd.accessory,
          color: cmd.color,
          rps: cmd.rps,
        });
      }
      return reply;
    }

    const allSettings = settingsManager.getAll();
    const apiKey = settingsManager.getApiKey();
    const speakerGuard =
      speaker === 'blue'
        ? '\n\nIMPORTANT: Right now the user is talking directly to BLUE, the cute, energetic, slightly mischievous little blue brother. Answer ONLY in first person as Blue. Never answer as Mooz.'
        : '\n\nIMPORTANT: Right now the user is talking directly to MOOZ, the yellow big brother. Answer ONLY in first person as Mooz. NEVER answer as or switch into Blue.';
    const aiConfigWithSpeaker = {
      ...allSettings.ai,
      systemPrompt: `${allSettings.ai.systemPrompt || ''}${speakerGuard}`,
    };
    const reply = await aiBrain.chat({
      userText: text,
      history,
      facts,
      aiConfig: aiConfigWithSpeaker,
      apiKey,
    });
    reply.speaker = speaker;

    memoryManager.addMessage('assistant', reply.text, {
      emotion: reply.emotion,
      source: reply.source,
    });

    if (reply.action) {
      sendRobotAction(reply.action, { emotion: reply.emotion });
    } else if (reply.emotion) {
      sendRobotAction('emotion', { emotion: reply.emotion });
    }

    return reply;
  });

  ipcMain.handle('ai:vision', async (_e, payload) => {
    const img = String(payload?.imageBase64 || '');
    if (!img || img.length > 6_000_000) return { text: 'ØªØµÙˆÛŒØ± Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.', emotion: 'sad', source: 'error' };
    const question = String(payload?.question || '').slice(0, 500);
    const reply = await aiBrain.describeImage({
      question,
      imageBase64: img,
      aiConfig: settingsManager.getAll().ai,
      apiKey: settingsManager.getApiKey(),
    });
    memoryManager.addMessage('user', `[ØªØµÙˆÛŒØ± ÙˆØ¨â€ŒÚ©Ù…] ${question}`);
    memoryManager.addMessage('assistant', reply.text, { emotion: reply.emotion, source: reply.source });
    if (reply.emotion) sendRobotAction('emotion', { emotion: reply.emotion });
    return reply;
  });

  ipcMain.handle('ai:test', async () => {
    const allSettings = settingsManager.getAll();
    const apiKey = settingsManager.getApiKey();
    return aiBrain.testConnection({ aiConfig: allSettings.ai, apiKey });
  });

  // Optional Whisper STT when OpenAI key is configured
  ipcMain.handle('voice:transcribe', async (_e, payload) => {
    const allSettings = settingsManager.getAll();
    const sttProvider = allSettings.voice.sttProvider;
    const apiKey = settingsManager.getSttKey() || (['openai', 'groq', 'gemini'].includes(allSettings.ai.provider) ? settingsManager.getApiKey() : '');
    const provider = sttProvider !== 'none' ? sttProvider : allSettings.ai.provider;
    if (!apiKey || (provider !== 'openai' && provider !== 'groq' && provider !== 'gemini')) {
      return {
        ok: false,
        error: 'Voice input needs an API key: open Settings → AI Brain and paste a free Google Gemini key.',
      };
    }
    try {
      const b64 = String(payload?.base64Audio || '');
      const mimeType = String(payload?.mimeType || 'audio/webm');
      if (!b64) return { ok: false, error: 'Empty audio recording.' };
      const buffer = Buffer.from(b64, 'base64');
      const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'webm';
      if (provider === 'gemini') {
        const lang = allSettings.voice.sttLanguage;
        const langName = lang === 'fa' ? 'Persian (Farsi)' : lang === 'en' ? 'English' : 'its original language';
        const sttPrimary =
          allSettings.ai.provider === 'gemini' && allSettings.ai.model
            ? allSettings.ai.model
            : 'gemini-3.1-flash-lite';
        const sttModels = sttPrimary === 'gemini-3.5-flash-lite' ? [sttPrimary] : [sttPrimary, 'gemini-3.5-flash-lite'];
        let gRes = null;
        let lastStatus = 0;
        let lastMsg = '';
        for (const m of sttModels) {
          const gUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
          gRes = await fetch(gUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: `Transcribe ONLY clear human speech in ${langName}. Output ONLY the exact spoken words. If the audio is silence, background noise, breathing, or unintelligible, output exactly: [SILENCE]` },
                    { inlineData: { mimeType: mimeType.includes('wav') ? 'audio/wav' : mimeType.split(';')[0], data: b64 } },
                  ],
                },
              ],
              generationConfig: { temperature: 0, maxOutputTokens: 200 },
            }),
          });
          if (gRes.ok) break;
          lastStatus = gRes.status;
          lastMsg = await gRes.text().catch(() => gRes.statusText);
          if (gRes.status !== 503 && gRes.status !== 429) break;
        }
        if (!gRes || !gRes.ok) {
          return {
            ok: false,
            error: lastStatus === 503
              ? 'Google server is temporarily busy (503). Please try again in a few seconds!'
              : `Gemini transcription failed (${lastStatus}): ${String(lastMsg).slice(0, 140)}`,
          };
        }
        const gData = await gRes.json();
        const rawText = String(gData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        const stripped = rawText.replace(/^\[?silence\]?$/i, '').replace(/^[\s.,!?\-_*~]+$/, '').trim();
        return { ok: true, text: stripped };
      }
      const base = provider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1';
      const model = provider === 'groq' ? 'whisper-large-v3-turbo' : 'whisper-1';

      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mimeType }), `speech.${ext}`);
      form.append('model', model);
      const lang = allSettings.voice.sttLanguage;
      if (lang && lang !== 'auto') form.append('language', lang);

      const res = await fetch(`${base}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => res.statusText);
        return { ok: false, error: `Transcription failed (${res.status}): ${msg.slice(0, 140)}` };
      }
      const data = await res.json();
      return { ok: true, text: String(data.text || '').trim() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // Persian/English expressive TTS: distinct voice per speaker (Mooz vs Blue)
  ipcMain.handle('voice:tts', async (_e, payload) => {
    const clean = String(payload?.text || '').replace(/\(Offline\)/gi, '').replace(/\[.*?\]/g, '').trim().slice(0, 600);
    const speaker = payload?.speaker === 'blue' ? 'blue' : 'mooz';
    const geminiVoice = speaker === 'blue' ? 'Aoede' : 'Puck';
    if (!clean) return { ok: false, error: 'Empty text' };
    const allSettings = settingsManager.getAll();
    const apiKey =
      (allSettings.ai.provider === 'gemini' ? settingsManager.getApiKey() : '') ||
      (allSettings.voice.sttProvider === 'gemini' ? settingsManager.getSttKey() : '');

    // 1. Try Gemini TTS models that have quota
    if (apiKey) {
      const ttsModels = ['gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview'];
      for (const m of ttsModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text: clean }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice } } },
              },
            }),
          });
          if (!res.ok) continue;
          const data = await res.json();
          const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
          if (inline?.data) {
            let b64 = inline.data;
            let mt = String(inline.mimeType || 'audio/wav').toLowerCase();
            const rawBuf = Buffer.from(b64, 'base64');
            const hasRiff = rawBuf.length >= 4 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF';
            // gemini-3.1-flash-tts-preview returns raw PCM (audio/l16; rate=24000; channels=1) with NO WAV header.
            if (mt.includes('l16') || mt.includes('pcm') || (!hasRiff && !mt.includes('mpeg') && !mt.includes('mp3') && !mt.includes('ogg'))) {
              const rateMatch = mt.match(/rate=(\d+)/);
              const chMatch = mt.match(/channels=(\d+)/);
              const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
              const channels = chMatch ? Number(chMatch[1]) : 1;
              const hdr = Buffer.alloc(44);
              hdr.write('RIFF', 0);
              hdr.writeUInt32LE(rawBuf.length + 36, 4);
              hdr.write('WAVE', 8);
              hdr.write('fmt ', 12);
              hdr.writeUInt32LE(16, 16);
              hdr.writeUInt16LE(1, 20);
              hdr.writeUInt16LE(channels, 22);
              hdr.writeUInt32LE(sampleRate, 24);
              hdr.writeUInt32LE(sampleRate * channels * 2, 28);
              hdr.writeUInt16LE(channels * 2, 32);
              hdr.writeUInt16LE(16, 34);
              hdr.write('data', 36);
              hdr.writeUInt32LE(rawBuf.length, 40);
              b64 = Buffer.concat([hdr, rawBuf]).toString('base64');
              mt = 'audio/wav';
            }
            return { ok: true, base64: b64, mimeType: mt, source: m };
          }
        } catch {
          // Try next TTS backend
        }
      }
    }

    // 2. Free unlimited fallback via installed edge-tts (Persian: fa-IR-FaridNeural, English: en-US-AnaNeural)
    try {
      const { execFile } = require('child_process');
      const os = require('os');
      const hasPersian = /[\u0600-\u06FF]/.test(clean);
      const voice = hasPersian ? 'fa-IR-FaridNeural' : 'en-US-AnaNeural';
      const outFile = path.join(os.tmpdir(), `mooz-tts-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mp3`);
      const edgeBin = [
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'Scripts', 'edge-tts.exe'),
        'edge-tts',
      ].find((p) => p === 'edge-tts' || (p && fs.existsSync(p)));
      await new Promise((resolve, reject) => {
        execFile(
          edgeBin,
          ['--voice', voice, '--text', clean, '--write-media', outFile],
          { timeout: 12000, windowsHide: true },
          (err) => (err ? reject(err) : resolve())
        );
      });
      if (fs.existsSync(outFile)) {
        const buf = fs.readFileSync(outFile);
        fs.unlinkSync(outFile);
        if (buf.length > 500) {
          return { ok: true, base64: buf.toString('base64'), mimeType: 'audio/mpeg', source: 'edge-tts' };
        }
      }
    } catch {
      // Fall through cleanly
    }

    return { ok: false, error: 'All TTS backends unavailable' };
  });

  // Memory
  ipcMain.handle('memory:get', () => memoryManager.getSnapshot());
  ipcMain.handle('memory:clear', () => {
    memoryManager.clearAll();
    return memoryManager.getSnapshot();
  });
  ipcMain.handle('memory:remove-fact', (_e, index) => {
    memoryManager.removeFact(index);
    return memoryManager.getSnapshot();
  });

  // Windows Assistant
  ipcMain.handle('assistant:open-app', (_e, appKey) => assistant.openApp(appKey));
  ipcMain.handle('assistant:status', () => ({
    ...assistant.getTimeInfo(),
    ...assistant.getPowerStatus(),
    allowedApps: assistant.getAllowedApps(),
    reminders: assistant.listReminders(),
    displays: windowsIntegration.getDisplaysInfo().length,
  }));
  ipcMain.handle('assistant:reminder', (_e, payload) =>
    assistant.setReminder(payload?.message, payload?.delaySeconds)
  );
  ipcMain.handle('assistant:save-photo', (_e, base64Jpeg) => assistant.savePhoto(base64Jpeg));
  ipcMain.handle('assistant:fetch-image', async (_e, rawQuery) => {
    const query = String(rawQuery || '').trim().slice(0, 140);
    if (!query) return { ok: false, error: 'Image query is empty.' };
    let searchQuery = query;
    // Translate Persian queries to concise English via Gemini for much sharper image search results
    if (/[\u0600-\u06FF]/.test(query)) {
      const all = settingsManager.getAll();
      const apiKey = settingsManager.getApiKey();
      if (all.ai.provider === 'gemini' && apiKey) {
        try {
          const model = all.ai.model || 'gemini-3.1-flash-lite';
          const tr = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `Translate this image search request into 2-5 crisp English keywords for image search. Output ONLY the English keywords:\n${query}`,
                      },
                    ],
                  },
                ],
                generationConfig: { temperature: 0, maxOutputTokens: 32 },
              }),
            }
          );
          if (tr.ok) {
            const j = await tr.json();
            const eng = String(j?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim().replace(/["'\n]/g, ' ');
            if (eng && eng.length >= 2) searchQuery = eng;
          }
        } catch {
          // Fall back to original query
        }
      }
    }
    const img = await assistant.searchAndFetchImage(searchQuery);
    return { ...img, caption: query.slice(0, 32), searchQuery };
  });

  // Displays & metrics
  ipcMain.handle('windows:displays', () => windowsIntegration.getDisplaysInfo());
  ipcMain.handle('app:metrics', () => collectMetrics());

  // Self-test channel
  ipcMain.on('selftest:report', (_e, payload) => {
    selfTestRendererReport = payload;
  });
}

async function runSelfTest() {
  const results = {
    startedAt: new Date().toISOString(),
    checks: {},
    errors: [],
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    // Wait for robot window to load & render frames
    const rWin = windowsIntegration.robotWindow;
    await sleep(1800);

    // 1. Check renderer WebGL + mesh report
    const initialState = await rWin.webContents.executeJavaScript('window.__emoDebug ? window.__emoDebug.getState() : null');
    results.checks.robotRendererLoaded = Boolean(initialState && initialState.webglOk && initialState.meshCount > 0);
    results.initialState = initialState;

    // 2. Check tray created
    results.checks.trayCreated = Boolean(windowsIntegration.tray && !windowsIntegration.tray.isDestroyed());

    // 3. Simulate mouse move over robot center & click
    const [w, h] = rWin.getSize();
    rWin.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(w / 2), y: Math.round(h * 0.55) });
    await sleep(250);
    rWin.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(w / 2), y: Math.round(h * 0.55), button: 'left', clickCount: 1 });
    rWin.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(w / 2), y: Math.round(h * 0.55), button: 'left', clickCount: 1 });
    await sleep(250);
    const afterClick = await rWin.webContents.executeJavaScript('window.__emoDebug.getState()');
    results.checks.clickReaction = Boolean(afterClick && afterClick.clickCount > (initialState?.clickCount || 0));
    results.afterClick = afterClick;

    // 4. Simulate keyboard 'd' for dance
    rWin.focus();
    rWin.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'D' });
    rWin.webContents.sendInputEvent({ type: 'char', keyCode: 'd' });
    rWin.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'D' });
    await sleep(300);
    const afterDance = await rWin.webContents.executeJavaScript('window.__emoDebug.getState()');
    results.checks.keyboardDance = Boolean(afterDance && afterDance.animation === 'dance');
    results.afterDance = afterDance;

    // 5. Test jump & emotion changes via action IPC
    sendRobotAction('jump');
    await sleep(250);
    const afterJump = await rWin.webContents.executeJavaScript('window.__emoDebug.getState()');
    results.checks.jumpAction = Boolean(afterJump && afterJump.animation === 'jump');

    // 6. Test offline chat message through IPC & memory persistence
    const chatReply = await aiBrain.chat({
      userText: 'hello my name is TestUser',
      history: [],
      facts: [],
      aiConfig: { provider: 'offline' },
      apiKey: '',
    });
    memoryManager.addMessage('user', 'hello my name is TestUser');
    memoryManager.addMessage('assistant', chatReply.text, { emotion: chatReply.emotion, source: chatReply.source });
    results.checks.offlineChat = Boolean(chatReply && chatReply.text && chatReply.source === 'offline');
    results.checks.memoryPersisted = memoryManager.getHistory().length >= 2;
    results.chatReply = chatReply;

    // 7. Test Control Panel open & close keeps app alive
    windowsIntegration.showPanel('general');
    await sleep(900);
    const pWin = windowsIntegration.panelWindow;
    const panelInfo = await pWin.webContents.executeJavaScript('document.title + "|" + document.querySelectorAll(".tab-btn").length');
    results.checks.panelLoaded = panelInfo.includes('Mooz Desktop') && panelInfo.endsWith('|6');
    pWin.close(); // should hide, NOT destroy
    await sleep(250);
    results.checks.panelHideOnClose = Boolean(pWin && !pWin.isDestroyed() && !pWin.isVisible());
    results.checks.appAliveAfterPanelClose = Boolean(rWin && !rWin.isDestroyed());

    // 8. Pause / resume check
    backgroundManager.setManualPaused(true);
    await sleep(200);
    const pausedState = await rWin.webContents.executeJavaScript('window.__emoDebug.getState()');
    results.checks.pauseWorks = Boolean(pausedState && pausedState.paused === true);
    backgroundManager.setManualPaused(false);
    await sleep(200);

    // 9. Low energy -> hover charging board, then recovery
    await rWin.webContents.executeJavaScript('window.__emoDebug.setEnergy(10)');
    await sleep(1200);
    const charging = await rWin.webContents.executeJavaScript('window.__emoDebug.getState()');
    results.checks.lowEnergyCharging = Boolean(charging && charging.animation === 'charge');
    await rWin.webContents.executeJavaScript('window.__emoDebug.setEnergy(99.9)');
    await sleep(1200);
    const recovered = await rWin.webContents.executeJavaScript('window.__emoDebug.getState()');
    results.checks.chargeRecovery = Boolean(recovered && recovered.animation !== 'charge');

    // 9b. Multi-monitor clamp logic check
    const clamped = windowsIntegration.clampToNearestDisplay(-5000, -5000, w, h);
    results.checks.displayClampWorks = Boolean(clamped && clamped.x >= 0 && clamped.y >= 0);

    // 10. Collect CPU & RAM metrics
    results.metrics = collectMetrics();
    results.checks.ramUnderBudget = results.metrics.totalMemoryMB < 350;
  } catch (err) {
    results.errors.push(String(err && err.stack ? err.stack : err));
  }

  results.allPassed = Object.values(results.checks).every(Boolean) && results.errors.length === 0;
  results.finishedAt = new Date().toISOString();

  const outPath = path.join(app.isPackaged ? path.dirname(app.getPath('exe')) : path.join(__dirname, '..', '..'), 'test-results.json');
  try {
    fs.writeFileSync(outPath, JSON.stringify(results, null, 2), 'utf8');
  } catch {
    const fallback = path.join(app.getPath('userData'), 'test-results.json');
    fs.writeFileSync(fallback, JSON.stringify(results, null, 2), 'utf8');
  }

  console.log('SELF_TEST_RESULT:', JSON.stringify(results));
  windowsIntegration.isQuitting = true;
  app.quit();
}

app.on('second-instance', (_event, argv) => {
  if (!windowsIntegration) return;
  const args = Array.isArray(argv) ? argv : [];
  if (args.includes('--panel')) {
    windowsIntegration.showPanel('general');
  } else {
    // --show (or plain launch): bring the robot to the foreground of the desktop
    windowsIntegration.showRobot();
    windowsIntegration.resetRobotPosition();
    sendRobotAction('jump', { emotion: 'happy' });
  }
});

app.whenReady().then(() => {
  // Allow camera/microphone only for our own local pages
  const { session } = require('electron');
  const allowMedia = (wc, permission) =>
    ['media', 'audioCapture', 'videoCapture'].includes(permission) && String(wc.getURL()).startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(allowMedia(wc, permission)));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => (wc ? allowMedia(wc, permission) : false));

  const storageDir = IS_SELF_TEST
    ? path.join(app.getPath('temp'), `emo-desktop-selftest-${Date.now()}`)
    : app.getPath('userData');

  settingsManager = new SettingsManager({ storageDir, safeStorage });
  memoryManager = new MemoryManager({ storageDir, maxMessages: 50 });
  assistant = new WindowsAssistant({
    shell,
    powerMonitor,
    preferredBrowser: settingsManager.getAll().general.browser,
    onReminder: (reminder) => {
      const win = windowsIntegration?.robotWindow;
      if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send('robot:reminder', reminder);
      }
    },
  });
  aiBrain = new AIBrain({ assistant });

  windowsIntegration = new WindowsIntegration({
    app,
    settingsManager,
    callbacks: {
      onRobotReady: () => {
        if (process.env.MOOZ_START_ENERGY) {
          const v = Number(process.env.MOOZ_START_ENERGY) || 10;
          setTimeout(() => {
            windowsIntegration.robotWindow?.webContents
              .executeJavaScript(`window.__emoDebug.setEnergy(${v})`)
              .catch(() => {});
          }, 1500);
        }
        if (backgroundManager) backgroundManager.setRobotVisible(windowsIntegration.isRobotVisible());
      },
      onVisibilityChange: (visible) => {
        if (backgroundManager) backgroundManager.setRobotVisible(visible);
      },
      onToggleChat: () => toggleChatBubble(),
      onAction: (action, extra) => sendRobotAction(action, extra),
      onTogglePause: (paused) => backgroundManager.setManualPaused(paused),
      onSettingsChanged: () => broadcastSettings(),
      onOpenPanel: () => windowsIntegration.showPanel('general'),
      onSetSeason: (season) => applyAndBroadcastSeason(season),
    },
  });

  backgroundManager = new BackgroundProcessManager({ windowsIntegration });

  registerIPC();
  windowsIntegration.createRobotWindow();
  windowsIntegration.createTray();
  windowsIntegration.applySeason(settingsManager.getAll().general.season || 'auto');
  backgroundManager.start();
  if (process.argv.includes('--panel')) windowsIntegration.showPanel('general');

  // Register global shortcut Ctrl+Alt+E to toggle chat
  try {
    globalShortcut.register('CommandOrControl+Alt+M', () => {
      const w = windowsIntegration?.robotWindow;
      if (w && !w.isDestroyed()) {
        if (!windowsIntegration.isRobotVisible()) windowsIntegration.showRobot();
        w.webContents.send('robot:toggle-mic');
      }
    });
    globalShortcut.register('CommandOrControl+Alt+E', () => toggleChatBubble());
  } catch {
    // Non-fatal if another app owns the shortcut
  }

  if (IS_SELF_TEST) {
    runSelfTest();
  }

  // Lightweight active window watcher (every 8s) for fun app/game/music reactions
  let lastReactedApp = '';
  const winWatcher = setInterval(() => {
    if (IS_SELF_TEST || (windowsIntegration && windowsIntegration.isQuitting)) return;
    const { execFile } = require('child_process');
    const ps = `
      Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);' -Name Win32 -Namespace Mooz -PassThru | Out-Null;
      $h = [Mooz.Win32]::GetForegroundWindow();
      $sb = New-Object System.Text.StringBuilder 256;
      [void][Mooz.Win32]::GetWindowText($h, $sb, 256);
      $sb.ToString()
    `;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 2500 }, (err, stdout) => {
      if (err || !stdout) return;
      const t = String(stdout).toLowerCase();
      let detected = '';
      if (/minecraft/.test(t)) detected = 'minecraft';
      else if (/roblox/.test(t)) detected = 'roblox';
      else if (/spotify|youtube music|soundcloud/.test(t)) detected = 'music';
      else if (/visual studio code|vscode/.test(t)) detected = 'code';
      if (detected && detected !== lastReactedApp) {
        lastReactedApp = detected;
        sendRobotAction('app-react', { appName: detected });
      } else if (!detected) {
        lastReactedApp = '';
      }
    });
  }, 8000);
  app.on('before-quit', () => clearInterval(winWatcher));
});

app.on('before-quit', () => {
  if (windowsIntegration) windowsIntegration.isQuitting = true;
  globalShortcut.unregisterAll();
  if (backgroundManager) backgroundManager.dispose();
  if (assistant) assistant.dispose();
  if (windowsIntegration) windowsIntegration.dispose();
});

app.on('window-all-closed', () => {
  // Keep running in system tray unless explicitly quitting
  if (windowsIntegration && windowsIntegration.isQuitting) {
    app.quit();
  }
});
