'use strict';

const api = window.emoAPI;

const toastEl = document.getElementById('toast');
let toastTimer = null;
let currentSettings = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// Navigation tabs
const tabBtns = document.querySelectorAll('.tab-btn');
const tabPanels = document.querySelectorAll('.tab-panel');

function switchTab(name) {
  tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'chat' || name === 'memory') loadMemory();
  if (name === 'about') refreshMetrics();
  if (name === 'voice') populateVoices();
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

api.onPanelSwitchTab((tab) => switchTab(tab));

// Load and bind settings
function renderSettings(pub) {
  currentSettings = pub;
  if (!pub) return;

  // General
  const g = pub.general;
  document.getElementById('opt-scale').value = g.scale;
  document.getElementById('scale-val').textContent = `${Math.round(g.scale * 100)}%`;
  document.getElementById('opt-ontop').checked = Boolean(g.alwaysOnTop);
  document.getElementById('opt-startup').checked = Boolean(g.startWithWindows);
  document.getElementById('opt-fps').value = String(g.fpsCap === 60 ? 60 : 30);
  document.getElementById('opt-walk').checked = Boolean(g.walkAround);
  document.getElementById('opt-browser').value = g.browser === 'default' ? 'default' : 'edge';
  document.getElementById('opt-season').value = g.season || 'winter';
  document.getElementById('opt-sleep').value = g.sleepTimeoutMinutes;

  // AI
  const a = pub.ai;
  document.getElementById('ai-provider').value = a.provider;
  document.getElementById('ai-baseurl').value = a.baseUrl || '';
  document.getElementById('ai-model').value = a.model || '';
  document.getElementById('ai-prompt').value = a.systemPrompt || '';
  document.getElementById('key-status').textContent = a.hasApiKey
    ? a.encryptionAvailable
      ? '(Saved & encrypted)'
      : '(Saved)'
    : '(Not set)';

  // Voice
  const v = pub.voice;
  document.getElementById('v-enabled').checked = Boolean(v.ttsEnabled);
  document.getElementById('v-rate').value = v.rate;
  document.getElementById('v-rate-val').textContent = Number(v.rate).toFixed(2);
  document.getElementById('v-pitch').value = v.pitch;
  document.getElementById('v-pitch-val').textContent = Number(v.pitch).toFixed(2);
  document.getElementById('v-vol').value = v.volume;
  document.getElementById('v-vol-val').textContent = `${Math.round(v.volume * 100)}%`;
  populateVoices(v.voiceName);
  document.getElementById('stt-provider').value = v.sttProvider || 'none';
  document.getElementById('stt-lang').value = v.sttLanguage || 'fa';
  document.getElementById('v-handsfree').checked = Boolean(v.handsFree);
  document.getElementById('stt-key-status').textContent = v.hasSttKey ? '(Saved & encrypted)' : '(Not set)';
}

// Live slider labels
document.getElementById('opt-scale').addEventListener('input', (e) => {
  document.getElementById('scale-val').textContent = `${Math.round(Number(e.target.value) * 100)}%`;
});
document.getElementById('v-rate').addEventListener('input', (e) => {
  document.getElementById('v-rate-val').textContent = Number(e.target.value).toFixed(2);
});
document.getElementById('v-pitch').addEventListener('input', (e) => {
  document.getElementById('v-pitch-val').textContent = Number(e.target.value).toFixed(2);
});
document.getElementById('v-vol').addEventListener('input', (e) => {
  document.getElementById('v-vol-val').textContent = `${Math.round(Number(e.target.value) * 100)}%`;
});

// Provider default auto-fill
document.getElementById('ai-provider').addEventListener('change', (e) => {
  const provider = e.target.value;
  const defs = currentSettings?.providerDefaults?.[provider];
  if (defs) {
    document.getElementById('ai-baseurl').value = defs.baseUrl;
    document.getElementById('ai-model').value = defs.model;
  }
});

// Save General
document.getElementById('btn-save-general').addEventListener('click', async () => {
  const pub = await api.updateSettings({
    general: {
      scale: Number(document.getElementById('opt-scale').value),
      alwaysOnTop: document.getElementById('opt-ontop').checked,
      startWithWindows: document.getElementById('opt-startup').checked,
      fpsCap: Number(document.getElementById('opt-fps').value),
      walkAround: document.getElementById('opt-walk').checked,
      browser: document.getElementById('opt-browser').value,
      season: document.getElementById('opt-season').value,
      sleepTimeoutMinutes: Number(document.getElementById('opt-sleep').value),
    },
  });
  renderSettings(pub);
  showToast('General settings saved');
});

document.getElementById('btn-reset-pos').addEventListener('click', () => {
  api.resetRobotPosition();
  showToast('Robot position reset');
});

