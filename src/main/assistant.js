'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function findEdgePath() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

// Strict whitelist of safe Windows apps
const ALLOWED_APPS = Object.freeze({
  notepad: { cmd: 'notepad.exe', args: [] },
  calc: { cmd: 'calc.exe', args: [] },
  explorer: { cmd: 'explorer.exe', args: [] },
  mspaint: { cmd: 'mspaint.exe', args: [] },
  settings: { uri: 'ms-settings:' },
  taskmgr: { cmd: 'taskmgr.exe', args: [] },
  edge: { edge: true },
});

const ALLOWED_KEY_CODES = new Set(['[char]173', '[char]174', '[char]175', '[char]176', '[char]177', '[char]179']);

class WindowsAssistant {
  /**
   * @param {object} options
   * @param {object} [options.shell] Electron shell
   * @param {object} [options.powerMonitor] Electron powerMonitor
   * @param {Function} [options.onReminder] Callback when a reminder fires
   */
  constructor({ shell = null, powerMonitor = null, onReminder = null, preferredBrowser = 'edge' } = {}) {
    this.shell = shell;
    this.powerMonitor = powerMonitor;
    this.onReminder = onReminder;
    this.preferredBrowser = preferredBrowser === 'default' ? 'default' : 'edge';
    this._reminders = new Map();
    this._nextReminderId = 1;
  }

  setPreferredBrowser(mode) {
    this.preferredBrowser = mode === 'default' ? 'default' : 'edge';
  }

  getAllowedApps() {
    return Object.keys(ALLOWED_APPS);
  }

