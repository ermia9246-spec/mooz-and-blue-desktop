'use strict';

const path = require('path');
const fs = require('fs');
const { BrowserWindow, Tray, Menu, nativeImage, screen } = require('electron');

const BASE_ROBOT_SIZE = 320;
const BASE_ROBOT_HEIGHT = 420; // extra space above robot for chat bubble

function resolveIconPath(isPackaged) {
  if (isPackaged) {
    const p = path.join(process.resourcesPath, 'icon.png');
    if (fs.existsSync(p)) return p;
    return path.join(process.resourcesPath, 'icon.ico');
  }
  return path.join(__dirname, '..', '..', 'build', 'icon.png');
}

function getRealWorldSeason(date = new Date()) {
  const m = date.getMonth() + 1; // 1..12
  const d = date.getDate(); // 1..31
  const md = m * 100 + d;
  if (md >= 321 && md <= 621) return 'spring';
  if (md >= 622 && md <= 922) return 'summer';
  if (md >= 923 && md <= 1221) return 'autumn';
  return 'winter'; // Dec 22 - Mar 20
}

class WindowsIntegration {
  /**
   * @param {object} options
   * @param {object} options.app Electron app
   * @param {object} options.settingsManager SettingsManager
   * @param {object} options.callbacks Event callbacks from main
   */
  constructor({ app, settingsManager, callbacks = {} }) {
    this.app = app;
    this.settingsManager = settingsManager;
    this.callbacks = callbacks;

    this.robotWindow = null;
    this.panelWindow = null;
    this.seasonWindow = null;
    this.tray = null;
    this.isQuitting = false;
    this.isPaused = false;
    this.ignoreMouse = true;
    this.seasonIgnoreMouse = true;
    this.iconPath = resolveIconPath(app.isPackaged);
    this._displayHandlersRegistered = false;
  }

  getScaledWindowSize(scale) {
    const s = Math.max(0.5, Math.min(2.0, Number(scale) || 1.0));
    return {
      width: Math.round(BASE_ROBOT_SIZE * s),
      height: Math.round(BASE_ROBOT_HEIGHT * s),
    };
  }

