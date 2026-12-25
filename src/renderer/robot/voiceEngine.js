/**
 * Voice Engine:
 * - Text-to-Speech (TTS): Web SpeechSynthesis API backed by Windows SAPI voices.
 * - Speech-to-Text (STT): Electron does not ship Google's Web Speech API backend,
 *   so we record audio via MediaRecorder and send it to OpenAI/Groq Whisper through
 *   the main process IPC when an API key is configured.
 */

export class VoiceEngine {
  constructor({ api, onTalkingChange = null }) {
    this.api = api;
    this.onTalkingChange = onTalkingChange;
    this.settings = {
      ttsEnabled: false,
      voiceName: '',
      rate: 1.05,
      pitch: 1.15,
      volume: 0.9,
    };
    this.mediaRecorder = null;
    this.chunks = [];
    this.isRecording = false;
    this.isPlayingAudio = false;
    this._muteVadUntil = 0;
    this._ttsAudioCtx = null;
    this._ttsSource = null;
    this._chirpCtx = null;
  }

  updateSettings(voiceSettings) {
    if (!voiceSettings || typeof voiceSettings !== 'object') return;
    Object.assign(this.settings, voiceSettings);
  }

  getVoices() {
    if (!('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices().map((v) => ({
      name: v.name,
      lang: v.lang,
      default: v.default,
    }));
  }

  /** Capture ONE webcam frame as JPEG base64, then release the camera immediately. */
  async captureFrame() {
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, error: 'Camera is not available.' };
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => setTimeout(r, 700)); // let auto-exposure settle
      const c = document.createElement('canvas');
      c.width = video.videoWidth || 640;
      c.height = video.videoHeight || 480;
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', 0.8);
      return { ok: true, base64: dataUrl.split(',')[1] };
    } catch (err) {
      return { ok: false, error: `Webcam access failed: ${err.message}` };
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }

  /**
   * Privacy-safe LOCAL webcam presence check (never sends any image to the cloud).
   * Detects whether a person is sitting in front of the webcam using center skin-tone
   * ratio and frame-difference motion, then immediately releases the camera.
   */
  async checkWebcamPresence() {
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, present: false };
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 160, height: 120 }, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => setTimeout(r, 350));

      const w = 80;
      const h = 60;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;

      let skinPixels = 0;
      let centerPixels = 0;
      let motionDiff = 0;
      const total = w * h;
      const prev = this._prevPresenceFrame;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          if (prev) {
            motionDiff += Math.abs(r - prev[i]) + Math.abs(g - prev[i + 1]) + Math.abs(b - prev[i + 2]);
          }

          // Center 60% region skin-tone check (works for quiet sitting in front of webcam)
          if (x >= 16 && x < 64 && y >= 6 && y < 54) {
            centerPixels++;
            if (
              r > 80 &&
              g > 40 &&
              b > 20 &&
              r > g &&
              r > b &&
              Math.max(r, g, b) - Math.min(r, g, b) > 15 &&
              Math.abs(r - g) > 12
            ) {
              skinPixels++;
            }
          }
        }
      }

      this._prevPresenceFrame = new Uint8ClampedArray(data);
      const skinRatio = centerPixels > 0 ? skinPixels / centerPixels : 0;
      const avgMotion = prev ? motionDiff / (total * 3) : 0;
      const present = skinRatio >= 0.055 || avgMotion >= 4.5;
      return { ok: true, present, skinRatio, avgMotion };
    } catch {
      return { ok: false, present: false };
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }

  /**
   * Hands-free listening with simple voice-activity detection (VAD).
   * Calls onVoiceStart when speech is detected (for instant visible reaction) and
   * onUtterance(result) with the Whisper transcript once the speaker pauses.
   */
  async startListening({ onVoiceStart, onUtterance, onError }) {
    if (this.listening) return { ok: true };
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, error: 'Microphone API unavailable.' };
    try {
      this._micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      return { ok: false, error: `Microphone access denied: ${err.message}` };
    }
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(this._micStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    this._audioCtx = ctx;
    this.listening = true;

    let noise = 0.01;
    let speaking = false;
    let lastLoudAt = 0;
    let loudMs = 0;
    let startedAt = 0;
    let recorder = null;
    let chunks = [];

    const finish = () => {
      if (!recorder) return;
      const rec = recorder;
      const dur = performance.now() - startedAt;
      const activeMs = loudMs;
      loudMs = 0;
      recorder = null;
      rec.onstop = async () => {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        chunks = [];
        if (dur < 500 || activeMs < 450 || blob.size < 1800) return;
        try {
          const result = await this.transcribeBlob(blob);
          onUtterance?.(result);
        } catch (err) {
          onError?.(err.message);
        }
      };
      try { rec.stop(); } catch { /* already stopped */ }
    };

    this._vadTimer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      // Ignore our own voice and short post-playback echo tail
      const selfTalking =
        this.isPlayingAudio ||
        Date.now() < this._muteVadUntil ||
        ('speechSynthesis' in window && window.speechSynthesis.speaking);
      if (selfTalking) {
        if (speaking) {
          speaking = false;
          loudMs = 0;
          if (recorder) {
            const dead = recorder;
            recorder = null;
            dead.onstop = () => { chunks = []; };
            try { dead.stop(); } catch { /* ignore */ }
          }
        }
        return;
      }
      const threshold = Math.max(0.045, noise * 3.5);
      const loud = rms > threshold;
      if (!loud) noise = noise * 0.95 + rms * 0.05;

      if (loud) {
        lastLoudAt = now;
        loudMs += 100;
        if (!speaking) {
          speaking = true;
          startedAt = now;
          loudMs = 100;
          chunks = [];
          try {
            const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
            recorder = new MediaRecorder(this._micStream, { mimeType: mime });
            recorder.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
            recorder.start();
          } catch (err) {
            onError?.(err.message);
          }
          onVoiceStart?.();
        }
      }
      if (speaking && (now - lastLoudAt > 1200 || now - startedAt > 15000)) {
        speaking = false;
        finish();
      }
    }, 100);
    return { ok: true };
  }

  stopListening() {
    this.listening = false;
    if (this._vadTimer) clearInterval(this._vadTimer);
    this._vadTimer = null;
    this._micStream?.getTracks().forEach((t) => t.stop());
    this._micStream = null;
    if (this._audioCtx) this._audioCtx.close().catch(() => {});
    this._audioCtx = null;
  }

  /** Convert any recorded blob to 16 kHz mono WAV (accepted by Gemini, Whisper and Groq) and transcribe. */
  async transcribeBlob(blob) {
    const ctx = new AudioContext();
    try {
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      const rate = 16000;
      const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
      const srcNode = off.createBufferSource();
      srcNode.buffer = decoded;
      srcNode.connect(off.destination);
      srcNode.start();
      const pcm = (await off.startRendering()).getChannelData(0);
      const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
      const w = (o, s) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); wav.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
      wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true);
      wav.setUint16(34, 16, true); w(36, 'data'); wav.setUint32(40, pcm.length * 2, true);
      for (let i = 0; i < pcm.length; i++) {
        wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
      }
      const bytes = new Uint8Array(wav.buffer);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return await this.api.transcribeAudio(btoa(bin), 'audio/wav');
    } catch (err) {
      return { ok: false, error: `Audio conversion failed: ${err.message}` };
    } finally {
      ctx.close().catch(() => {});
    }
  }

  /** Cute procedural robot electronic chirp/beep (original synthesized audio). */
  playRobotChirp(mood = 'happy') {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this._chirpCtx || this._chirpCtx.state === 'closed') {
        this._chirpCtx = new AC();
      }
      const ctx = this._chirpCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const now = ctx.currentTime;
      const vol = Math.max(0.04, Math.min(0.25, (Number(this.settings.volume) || 0.9) * 0.16));
      const patterns = {
        happy: [[520, 780, 0.09], [860, 1180, 0.11]],
        surprised: [[480, 1280, 0.14]],
        love: [[660, 880, 0.1], [880, 1100, 0.1], [1100, 1320, 0.14]],
        curious: [[540, 820, 0.15]],
        sleepy: [[440, 260, 0.24]],
        sad: [[500, 320, 0.2]],
      };
      const notes = patterns[mood] || patterns.happy;
      let t = now;
      for (const [f0, f1, dur] of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
        t += dur + 0.025;
      }
      this._muteVadUntil = Math.max(this._muteVadUntil, Date.now() + Math.ceil((t - now) * 1000) + 250);
    } catch {
      // Ignore audio errors gracefully
    }
  }

  /** Play an upbeat 8-note original procedural robot melody. */
  playRobotSong() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this._chirpCtx || this._chirpCtx.state === 'closed') {
        this._chirpCtx = new AC();
      }
      const ctx = this._chirpCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const now = ctx.currentTime;
      const vol = Math.max(0.05, Math.min(0.22, (Number(this.settings.volume) || 0.9) * 0.15));
      const notes = [
        [523.25, 0.16],
        [659.25, 0.16],
        [783.99, 0.18],
        [659.25, 0.14],
        [880.0, 0.22],
        [783.99, 0.16],
        [659.25, 0.16],
        [1046.5, 0.34],
      ];
      let t = now;
      for (const [freq, dur] of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.02, t + dur * 0.6);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.03);
        t += dur + 0.05;
      }
      this._muteVadUntil = Math.max(this._muteVadUntil, Date.now() + Math.ceil((t - now) * 1000) + 300);
    } catch {
      // Ignore audio errors gracefully
    }
  }

  stopSpeaking() {
    if (this._ttsSource) {
      try { this._ttsSource.stop(); } catch { /* ignore */ }
      this._ttsSource = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isPlayingAudio = false;
    this.onTalkingChange?.(false, this._activeSpeaker || 'mooz');
    this._activeSpeaker = null;
  }

  async _playRobotFilteredAudio(base64Audio, speaker = 'mooz') {
    const raw = atob(base64Audio);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

    if (!this._ttsAudioCtx || this._ttsAudioCtx.state === 'closed') {
      this._ttsAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const ctx = this._ttsAudioCtx;
    if (ctx.state === 'suspended') await ctx.resume();

    const isBlue = speaker === 'blue';
    const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = isBlue ? 1.38 : 1.14; // distinct kid-brother pitch for Blue!

    // Crisp little speaker EQ
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = isBlue ? 300 : 220;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = isBlue ? 3100 : 2400;
    presence.Q.value = 1.2;
    presence.gain.value = isBlue ? 5.5 : 4.5;

    // Subtle metallic ring-mod shimmer
    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.94;
    const modGain = ctx.createGain();
    modGain.gain.value = 0.06;
    const modOsc = ctx.createOscillator();
    modOsc.type = 'sine';
    modOsc.frequency.value = isBlue ? 245 : 180;
    const modDepth = ctx.createGain();
    modDepth.gain.value = 0.06;

    const outGain = ctx.createGain();
    outGain.gain.value = Math.max(0.1, Math.min(1.0, Number(this.settings.volume) || 0.9));

    source.connect(hp);
    hp.connect(presence);
    presence.connect(dryGain);
    dryGain.connect(outGain);

    presence.connect(modGain);
    modOsc.connect(modDepth);
    modDepth.connect(modGain.gain);
    modGain.connect(outGain);
    outGain.connect(ctx.destination);

    this._ttsSource = source;
    this._activeSpeaker = speaker;
    this.isPlayingAudio = true;
    this.onTalkingChange?.(true, speaker);

    return new Promise((resolve) => {
      source.onended = () => {
        try { modOsc.stop(); } catch { /* ignore */ }
        this._ttsSource = null;
        this._activeSpeaker = null;
        this.isPlayingAudio = false;
        this._muteVadUntil = Date.now() + 700;
        this.onTalkingChange?.(false, speaker);
        resolve(true);
      };
      modOsc.start();
      source.start();
    });
  }

  async speak(text, force = false, speaker = 'mooz') {
    if (!this.settings.ttsEnabled && !force) return false;
    const clean = String(text || '')
      .replace(/\(Offline\)/gi, '')
      .replace(/\[.*?\]/g, '')
      .trim();
    if (!clean) return false;

    this.stopSpeaking();
    const hasPersian = /[\u0600-\u06FF]/.test(clean);

    // 1. Try expressive Gemini TTS with distinct robotic audio filter per speaker (Mooz vs Blue)
    if (this.api?.synthesizeSpeech) {
      try {
        const res = await this.api.synthesizeSpeech(clean, speaker);
        if (res?.ok && res.base64) {
          await this._playRobotFilteredAudio(res.base64, speaker);
          return true;
        }
      } catch {
        // Fall through to local fallback
      }
    }

    // 2. Fallback: NEVER feed Persian text into English Windows SAPI (avoids gibberish!)
    if (hasPersian) {
      this.playRobotChirp('happy');
      return true;
    }

    if (!('speechSynthesis' in window)) return false;
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = Math.max(0.5, Math.min(2.0, Number(this.settings.rate) || (speaker === 'blue' ? 1.25 : 1.1)));
    utter.pitch = speaker === 'blue' ? 1.95 : 1.45;
    utter.volume = Math.max(0, Math.min(1, Number(this.settings.volume) || 0.9));

    if (this.settings.voiceName) {
      const voices = window.speechSynthesis.getVoices();
      const match = voices.find((v) => v.name === this.settings.voiceName);
      if (match) utter.voice = match;
    }

    this._activeSpeaker = speaker;
    this.isPlayingAudio = true;
    utter.onstart = () => this.onTalkingChange?.(true, speaker);
    utter.onend = () => {
      this._activeSpeaker = null;
      this.isPlayingAudio = false;
      this._muteVadUntil = Date.now() + 700;
      this.onTalkingChange?.(false, speaker);
    };
    utter.onerror = () => {
      this._activeSpeaker = null;
      this.isPlayingAudio = false;
      this._muteVadUntil = Date.now() + 400;
      this.onTalkingChange?.(false, speaker);
    };

    window.speechSynthesis.speak(utter);
    return true;
  }

  async startRecording() {
    if (this.isRecording) return { ok: false, error: 'Already recording' };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'Microphone API unavailable in this environment.' };
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      this.chunks = [];
      this.mediaRecorder = new MediaRecorder(stream, { mimeType });
      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      this.mediaRecorder.start();
      this.isRecording = true;
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Microphone access denied: ${err.message}` };
    }
  }

  stopAndTranscribe() {
    return new Promise((resolve) => {
      if (!this.isRecording || !this.mediaRecorder) {
        resolve({ ok: false, error: 'Not recording.' });
        return;
      }
      const recorder = this.mediaRecorder;
      const stream = recorder.stream;

      recorder.onstop = async () => {
        this.isRecording = false;
        this.mediaRecorder = null;
        stream?.getTracks().forEach((t) => t.stop());

        try {
          const blob = new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' });
          this.chunks = [];
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const base64Audio = btoa(binary);
          const result = await this.transcribeBlob(blob);
          resolve(result);
        } catch (err) {
          resolve({ ok: false, error: err.message });
        }
      };

      recorder.stop();
    });
  }
}