  openApp(appKey) {
    const key = String(appKey || '').toLowerCase().trim();
    const spec = ALLOWED_APPS[key];
    if (!spec) {
      return { ok: false, error: `App "${key}" is not allowed.` };
    }
    try {
      if (spec.edge) {
        const edgeExe = findEdgePath() || 'msedge.exe';
        const child = spawn(edgeExe, [], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });
        child.unref();
        return { ok: true, app: key };
      }
      if (spec.uri) {
        if (this.shell && typeof this.shell.openExternal === 'function') {
          this.shell.openExternal(spec.uri);
          return { ok: true, app: key };
        }
        return { ok: false, error: 'Shell unavailable' };
      }
      const child = spawn(spec.cmd, spec.args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      return { ok: true, app: key };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  openUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, error: 'Only http/https URLs are permitted.' };
      }
      if (this.preferredBrowser === 'edge') {
        const edgeExe = findEdgePath();
        if (edgeExe) {
          const child = spawn(edgeExe, [parsed.toString()], {
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          });
          child.unref();
          return { ok: true, url: parsed.toString(), browser: 'edge' };
        }
      }
      if (!this.shell || typeof this.shell.openExternal !== 'function') {
        return { ok: false, error: 'Shell unavailable' };
      }
      this.shell.openExternal(parsed.toString());
      return { ok: true, url: parsed.toString(), browser: 'default' };
    } catch {
      return { ok: false, error: 'Invalid URL.' };
    }
  }

  openNewTab() {
    try {
      const edgeExe = findEdgePath();
      if (edgeExe) {
        const child = spawn(edgeExe, ['--new-tab'], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });
        child.unref();
        return { ok: true, browser: 'edge' };
      }
      return this.openUrl('https://www.bing.com');
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  /** Send a media/volume key (whitelisted codes only). */
  sendMediaKey(code, repeat = 1) {
    if (!ALLOWED_KEY_CODES.has(code)) return { ok: false, error: 'Key not allowed' };
    const n = Math.max(1, Math.min(10, Number(repeat) || 1));
    try {
      const script = `$s = New-Object -ComObject WScript.Shell; 1..${n} | ForEach-Object { $s.SendKeys(${code}) }`;
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  lockScreen() {
    try {
      const child = spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  getTimeInfo() {
    const now = new Date();
    return {
      iso: now.toISOString(),
      time: now.toLocaleTimeString(),
      date: now.toLocaleDateString(),
    };
  }

  getPowerStatus() {
    let onBattery = false;
    try {
      if (this.powerMonitor && typeof this.powerMonitor.isOnBatteryPower === 'function') {
        onBattery = Boolean(this.powerMonitor.isOnBatteryPower());
      }
    } catch {
      onBattery = false;
    }
    return {
      onBattery,
      freeMemMB: Math.round(os.freemem() / 1024 / 1024),
      totalMemMB: Math.round(os.totalmem() / 1024 / 1024),
      uptimeMinutes: Math.round(os.uptime() / 60),
    };
  }

  setReminder(message, delaySeconds) {
    const cleanMsg = String(message || 'Reminder!').trim().slice(0, 200);
    const seconds = Math.max(1, Math.min(86400, Number(delaySeconds) || 0));
    if (!seconds) return { ok: false, error: 'Invalid delay' };

    const id = this._nextReminderId++;
    const timer = setTimeout(() => {
      this._reminders.delete(id);
      if (typeof this.onReminder === 'function') {
        this.onReminder({ id, message: cleanMsg });
      }
    }, seconds * 1000);
    if (timer.unref) timer.unref();

    this._reminders.set(id, { id, message: cleanMsg, dueAt: Date.now() + seconds * 1000, timer });
    return { ok: true, id, message: cleanMsg, delaySeconds: seconds };
  }

  cancelReminder(id) {
    const item = this._reminders.get(Number(id));
    if (!item) return false;
    clearTimeout(item.timer);
    this._reminders.delete(Number(id));
    return true;
  }

  listReminders() {
    return Array.from(this._reminders.values()).map(({ id, message, dueAt }) => ({ id, message, dueAt }));
  }

  async getWeather(city = '') {
    const cleanCity = String(city || '').trim().slice(0, 60);
    const url = `https://wttr.in/${encodeURIComponent(cleanCity)}?format=j1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const data = await res.json();
      const cur = data?.current_condition?.[0];
      const area = data?.nearest_area?.[0]?.areaName?.[0]?.value || cleanCity || 'your location';
      if (!cur) return { ok: false, error: 'Weather data not found.' };
      return {
        ok: true,
        city: area,
        tempC: cur.temp_C,
        feelsLikeC: cur.FeelsLikeC,
        desc: cur.weatherDesc?.[0]?.value || '',
      };
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, error: err.message || 'Weather service unreachable.' };
    }
  }

  savePhoto(base64Jpeg) {
    try {
      const b64 = String(base64Jpeg || '').trim();
      if (!b64 || b64.length > 6_000_000) return { ok: false, error: 'Invalid image data.' };
      const dir = path.join(os.homedir(), 'Pictures', 'Mooz Photos');
      fs.mkdirSync(dir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const filePath = path.join(dir, `mooz-${ts}.jpg`);
      fs.writeFileSync(filePath, Buffer.from(b64, 'base64'));
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async searchAndFetchImage(rawQuery) {
    const query = String(rawQuery || '').trim().slice(0, 140);
    if (!query) return { ok: false, error: 'Image query is empty.' };

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    };

    try {
      const searchUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&first=1&count=8&safeSearch=Strict`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(searchUrl, { headers, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return { ok: false, error: `Image search failed (HTTP ${res.status})` };
      const html = await res.text();
      const urls = [...html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g)]
        .map((m) => m[1])
        .filter((u) => !/\.svg(\?|$)/i.test(u))
        .slice(0, 6);

      for (const imgUrl of urls) {
        try {
          const ic = new AbortController();
          const it = setTimeout(() => ic.abort(), 6000);
          const ir = await fetch(imgUrl, { headers, signal: ic.signal });
          clearTimeout(it);
          if (!ir.ok) continue;
          const ct = String(ir.headers.get('content-type') || '').toLowerCase();
          if (!ct.startsWith('image/') || ct.includes('svg')) continue;
          const buf = Buffer.from(await ir.arrayBuffer());
          if (buf.length < 1500 || buf.length > 4_000_000) continue;
          const mime = ct.split(';')[0];
          return {
            ok: true,
            dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
            url: imgUrl,
            query,
          };
        } catch {
          // Try next image URL
        }
      }
      return { ok: false, error: 'No suitable image found.' };
    } catch (err) {
      return { ok: false, error: err.message || 'Failed to fetch image.' };
    }
  }

  dispose() {
    for (const item of this._reminders.values()) {
      clearTimeout(item.timer);
    }
    this._reminders.clear();
  }
}

module.exports = { WindowsAssistant, ALLOWED_APPS, findEdgePath };