  clampToNearestDisplay(x, y, width, height) {
    const displays = screen.getAllDisplays();
    if (!displays.length) return { x: 100, y: 100, display: null };

    const targetDisplay =
      displays.find((d) => {
        const wa = d.workArea;
        const cx = x + width / 2;
        const cy = y + height / 2;
        return cx >= wa.x && cx <= wa.x + wa.width && cy >= wa.y && cy <= wa.y + wa.height;
      }) || screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }) || screen.getPrimaryDisplay();

    const wa = targetDisplay.workArea;
    const minX = wa.x;
    const maxX = Math.max(wa.x, wa.x + wa.width - width);
    const minY = wa.y;
    const maxY = Math.max(wa.y, wa.y + wa.height - height);

    return {
      x: Math.round(Math.min(maxX, Math.max(minX, x))),
      y: Math.round(Math.min(maxY, Math.max(minY, y))),
      display: targetDisplay,
    };
  }

  getDefaultRobotPosition(width, height) {
    const primary = screen.getPrimaryDisplay();
    const wa = primary.workArea;
    return {
      x: Math.round(wa.x + wa.width - width - 48),
      y: Math.round(wa.y + wa.height - height - 8),
    };
  }

  createRobotWindow() {
    if (this.robotWindow && !this.robotWindow.isDestroyed()) return this.robotWindow;

    const settings = this.settingsManager.getAll().general;
    const { width, height } = this.getScaledWindowSize(settings.scale);
    let pos = this.getDefaultRobotPosition(width, height);
    if (Number.isFinite(settings.windowX) && Number.isFinite(settings.windowY)) {
      pos = this.clampToNearestDisplay(settings.windowX, settings.windowY, width, height);
    }

    this.robotWindow = new BrowserWindow({
      width,
      height,
      x: pos.x,
      y: pos.y,
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: Boolean(settings.alwaysOnTop),
      hasShadow: false,
      fullscreenable: false,
      maximizable: false,
      minimizable: false,
      show: false,
      icon: this.iconPath,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    this.robotWindow.setMenuBarVisibility(false);
    this.robotWindow.setAlwaysOnTop(Boolean(settings.alwaysOnTop), 'screen-saver');
    this.robotWindow.setIgnoreMouseEvents(true, { forward: true });
    this.ignoreMouse = true;

    this.robotWindow.loadFile(path.join(__dirname, '..', 'renderer', 'robot', 'index.html'));

    this.robotWindow.once('ready-to-show', () => {
      if (this.settingsManager.getAll().general.showOnStartup && !process.argv.includes('--hidden')) {
        this.robotWindow.showInactive();
      }
      if (typeof this.callbacks.onRobotReady === 'function') {
        this.callbacks.onRobotReady();
      }
    });

    this.robotWindow.on('close', (e) => {
      if (!this.isQuitting) {
        e.preventDefault();
        this.robotWindow.hide();
        this.updateTrayMenu();
      }
    });

    this.robotWindow.on('moved', () => {
      if (!this.robotWindow || this.robotWindow.isDestroyed()) return;
      const [x, y] = this.robotWindow.getPosition();
      this.settingsManager.update({ general: { windowX: x, windowY: y } });
    });

    this._registerDisplayHandlers();
    return this.robotWindow;
  }

  _registerDisplayHandlers() {
    if (this._displayHandlersRegistered) return;
    this._displayHandlersRegistered = true;

    const reclamp = () => {
      if (!this.robotWindow || this.robotWindow.isDestroyed()) return;
      const [x, y] = this.robotWindow.getPosition();
      const [w, h] = this.robotWindow.getSize();
      const clamped = this.clampToNearestDisplay(x, y, w, h);
      if (clamped.x !== x || clamped.y !== y) {
        this.robotWindow.setPosition(clamped.x, clamped.y, false);
      }
      if (typeof this.callbacks.onDisplaysChanged === 'function') {
        this.callbacks.onDisplaysChanged(this.getDisplaysInfo());
      }
    };

    screen.on('display-removed', reclamp);
    screen.on('display-metrics-changed', reclamp);
    screen.on('display-added', () => {
      if (typeof this.callbacks.onDisplaysChanged === 'function') {
        this.callbacks.onDisplaysChanged(this.getDisplaysInfo());
      }
    });
  }

  getDisplaysInfo() {
    return screen.getAllDisplays().map((d) => ({
      id: d.id,
      bounds: d.bounds,
      workArea: d.workArea,
      scaleFactor: d.scaleFactor,
    }));
  }

  createSeasonWindow() {
    if (this.seasonWindow && !this.seasonWindow.isDestroyed()) return this.seasonWindow;
    const primary = screen.getPrimaryDisplay();
    const { x, y, width, height } = primary.bounds;

    this.seasonWindow = new BrowserWindow({
      x,
      y,
      width,
      height,
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      focusable: false,
      fullscreenable: false,
      maximizable: false,
      minimizable: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    this.seasonWindow.setMenuBarVisibility(false);
    this.seasonWindow.setAlwaysOnTop(true, 'screen-saver');
    this.seasonWindow.setIgnoreMouseEvents(true, { forward: true });
    this.seasonIgnoreMouse = true;
    this.seasonWindow.loadFile(path.join(__dirname, '..', 'renderer', 'seasons', 'index.html'));
    return this.seasonWindow;
  }

  applySeason(season) {
    const valid = ['auto', 'off', 'winter', 'spring', 'summer', 'autumn'];
    const raw = valid.includes(season) ? season : 'auto';
    const target = raw === 'auto' ? getRealWorldSeason() : raw;

    if (target === 'off') {
      if (this.seasonWindow && !this.seasonWindow.isDestroyed()) {
        this.setSeasonIgnoreMouseEvents(true);
        this.seasonWindow.webContents.send('season:change', { season: 'off' });
        this.seasonWindow.hide();
      }
      this.updateTrayMenu();
      return;
    }

    const win = this.createSeasonWindow();
    const primary = screen.getPrimaryDisplay();
    win.setBounds(primary.bounds, false);
    const sendNow = () => {
      if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send('season:change', { season: target });
        win.showInactive();
        // Keep Mooz floating cleanly ABOVE the season particles
        if (this.robotWindow && !this.robotWindow.isDestroyed()) {
          this.robotWindow.setAlwaysOnTop(Boolean(this.settingsManager.getAll().general.alwaysOnTop), 'screen-saver');
        }
      }
    };
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', sendNow);
    } else {
      sendNow();
    }
    this.updateTrayMenu();
  }

  createPanelWindow() {
    if (this.panelWindow && !this.panelWindow.isDestroyed()) {
      return this.panelWindow;
    }

    this.panelWindow = new BrowserWindow({
      width: 880,
      height: 620,
      minWidth: 740,
      minHeight: 520,
      title: 'Mooz Desktop — Control Panel',
      backgroundColor: '#12131a',
      icon: this.iconPath,
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.panelWindow.setMenuBarVisibility(false);
    this.panelWindow.loadFile(path.join(__dirname, '..', 'renderer', 'panel', 'index.html'));

    // Closing control panel hides it instead of quitting the background app
    this.panelWindow.on('close', (e) => {
      if (!this.isQuitting) {
        e.preventDefault();
        this.panelWindow.hide();
        if (typeof this.callbacks.onPanelHidden === 'function') {
          this.callbacks.onPanelHidden();
        }
      }
    });

    return this.panelWindow;
  }

  showPanel(tab = null) {
    const win = this.createPanelWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (tab && !win.webContents.isDestroyed()) {
      win.webContents.send('panel:switch-tab', tab);
    }
  }

  hidePanel() {
    if (this.panelWindow && !this.panelWindow.isDestroyed()) {
      this.panelWindow.hide();
    }
  }

  showRobot() {
    const win = this.createRobotWindow();
    win.showInactive();
    this.updateTrayMenu();
    if (typeof this.callbacks.onVisibilityChange === 'function') {
      this.callbacks.onVisibilityChange(true);
    }
  }

  hideRobot() {
    if (this.robotWindow && !this.robotWindow.isDestroyed()) {
      this.robotWindow.hide();
    }
    this.updateTrayMenu();
    if (typeof this.callbacks.onVisibilityChange === 'function') {
      this.callbacks.onVisibilityChange(false);
    }
  }

  toggleRobotVisibility() {
    if (this.isRobotVisible()) this.hideRobot();
    else this.showRobot();
  }

  isRobotVisible() {
    return Boolean(this.robotWindow && !this.robotWindow.isDestroyed() && this.robotWindow.isVisible());
  }

  setIgnoreMouseEvents(ignore) {
    if (!this.robotWindow || this.robotWindow.isDestroyed()) return;
    const next = Boolean(ignore);
    if (next === this.ignoreMouse) return;
    this.ignoreMouse = next;
    this.robotWindow.setIgnoreMouseEvents(next, { forward: true });
  }

  setSeasonIgnoreMouseEvents(ignore) {
    if (!this.seasonWindow || this.seasonWindow.isDestroyed()) return;
    const next = Boolean(ignore);
    if (next === this.seasonIgnoreMouse) return;
    this.seasonIgnoreMouse = next;
    this.seasonWindow.setIgnoreMouseEvents(next, { forward: true });
  }

  applyRobotSettings(settings) {
    if (!this.robotWindow || this.robotWindow.isDestroyed()) return;
    const g = settings.general || {};
    this.robotWindow.setAlwaysOnTop(Boolean(g.alwaysOnTop), 'screen-saver');

    const { width, height } = this.getScaledWindowSize(g.scale);
    const [curW, curH] = this.robotWindow.getSize();
    if (curW !== width || curH !== height) {
      const [x, y] = this.robotWindow.getPosition();
      // Keep feet anchored near bottom edge when scaling
      const newY = y + (curH - height);
      const newX = x + Math.round((curW - width) / 2);
      const clamped = this.clampToNearestDisplay(newX, newY, width, height);
      this.robotWindow.setBounds({ x: clamped.x, y: clamped.y, width, height }, false);
    }
    this.applyStartWithWindows(Boolean(g.startWithWindows));
    this.applySeason(g.season || 'off');
    this.updateTrayMenu();
  }

  applyStartWithWindows(enabled) {
    if (!this.app.isPackaged) {
      // Avoid writing dev electron.exe into HKCU Run unless packaged
      return;
    }
    try {
      this.app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        args: ['--hidden'],
      });
    } catch {
      // Ignore permission errors gracefully
    }
  }

  moveRobotTo(x, y) {
    if (!this.robotWindow || this.robotWindow.isDestroyed()) return null;
    const [w, h] = this.robotWindow.getSize();
    const clamped = this.clampToNearestDisplay(x, y, w, h);
    this.robotWindow.setPosition(clamped.x, clamped.y, false);
    return clamped;
  }

  resetRobotPosition() {
    if (!this.robotWindow || this.robotWindow.isDestroyed()) return;
    const [w, h] = this.robotWindow.getSize();
    const pos = this.getDefaultRobotPosition(w, h);
    this.robotWindow.setPosition(pos.x, pos.y, false);
    this.settingsManager.update({ general: { windowX: pos.x, windowY: pos.y } });
  }

  createTray() {
    if (this.tray && !this.tray.isDestroyed()) return this.tray;
    let image;
    try {
      image = nativeImage.createFromPath(this.iconPath);
      if (image.isEmpty()) image = nativeImage.createEmpty();
      else image = image.resize({ width: 16, height: 16 });
    } catch {
      image = nativeImage.createEmpty();
    }

    this.tray = new Tray(image);
    this.tray.setToolTip('Mooz Desktop');
    this.tray.on('double-click', () => {
      if (typeof this.callbacks.onOpenPanel === 'function') this.callbacks.onOpenPanel();
      else this.showPanel();
    });
    this.updateTrayMenu();
    return this.tray;
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
    this.updateTrayMenu();
  }

  updateTrayMenu() {
    if (!this.tray || this.tray.isDestroyed()) return;
    const visible = this.isRobotVisible();
    const startWithWindows = Boolean(this.settingsManager.getAll().general.startWithWindows);

    const template = [
      {
        label: visible ? 'Hide Mooz' : 'Show Mooz',
        click: () => this.toggleRobotVisibility(),
      },
      {
        label: 'Open Control Panel',
        click: () => this.showPanel('general'),
      },
      {
        label: 'Open Chat',
        accelerator: 'Ctrl+Alt+E',
        click: () => {
          if (typeof this.callbacks.onToggleChat === 'function') this.callbacks.onToggleChat();
        },
      },
      { type: 'separator' },
      {
        label: 'Actions',
        submenu: [
          {
            label: '💙 Show Brother Blue',
            click: () => this.callbacks.onAction?.('brother-show'),
          },
          {
            label: 'Hide Brother Blue',
            click: () => this.callbacks.onAction?.('brother-hide'),
          },
          {
            label: '😜 Blue Mischief!',
            click: () => this.callbacks.onAction?.('brother-mischief'),
          },
          {
            label: 'Dance',
            click: () => this.callbacks.onAction?.('dance'),
          },
          {
            label: 'Sing & Dance',
            click: () => this.callbacks.onAction?.('sing'),
          },
          {
            label: 'Spin',
            click: () => this.callbacks.onAction?.('spin'),
          },
          {
            label: 'Peek-a-Boo',
            click: () => this.callbacks.onAction?.('peekaboo'),
          },
          {
            label: 'Chase Mouse',
            click: () => this.callbacks.onAction?.('chase'),
          },
          {
            label: 'Feed Mooz',
            click: () => this.callbacks.onAction?.('eat'),
          },
          {
            label: 'Give Medicine (Heal Mooz)',
            click: () => this.callbacks.onAction?.('heal'),
          },
          {
            label: '❄️ Throw Snowball!',
            click: () => this.callbacks.onAction?.('snowball'),
          },
          {
            label: '☃️ Mooz Throws Snow at Screen!',
            click: () => this.callbacks.onAction?.('snowball-screen'),
          },
          { type: 'separator' },
          {
            label: '🐍 Snake Game',
            click: () => this.callbacks.onAction?.('snake-start'),
          },
          {
            label: '🏓 Pong Game',
            click: () => this.callbacks.onAction?.('pong-start'),
          },
          {
            label: '💡 Simon Memory Game',
            click: () => this.callbacks.onAction?.('simon-start'),
          },
          {
            label: '⏱️ Start Pomodoro (25m)',
            click: () => this.callbacks.onAction?.('pomodoro-start'),
          },
          {
            label: '🎵 Toggle Music Mode',
            click: () => this.callbacks.onAction?.('music-mode'),
          },
          {
            label: 'Charge on Board',
            click: () => this.callbacks.onAction?.('charge'),
          },
          {
            label: 'Reset Face Display (Show Eyes)',
            click: () => this.callbacks.onAction?.('clear-screen'),
          },
          {
            label: 'Walk',
            click: () => this.callbacks.onAction?.('walk'),
          },
          {
            label: 'Jump',
            click: () => this.callbacks.onAction?.('jump'),
          },
          {
            label: 'Sleep',
            click: () => this.callbacks.onAction?.('sleep'),
          },
        ],
      },
      {
        label: 'Seasons (Desktop Weather)',
        submenu: [
          {
            label: `🌍 Auto (Real Season: ${getRealWorldSeason()})`,
            type: 'radio',
            checked: (this.settingsManager.getAll().general.season || 'auto') === 'auto',
            click: () => this.callbacks.onSetSeason?.('auto'),
          },
          { type: 'separator' },
          {
            label: '❄️ Winter (Snow — Mooz gets cold!)',
            type: 'radio',
            checked: this.settingsManager.getAll().general.season === 'winter',
            click: () => this.callbacks.onSetSeason?.('winter'),
          },
          {
            label: '🌸 Spring (Cherry Blossoms)',
            type: 'radio',
            checked: this.settingsManager.getAll().general.season === 'spring',
            click: () => this.callbacks.onSetSeason?.('spring'),
          },
          {
            label: '☀️ Summer (Sunbeams)',
            type: 'radio',
            checked: this.settingsManager.getAll().general.season === 'summer',
            click: () => this.callbacks.onSetSeason?.('summer'),
          },
          {
            label: '🍂 Autumn (Falling Leaves)',
            type: 'radio',
            checked: this.settingsManager.getAll().general.season === 'autumn',
            click: () => this.callbacks.onSetSeason?.('autumn'),
          },
          { type: 'separator' },
          {
            label: 'Off',
            type: 'radio',
            checked: (this.settingsManager.getAll().general.season || 'off') === 'off',
            click: () => this.callbacks.onSetSeason?.('off'),
          },
        ],
      },
      {
        label: this.isPaused ? 'Resume Animation' : 'Pause Animation',
        type: 'checkbox',
        checked: this.isPaused,
        click: () => this.callbacks.onTogglePause?.(!this.isPaused),
      },
      {
        label: 'Reset Position',
        click: () => this.resetRobotPosition(),
      },
      {
        label: 'Hands-free listening (say "Mooz")',
        type: 'checkbox',
        checked: Boolean(this.settingsManager.getAll().voice.handsFree),
        click: (menuItem) => {
          this.settingsManager.update({ voice: { handsFree: menuItem.checked } });
          this.callbacks.onSettingsChanged?.();
        },
      },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: startWithWindows,
        click: (menuItem) => {
          this.settingsManager.update({ general: { startWithWindows: menuItem.checked } });
          this.applyStartWithWindows(menuItem.checked);
          this.callbacks.onSettingsChanged?.();
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Mooz Desktop',
        click: () => {
          this.isQuitting = true;
          this.app.quit();
        },
      },
    ];

    this.tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  showRobotContextMenu() {
    if (!this.robotWindow || this.robotWindow.isDestroyed()) return;
    const menu = Menu.buildFromTemplate([
      { label: 'Chat with Mooz', click: () => this.callbacks.onToggleChat?.() },
      { label: 'Open Control Panel', click: () => this.showPanel('general') },
      { type: 'separator' },
      { label: '💙 Show Brother Blue', click: () => this.callbacks.onAction?.('brother-show') },
      { label: 'Hide Brother Blue', click: () => this.callbacks.onAction?.('brother-hide') },
      { label: '😜 Blue Mischief!', click: () => this.callbacks.onAction?.('brother-mischief') },
      { label: 'Dance!', click: () => this.callbacks.onAction?.('dance') },
      { label: 'Sing & Dance', click: () => this.callbacks.onAction?.('sing') },
      { label: 'Spin!', click: () => this.callbacks.onAction?.('spin') },
      { label: 'Peek-a-Boo', click: () => this.callbacks.onAction?.('peekaboo') },
      { label: 'Chase Mouse', click: () => this.callbacks.onAction?.('chase') },
      { label: 'Feed Mooz', click: () => this.callbacks.onAction?.('eat') },
      { label: 'Give Medicine (Heal Mooz)', click: () => this.callbacks.onAction?.('heal') },
      { label: '❄️ Throw Snowball!', click: () => this.callbacks.onAction?.('snowball') },
      { label: '☃️ Mooz Throws Snow at Screen!', click: () => this.callbacks.onAction?.('snowball-screen') },
      { label: '🐍 Snake / Pong / Simon', submenu: [
        { label: '🐍 Snake Game', click: () => this.callbacks.onAction?.('snake-start') },
        { label: '🏓 Pong Game', click: () => this.callbacks.onAction?.('pong-start') },
        { label: '💡 Simon Memory Game', click: () => this.callbacks.onAction?.('simon-start') },
        { label: '❌ Tic-Tac-Toe', click: () => this.callbacks.onAction?.('ttt-start') },
      ]},
      { label: '👕 Wardrobe', submenu: [
        { label: '🕶️ Sunglasses', click: () => this.callbacks.onAction?.('accessory', { accessory: 'sunglasses' }) },
        { label: '🌸 Flower Crown', click: () => this.callbacks.onAction?.('accessory', { accessory: 'flowerCrown' }) },
        { label: '🧶 Winter Beanie', click: () => this.callbacks.onAction?.('accessory', { accessory: 'winterBeanie' }) },
        { label: '🎉 Party Hat', click: () => this.callbacks.onAction?.('accessory', { accessory: 'partyHat' }) },
        { label: 'Remove Accessory', click: () => this.callbacks.onAction?.('accessory', { accessory: 'none' }) },
        { type: 'separator' },
        { label: '⏱️ Start Pomodoro (25m)', click: () => this.callbacks.onAction?.('pomodoro-start') },
        { label: '🎵 Music Beat Mode', click: () => this.callbacks.onAction?.('music-mode') },
      ]},
      { label: 'Charge on Board', click: () => this.callbacks.onAction?.('charge') },
      { label: 'Reset Face Display (Show Eyes)', click: () => this.callbacks.onAction?.('clear-screen') },
      {
        label: 'Seasons',
        submenu: [
          { label: '🌍 Auto (Real Season)', click: () => this.callbacks.onSetSeason?.('auto') },
          { label: '❄️ Winter', click: () => this.callbacks.onSetSeason?.('winter') },
          { label: '🌸 Spring', click: () => this.callbacks.onSetSeason?.('spring') },
          { label: '☀️ Summer', click: () => this.callbacks.onSetSeason?.('summer') },
          { label: '🍂 Autumn', click: () => this.callbacks.onSetSeason?.('autumn') },
          { label: 'Off', click: () => this.callbacks.onSetSeason?.('off') },
        ],
      },
      { label: 'Walk Around', click: () => this.callbacks.onAction?.('walk') },
      { label: 'Jump!', click: () => this.callbacks.onAction?.('jump') },
      { label: 'Go to Sleep', click: () => this.callbacks.onAction?.('sleep') },
      { type: 'separator' },
      { label: this.isPaused ? 'Resume' : 'Pause', click: () => this.callbacks.onTogglePause?.(!this.isPaused) },
      { label: 'Hide Mooz', click: () => this.hideRobot() },
      {
        label: 'Quit',
        click: () => {
          this.isQuitting = true;
          this.app.quit();
        },
      },
    ]);
    menu.popup({ window: this.robotWindow });
  }

  dispose() {
    this.isQuitting = true;
    if (this.tray && !this.tray.isDestroyed()) {
      this.tray.destroy();
      this.tray = null;
    }
    if (this.panelWindow && !this.panelWindow.isDestroyed()) {
      this.panelWindow.destroy();
      this.panelWindow = null;
    }
    if (this.seasonWindow && !this.seasonWindow.isDestroyed()) {
      this.seasonWindow.destroy();
      this.seasonWindow = null;
    }
    if (this.robotWindow && !this.robotWindow.isDestroyed()) {
      this.robotWindow.destroy();
      this.robotWindow = null;
    }
  }
}

module.exports = { WindowsIntegration, BASE_ROBOT_SIZE, BASE_ROBOT_HEIGHT };