// Quick Windows apps
document.querySelectorAll('[data-app]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const res = await api.openApp(btn.dataset.app);
    if (res?.ok) showToast(`Opened ${btn.dataset.app}`);
    else showToast(res?.error || 'Could not launch app');
  });
});

// Reminder
document.getElementById('btn-set-rem').addEventListener('click', async () => {
  const message = document.getElementById('rem-msg').value.trim() || 'Take a break!';
  const delaySeconds = Number(document.getElementById('rem-sec').value) || 60;
  const res = await api.setReminder(message, delaySeconds);
  if (res?.ok) {
    document.getElementById('rem-msg').value = '';
    showToast(`Reminder set for ${res.delaySeconds}s`);
  } else {
    showToast(res?.error || 'Invalid reminder');
  }
});

// Save AI settings
async function saveAISettings() {
  const keyInput = document.getElementById('ai-key');
  const aiPatch = {
    provider: document.getElementById('ai-provider').value,
    baseUrl: document.getElementById('ai-baseurl').value.trim(),
    model: document.getElementById('ai-model').value.trim(),
    systemPrompt: document.getElementById('ai-prompt').value.trim(),
  };
  if (keyInput.value.trim()) {
    aiPatch.apiKey = keyInput.value.trim();
  }
  const pub = await api.updateSettings({ ai: aiPatch });
  keyInput.value = '';
  renderSettings(pub);
  showToast('AI settings saved');
}

document.getElementById('btn-save-ai').addEventListener('click', saveAISettings);

// 1-Click Easy Free Gemini API Key Setup
document.getElementById('btn-get-gemini-key')?.addEventListener('click', () => {
  api.openExternal?.('https://aistudio.google.com/app/apikey');
  showToast('Opened Google AI Studio in your browser');
});

document.getElementById('btn-quick-gemini')?.addEventListener('click', async () => {
  const statusEl = document.getElementById('ai-test-status');
  const keyInput = document.getElementById('ai-key');
  let pasted = keyInput.value.trim();
  if (!pasted && navigator.clipboard?.readText) {
    try {
      pasted = (await navigator.clipboard.readText()).trim();
    } catch {
      // Clipboard blocked — ask user to paste into box
    }
  }
  if (!pasted || pasted.length < 15) {
    keyInput.focus();
    showToast('Copy your Gemini API key first, then click Paste & Save!');
    return;
  }
  document.getElementById('ai-provider').value = 'gemini';
  document.getElementById('ai-baseurl').value = 'https://generativelanguage.googleapis.com/v1beta';
  document.getElementById('ai-model').value = 'gemini-3.1-flash-lite';
  keyInput.value = pasted;
  await saveAISettings();
  // Also auto-enable voice STT & TTS with the same Gemini key!
  const pub = await api.updateSettings({
    voice: { sttProvider: 'gemini', sttLanguage: 'en', ttsEnabled: true },
  });
  renderSettings(pub);
  statusEl.className = 'status-line show';
  statusEl.textContent = 'Key saved! Testing connection...';
  const res = await api.testAIConnection();
  statusEl.className = `status-line show ${res.ok ? 'ok' : 'err'}`;
  statusEl.textContent = res.ok
    ? 'Ready! Gemini chat, voice & vision are now active!'
    : (res.message || 'Connection test failed.');
});

document.getElementById('btn-clear-key').addEventListener('click', async () => {
  const pub = await api.updateSettings({ ai: { apiKey: '__CLEAR__' } });
  document.getElementById('ai-key').value = '';
  renderSettings(pub);
  showToast('API key removed');
});

document.getElementById('btn-test-ai').addEventListener('click', async () => {
  const statusEl = document.getElementById('ai-test-status');
  statusEl.className = 'status-line show';
  statusEl.textContent = 'Saving and testing connection...';
  await saveAISettings();
  const res = await api.testAIConnection();
  statusEl.className = `status-line show ${res.ok ? 'ok' : 'err'}`;
  statusEl.textContent = res.message || (res.ok ? 'Connected!' : 'Failed');
});

// Voice settings
function populateVoices(selectedName = null) {
  const sel = document.getElementById('v-name');
  const target = selectedName ?? currentSettings?.voice?.voiceName ?? '';
  const voices = 'speechSynthesis' in window ? window.speechSynthesis.getVoices() : [];
  sel.innerHTML = '';
  const defOpt = document.createElement('option');
  defOpt.value = '';
  defOpt.textContent = 'System Default';
  sel.appendChild(defOpt);
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    sel.appendChild(opt);
  });
  sel.value = target;
}

if ('speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => populateVoices();
}

document.getElementById('btn-save-voice').addEventListener('click', async () => {
  const pub = await api.updateSettings({
    voice: {
      ttsEnabled: document.getElementById('v-enabled').checked,
      voiceName: document.getElementById('v-name').value,
      rate: Number(document.getElementById('v-rate').value),
      pitch: Number(document.getElementById('v-pitch').value),
      volume: Number(document.getElementById('v-vol').value),
    },
  });
  renderSettings(pub);
  showToast('Voice settings saved');
});

