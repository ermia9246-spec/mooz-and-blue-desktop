'use strict';

const os = require('os');

const VALID_EMOTIONS = new Set([
  'happy',
  'sad',
  'angry',
  'surprised',
  'sleepy',
  'love',
  'curious',
  'neutral',
]);

const VALID_ACTIONS = new Set(['dance', 'walk', 'jump', 'sleep', 'wave']);

const JOKES = [
  'Why did the robot go on vacation? To recharge its batteries!',
  'I tried to catch some fog earlier. I mist!',
  'Why do programmers prefer dark mode? Because light attracts bugs!',
  'My favorite music? Heavy metal, obviously. Beep boop!',
  'I told my computer I needed a break, and now it will not stop sending me Kit-Kats.',
];

/**
 * Parse [emotion] and [action:xyz] tags out of an AI reply.
 */
function parseReplyTags(rawText) {
  let text = String(rawText || '').trim();
  let emotion = 'neutral';
  let action = null;

  const emotionMatch = text.match(/\[(happy|sad|angry|surprised|sleepy|love|curious|neutral)\]/i);
  if (emotionMatch) {
    emotion = emotionMatch[1].toLowerCase();
    text = text.replace(emotionMatch[0], '').trim();
  }

  const actionMatch = text.match(/\[action:([a-z]+)\]/i);
  if (actionMatch) {
    const candidate = actionMatch[1].toLowerCase();
    if (VALID_ACTIONS.has(candidate)) {
      action = candidate;
    }
    text = text.replace(actionMatch[0], '').trim();
  }

  // Strip any leftover bracketed tags from start
  text = text.replace(/\s{2,}/g, ' ').trim();
  if (!VALID_EMOTIONS.has(emotion)) emotion = 'neutral';

  return { text: text || 'Beep boop!', emotion, action };
}

class AIBrain {
  /**
   * @param {object} options
   * @param {Function} [options.fetchFn=global.fetch]
   * @param {number} [options.timeoutMs=20000]
   * @param {number} [options.maxRetries=3]
   * @param {number} [options.baseDelayMs=400]
   * @param {object} [options.assistant]
   */
  constructor({
    fetchFn = null,
    timeoutMs = 20000,
    maxRetries = 3,
    baseDelayMs = 400,
    assistant = null,
  } = {}) {
    this.fetchFn = fetchFn || ((...args) => globalThis.fetch(...args));
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.baseDelayMs = baseDelayMs;
    this.assistant = assistant;
    this._jokeIndex = 0;
  }

