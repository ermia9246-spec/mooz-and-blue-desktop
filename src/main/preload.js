'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function onChannel(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('emoAPI', {
  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  onSettingsUpdated: (cb) => onChannel('settings:updated', cb),

  // Robot window & mouse interaction
  setIgnoreMouse: (ignore) => ipcRenderer.send('robot:ignore-mouse', Boolean(ignore)),
  moveRobotTo: (x, y) => ipcRenderer.invoke('robot:move-to', { x, y }),
  getRobotBounds: () => ipcRenderer.invoke('robot:get-bounds'),
  showRobotContextMenu: () => ipcRenderer.send('robot:context-menu'),
  focusRobot: () => ipcRenderer.send('robot:focus'),
  resetRobotPosition: () => ipcRenderer.send('robot:reset-position'),
  openPanel: (tab) => ipcRenderer.send('panel:open', tab || 'general'),
  openExternal: (url) => ipcRenderer.send('app:open-external', String(url || '')),

  // Robot events from main
  onCursor: (cb) => onChannel('robot:cursor', cb),
  onPauseState: (cb) => onChannel('robot:pause-state', cb),
  onRobotAction: (cb) => onChannel('robot:action', cb),
  onToggleChat: (cb) => onChannel('robot:toggle-chat', cb),
  onToggleBlueChat: (cb) => onChannel('robot:toggle-blue-chat', cb),
  onToggleMic: (cb) => onChannel('robot:toggle-mic', cb),
  onReminder: (cb) => onChannel('robot:reminder', cb),

  // AI & chat
  sendChat: (text, speaker = 'mooz') => ipcRenderer.invoke('ai:chat', { text: String(text || ''), speaker }),
  describeImage: (question, imageBase64) => ipcRenderer.invoke('ai:vision', { question, imageBase64 }),
  testAIConnection: () => ipcRenderer.invoke('ai:test'),
  transcribeAudio: (base64Audio, mimeType) =>
    ipcRenderer.invoke('voice:transcribe', { base64Audio, mimeType }),
  synthesizeSpeech: (text, speaker = 'mooz') => ipcRenderer.invoke('voice:tts', { text, speaker }),

  // Memory
  getMemory: () => ipcRenderer.invoke('memory:get'),
  clearMemory: () => ipcRenderer.invoke('memory:clear'),
  removeFact: (index) => ipcRenderer.invoke('memory:remove-fact', index),

  // Windows assistant
  openApp: (appKey) => ipcRenderer.invoke('assistant:open-app', appKey),
  getSystemStatus: () => ipcRenderer.invoke('assistant:status'),
  setReminder: (message, delaySeconds) =>
    ipcRenderer.invoke('assistant:reminder', { message, delaySeconds }),
  savePhoto: (base64Jpeg) => ipcRenderer.invoke('assistant:save-photo', base64Jpeg),
  fetchDisplayImage: (query) => ipcRenderer.invoke('assistant:fetch-image', String(query || '')),

  // Metrics & displays
  getDisplays: () => ipcRenderer.invoke('windows:displays'),
  getMetrics: () => ipcRenderer.invoke('app:metrics'),
  onPanelSwitchTab: (cb) => onChannel('panel:switch-tab', cb),

  // Full-desktop seasons overlay
  setSeason: (season) => ipcRenderer.send('season:set', String(season || 'off')),
  onSeasonChange: (cb) => onChannel('season:change', cb),
  setSeasonIgnoreMouse: (ignore) => ipcRenderer.send('season:ignore-mouse', Boolean(ignore)),
  notifySnowballHit: () => ipcRenderer.send('season:snowball-hit'),
  triggerMoozThrowAtScreen: () => ipcRenderer.send('season:mooz-throw-screen'),
  onMoozThrowAtScreen: (cb) => onChannel('season:mooz-throw-screen', cb),
  notifyScreenCleared: () => ipcRenderer.send('season:screen-cleared'),
  notifySeasonEvent: (evt) => ipcRenderer.send('season:event', evt),

  // Self-test reporting
  reportSelfTest: (payload) => ipcRenderer.send('selftest:report', payload),
});