document.getElementById('btn-save-stt').addEventListener('click', async () => {
  const keyEl = document.getElementById('stt-key');
  const voicePatch = {
    sttProvider: document.getElementById('stt-provider').value,
    sttLanguage: document.getElementById('stt-lang').value,
    handsFree: document.getElementById('v-handsfree').checked,
  };
  if (keyEl.value.trim()) voicePatch.sttKey = keyEl.value.trim();
  const pub = await api.updateSettings({ voice: voicePatch });
  keyEl.value = '';
  renderSettings(pub);
  showToast('Voice input saved');
});

document.getElementById('btn-clear-stt').addEventListener('click', async () => {
  const pub = await api.updateSettings({ voice: { sttKey: '__CLEAR__' } });
  renderSettings(pub);
  showToast('STT key removed');
});

document.getElementById('btn-test-speak').addEventListener('click', () => {
  if (!('speechSynthesis' in window)) {
    showToast('Speech synthesis unavailable');
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance('Hello! I am Mooz, your desktop companion!');
  u.rate = Number(document.getElementById('v-rate').value) || 1.05;
  u.pitch = Number(document.getElementById('v-pitch').value) || 1.15;
  u.volume = Number(document.getElementById('v-vol').value) || 0.9;
  const chosen = document.getElementById('v-name').value;
  if (chosen) {
    const match = window.speechSynthesis.getVoices().find((v) => v.name === chosen);
    if (match) u.voice = match;
  }
  window.speechSynthesis.speak(u);
});

// Chat & Memory
function appendChatMsg(m) {
  const log = document.getElementById('chat-log');
  const div = document.createElement('div');
  div.className = `msg ${m.role}`;
  div.textContent = m.content;
  if (m.emotion || m.source) {
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = [m.emotion, m.source].filter(Boolean).join(' • ');
    div.appendChild(meta);
  }
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

async function loadMemory() {
  const snap = await api.getMemory();
  document.getElementById('mem-count').textContent = String(snap.count);
  document.getElementById('mem-max').textContent = String(snap.maxMessages);

  const log = document.getElementById('chat-log');
  log.innerHTML = '';
  snap.messages.forEach(appendChatMsg);

  const factList = document.getElementById('fact-list');
  factList.innerHTML = '';
  if (!snap.facts.length) {
    const empty = document.createElement('div');
    empty.style.color = 'var(--muted)';
    empty.textContent = 'No saved facts yet. Say "my name is ..." in chat!';
    factList.appendChild(empty);
  } else {
    snap.facts.forEach((fact, idx) => {
      const row = document.createElement('div');
      row.className = 'fact-item';
      const span = document.createElement('span');
      span.textContent = fact;
      const btn = document.createElement('button');
      btn.className = 'btn danger';
      btn.style.padding = '3px 9px';
      btn.style.fontSize = '11.5px';
      btn.textContent = 'Remove';
      btn.addEventListener('click', async () => {
        await api.removeFact(idx);
        loadMemory();
      });
      row.appendChild(span);
      row.appendChild(btn);
      factList.appendChild(row);
    });
  }
}

document.getElementById('chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('chat-text');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  appendChatMsg({ role: 'user', content: text });
  const reply = await api.sendChat(text);
  appendChatMsg({ role: 'assistant', content: reply.text, emotion: reply.emotion, source: reply.source });
});

document.getElementById('btn-clear-mem').addEventListener('click', async () => {
  await api.clearMemory();
  await loadMemory();
  showToast('Memory cleared');
});

// Metrics & About
async function refreshMetrics() {
  const [metrics, status] = await Promise.all([api.getMetrics(), api.getSystemStatus()]);
  document.getElementById('m-ram').textContent = `${metrics.totalMemoryMB.toFixed(0)} MB`;
  document.getElementById('m-cpu').textContent = `${metrics.totalCpuPercent.toFixed(1)} %`;
  document.getElementById('m-disp').textContent = String(status.displays);

  document.getElementById('sys-status').textContent =
    `Processes: ${metrics.processes.length} | ` +
    `Power: ${status.onBattery ? 'Battery' : 'AC / Desktop'} | ` +
    `System Free RAM: ${status.freeMemMB} / ${status.totalMemMB} MB | ` +
    `Active Reminders: ${status.reminders.length}`;
}

document.getElementById('btn-refresh-metrics').addEventListener('click', refreshMetrics);

document.getElementById('btn-reset-all').addEventListener('click', async () => {
  const pub = await api.resetSettings();
  renderSettings(pub);
  showToast('Settings reset to defaults');
});

// Initial load
api.getSettings().then(renderSettings);
api.onSettingsUpdated(renderSettings);
loadMemory();
refreshMetrics();
