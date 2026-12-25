'use strict';

const { screen, powerMonitor } = require('electron');

class BackgroundProcessManager {
  /**
   * Coordinates cursor tracking (30Hz ONLY while robot is visible & unpaused)
   * and automatic pause on system suspend / lock-screen.
   */
  constructor({ windowsIntegration, onPauseStateChange = null }) {
    this.win = windowsIntegration;
    this.onPauseStateChange = onPauseStateChange;

    this._manualPaused = false;
    this._systemPaused = false;
    this._robotVisible = true;
    this._cursorTimer = null;
    this._lastCursorX = -9999;
    this._lastCursorY = -9999;
    this._started = false;
  }

  isPaused() {
    return this._manualPaused || this._systemPaused || !this._robotVisible;
  }

  start() {
    if (this._started) return;
    this._started = true;

    powerMonitor.on('suspend', () => {
      this._systemPaused = true;
      this._syncState();
    });
    powerMonitor.on('resume', () => {
      this._systemPaused = false;
      this._syncState();
    });
    powerMonitor.on('lock-screen', () => {
      this._systemPaused = true;
      this._syncState();
    });
    powerMonitor.on('unlock-screen', () => {
      this._systemPaused = false;
      this._syncState();
    });

    this._robotVisible = this.win.isRobotVisible();
    this._syncState();
  }

  setManualPaused(paused) {
    this._manualPaused = Boolean(paused);
    this.win.setPaused(this._manualPaused);
    this._syncState();
  }

  setRobotVisible(visible) {
    this._robotVisible = Boolean(visible);
    this._syncState();
  }

  _syncState() {
    const paused = this.isPaused();
    if (paused) {
      this._stopCursorPolling();
    } else {
      this._startCursorPolling();
    }

    const robotWin = this.win.robotWindow;
    if (robotWin && !robotWin.isDestroyed() && !robotWin.webContents.isDestroyed()) {
      robotWin.webContents.send('robot:pause-state', { paused });
    }
    if (typeof this.onPauseStateChange === 'function') {
      this.onPauseStateChange(paused);
    }
  }

  _startCursorPolling() {
    if (this._cursorTimer) return;
    // 30Hz polling only while visible and unpaused; skip IPC if cursor unchanged
    this._cursorTimer = setInterval(() => {
      const robotWin = this.win.robotWindow;
      if (!robotWin || robotWin.isDestroyed() || !robotWin.isVisible()) {
        this._stopCursorPolling();
        return;
      }
      const pt = screen.getCursorScreenPoint();
      if (pt.x === this._lastCursorX && pt.y === this._lastCursorY) return;
      this._lastCursorX = pt.x;
      this._lastCursorY = pt.y;

      const [wx, wy, ww, wh] = [...robotWin.getPosition(), ...robotWin.getSize()];
      const relX = (pt.x - (wx + ww / 2)) / Math.max(200, ww * 2);
      const relY = (pt.y - (wy + wh * 0.58)) / Math.max(200, wh * 2);
      const clampedX = Math.max(-1, Math.min(1, relX));
      const clampedY = Math.max(-1, Math.min(1, relY));

      if (!robotWin.webContents.isDestroyed()) {
        robotWin.webContents.send('robot:cursor', {
          screenX: pt.x,
          screenY: pt.y,
          relX: clampedX,
          relY: clampedY,
          inside: pt.x >= wx && pt.x <= wx + ww && pt.y >= wy && pt.y <= wy + wh,
        });
      }
    }, 33);
    if (this._cursorTimer.unref) this._cursorTimer.unref();
  }

  _stopCursorPolling() {
    if (this._cursorTimer) {
      clearInterval(this._cursorTimer);
      this._cursorTimer = null;
    }
  }

  dispose() {
    this._stopCursorPolling();
  }
}

module.exports = { BackgroundProcessManager };