  async _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async _fetchWithRetry(url, init) {
    let lastError = null;
    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await this.fetchFn(url, { ...init, signal: controller.signal });
        clearTimeout(timer);
        if (res.status >= 500 || res.status === 429) {
          throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
        }
        return res;
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        const isLast = attempt === this.maxRetries - 1;
        // Do not retry explicit 4xx client errors thrown separately
        if (isLast) break;
        const backoff = this.baseDelayMs * Math.pow(2, attempt);
        await this._sleep(backoff);
      }
    }
    throw lastError || new Error('Network request failed');
  }

  _buildSystemPrompt(basePrompt, facts = [], isOnline = true) {
    let prompt = basePrompt || 'You are Mooz, a friendly desktop robot companion.';
    if (isOnline) {
      prompt +=
        '\nRuntime status: You are ONLINE and connected with a working API key. Voice input, Persian voice output, webcam vision, and Microsoft Edge browser control are all active. Never say you are offline or missing an API key.';
    }
    if (Array.isArray(facts) && facts.length > 0) {
      prompt += `\nThings you remember about the user:\n- ${facts.slice(-10).join('\n- ')}`;
    }
    return prompt;
  }

  /**
   * Built-in offline rule-based chat & command responder.
   */
  replyOffline(userText, facts = []) {
    const raw = String(userText || '').trim();
    const low = raw.toLowerCase();

    const nameFact = facts.find((f) => /user's name is\s+/i.test(f));
    const userName = nameFact ? nameFact.replace(/user's name is\s+/i, '').trim() : '';
    const greetName = userName ? `, ${userName}` : '';

    // Windows app launch commands
    if (/\b(open|launch|start)\s+(notepad|calculator|calc|explorer|files|paint|mspaint|settings)\b/.test(low)) {
      const match = low.match(/\b(notepad|calculator|calc|explorer|files|paint|mspaint|settings)\b/);
      const appKey = match ? match[1] : '';
      const mapped =
        appKey === 'calculator' ? 'calc' : appKey === 'files' ? 'explorer' : appKey === 'paint' ? 'mspaint' : appKey;
      if (this.assistant) {
        const res = this.assistant.openApp(mapped);
        if (res.ok) {
          return {
            text: `Opening ${mapped} for you${greetName}! (Offline)`,
            emotion: 'happy',
            action: 'jump',
            source: 'offline',
            appLaunched: mapped,
          };
        }
        return {
          text: `Sorry, I couldn't open ${mapped}: ${res.error} (Offline)`,
          emotion: 'sad',
          action: null,
          source: 'offline',
        };
      }
      return {
        text: `Got it! Requesting to open ${mapped}. (Offline)`,
        emotion: 'happy',
        action: 'jump',
        source: 'offline',
        appLaunched: mapped,
      };
    }

    // Robot actions
    if (/\b(dance|party|boogie|groove)\b/.test(low)) {
      return {
        text: `Woohoo! Time to dance${greetName}! (Offline)`,
        emotion: 'happy',
        action: 'dance',
        source: 'offline',
      };
    }
    if (/\b(walk|stroll|patrol|move)\b/.test(low)) {
      return {
        text: `Going for a little stroll on your desktop! (Offline)`,
        emotion: 'curious',
        action: 'walk',
        source: 'offline',
      };
    }
    if (/\b(jump|hop|bounce)\b/.test(low)) {
      return {
        text: `Boing! Check out my hops! (Offline)`,
        emotion: 'surprised',
        action: 'jump',
        source: 'offline',
      };
    }
    if (/\b(sleep|nap|bedtime|good\s*night)\b/.test(low)) {
      return {
        text: `Good night${greetName}... Zzz... (Offline)`,
        emotion: 'sleepy',
        action: 'sleep',
        source: 'offline',
      };
    }

    // Greetings
    if (/^(hi|hello|hey|sup|yo|greetings)\b/.test(low)) {
      return {
        text: `Hey${greetName}! I'm Mooz, your desktop buddy. I'm currently in offline mode — configure an AI key in Settings for full AI chat! (Offline)`,
        emotion: 'happy',
        action: 'jump',
        source: 'offline',
      };
    }
    if (/\bhow are you\b/.test(low)) {
      return {
        text: `My circuits are feeling great${greetName}! How can I help? (Offline)`,
        emotion: 'happy',
        action: null,
        source: 'offline',
      };
    }
    if (/\b(love you|cute|good boy|good robot|sweet)\b/.test(low)) {
      return {
        text: `Aww, thank you${greetName}! You're the best human! (Offline)`,
        emotion: 'love',
        action: 'jump',
        source: 'offline',
      };
    }
    if (/\b(bye|goodbye|see you)\b/.test(low)) {
      return {
        text: `See you soon${greetName}! I'll be right here in the tray. (Offline)`,
        emotion: 'happy',
        action: null,
        source: 'offline',
      };
    }

    // Info commands
    if (/\b(time|what time)\b/.test(low)) {
      const now = new Date();
      return {
        text: `It's ${now.toLocaleTimeString()}. (Offline)`,
        emotion: 'curious',
        action: null,
        source: 'offline',
      };
    }
    if (/\b(date|today|day is it)\b/.test(low)) {
      const now = new Date();
      return {
        text: `Today is ${now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}. (Offline)`,
        emotion: 'curious',
        action: null,
        source: 'offline',
      };
    }
    if (/\b(joke|funny|laugh)\b/.test(low)) {
      const joke = JOKES[this._jokeIndex % JOKES.length];
      this._jokeIndex++;
      return {
        text: `${joke} (Offline)`,
        emotion: 'happy',
        action: 'jump',
        source: 'offline',
      };
    }
    if (/\b(battery|power|ram|memory|system)\b/.test(low)) {
      const freeGb = (os.freemem() / 1024 / 1024 / 1024).toFixed(1);
      const totalGb = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
      const batt = this.assistant ? this.assistant.getPowerStatus() : { onBattery: false };
      return {
        text: `Memory: ${freeGb}/${totalGb} GB free. Power: ${batt.onBattery ? 'Battery' : 'Plugged in'}. (Offline)`,
        emotion: 'curious',
        action: null,
        source: 'offline',
      };
    }
    if (/\b(help|commands|what can you do)\b/.test(low)) {
      return {
        text: `Try: "dance", "walk", "jump", "sleep", "time", "date", "joke", "system", "open notepad", "open calc", or "open explorer"! Add an API key in Settings (or Ollama locally) for AI chat. (Offline)`,
        emotion: 'curious',
        action: null,
        source: 'offline',
      };
    }
    if (/\bmy name is\b/i.test(raw)) {
      const m = raw.match(/\bmy name is\s+([A-Za-z][A-Za-z0-9_-]{1,24})\b/i);
      const name = m ? m[1] : 'friend';
      return {
        text: `Nice to meet you, ${name}! I'll remember that. (Offline)`,
        emotion: 'love',
        action: 'jump',
        source: 'offline',
      };
    }

    return {
      text: `I'm in offline mode right now, so I know commands like "dance", "walk", "joke", "time", "open notepad", or "help". Add an AI provider key in Settings to chat freely! (Offline)`,
      emotion: 'curious',
      action: null,
      source: 'offline',
    };
  }

  async _callOpenAICompatible({ baseUrl, model, apiKey, messages, systemPrompt }) {
    const cleanBase = String(baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const url = `${cleanBase}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.slice(-16).map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await this._fetchWithRetry(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages: apiMessages,
        max_tokens: 250,
        temperature: 0.7,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`API error (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from AI provider');
    }
    return content;
  }

  async _callGemini({ baseUrl, model, apiKey, messages, systemPrompt }) {
    if (!apiKey) {
      throw new Error('Gemini API key is required');
    }
    const cleanBase = String(baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const primary = model || 'gemini-3.1-flash-lite';
    const candidates = primary === 'gemini-3.5-flash-lite' ? [primary] : [primary, 'gemini-3.5-flash-lite'];

    const contents = messages.slice(-16).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    let lastErr = null;
    for (const targetModel of candidates) {
      const url = `${cleanBase}/models/${encodeURIComponent(targetModel)}:generateContent`;
      try {
        const res = await this._fetchWithRetry(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { maxOutputTokens: 250, temperature: 0.7 },
          }),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          throw new Error(`Gemini error (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
        }

        const data = await res.json();
        const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!content) {
          throw new Error('Empty response from Gemini');
        }
        return content;
      } catch (err) {
        lastErr = err;
        if (!/503|429/.test(String(err.message || ''))) break;
      }
    }
    throw lastErr || new Error('Gemini request failed');
  }

  /**
   * Generate a reply using configured AI provider, falling back gracefully to offline mode.
   */
  async chat({ userText, history = [], facts = [], aiConfig = {}, apiKey = '' }) {
    const provider = aiConfig.provider || 'offline';
    const requiresKey = provider !== 'offline' && provider !== 'ollama' && provider !== 'custom';

    if (provider === 'offline' || (requiresKey && !apiKey)) {
      return this.replyOffline(userText, facts);
    }

    const systemPrompt = this._buildSystemPrompt(aiConfig.systemPrompt, facts, true);
    const messages = [...history, { role: 'user', content: userText }];

    try {
      const rawReply =
        provider === 'gemini'
          ? await this._callGemini({
              baseUrl: aiConfig.baseUrl,
              model: aiConfig.model,
              apiKey,
              messages,
              systemPrompt,
            })
          : await this._callOpenAICompatible({
              baseUrl: aiConfig.baseUrl,
              model: aiConfig.model,
              apiKey,
              messages,
              systemPrompt,
            });

      const parsed = parseReplyTags(rawReply);
      return {
        text: parsed.text,
        emotion: parsed.emotion,
        action: parsed.action,
        source: provider,
      };
    } catch (err) {
      const fallback = this.replyOffline(userText, facts);
      return {
        ...fallback,
        text: `${fallback.text}\n[AI connection failed: ${err.message}]`,
        error: err.message,
        source: 'offline-fallback',
      };
    }
  }

  /**
   * Vision: send one webcam frame (JPEG base64) plus a question to a vision-capable model.
   */
  async describeImage({ question, imageBase64, aiConfig = {}, apiKey = '' }) {
    const provider = aiConfig.provider || 'offline';
    if (provider === 'offline' || (provider !== 'ollama' && provider !== 'custom' && !apiKey)) {
      return {
        text: 'To see with the webcam, open Settings → AI Brain and configure a vision-capable provider (Google Gemini or OpenAI) with an API key.',
        emotion: 'sad',
        action: null,
        source: 'offline',
        error: 'vision-not-configured',
      };
    }
    const q = String(question || '').trim() || 'Can you see me? Briefly describe what you see.';
    const systemPrompt = this._buildSystemPrompt(aiConfig.systemPrompt);
    try {
      let raw;
      if (provider === 'gemini') {
        const base = String(aiConfig.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
        const url = `${base}/models/${encodeURIComponent(aiConfig.model || 'gemini-3.1-flash-lite')}:generateContent`;
        const res = await this._fetchWithRetry(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: q }, { inlineData: { mimeType: 'image/jpeg', data: imageBase64 } }] }],
            generationConfig: { maxOutputTokens: 300 },
          }),
        });
        if (!res.ok) throw new Error(`Gemini error (${res.status})`);
        raw = (await res.json())?.candidates?.[0]?.content?.parts?.[0]?.text;
      } else {
        const base = String(aiConfig.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
        const headers = { 'Content-Type': 'application/json' };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const res = await this._fetchWithRetry(`${base}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: aiConfig.model || 'gpt-4o-mini',
            max_tokens: 300,
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: [
                  { type: 'text', text: q },
                  { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imageBase64}` } },
                ],
              },
            ],
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => '');
          throw new Error(`API error (${res.status}): ${t.slice(0, 140)}`);
        }
        raw = (await res.json())?.choices?.[0]?.message?.content;
      }
      if (!raw) throw new Error('Empty vision response');
      const parsed = parseReplyTags(raw);
      return { text: parsed.text, emotion: parsed.emotion, action: parsed.action, source: provider };
    } catch (err) {
      return { text: `Could not analyze image: ${err.message}`, emotion: 'sad', action: null, source: 'error', error: err.message };
    }
  }

  /**
   * Real connection test against the configured provider.
   */
  async testConnection({ aiConfig = {}, apiKey = '' }) {
    const provider = aiConfig.provider || 'offline';
    if (provider === 'offline') {
      return { ok: true, provider, message: 'Offline mode active (built-in commands ready).' };
    }
    const requiresKey = provider !== 'ollama' && provider !== 'custom';
    if (requiresKey && !apiKey) {
      return { ok: false, provider, message: 'API key is missing.' };
    }

    const started = Date.now();
    try {
      const reply =
        provider === 'gemini'
          ? await this._callGemini({
              baseUrl: aiConfig.baseUrl,
              model: aiConfig.model,
              apiKey,
              messages: [{ role: 'user', content: 'Reply with: [happy] Connected!' }],
              systemPrompt: 'Respond briefly.',
            })
          : await this._callOpenAICompatible({
              baseUrl: aiConfig.baseUrl,
              model: aiConfig.model,
              apiKey,
              messages: [{ role: 'user', content: 'Reply with: [happy] Connected!' }],
              systemPrompt: 'Respond briefly.',
            });
      const ms = Date.now() - started;
      const parsed = parseReplyTags(reply);
      return { ok: true, provider, latencyMs: ms, message: `Connected (${ms}ms): ${parsed.text}` };
    } catch (err) {
      return { ok: false, provider, message: err.message || 'Connection failed' };
    }
  }
}

module.exports = { AIBrain, parseReplyTags, VALID_EMOTIONS, VALID_ACTIONS };
