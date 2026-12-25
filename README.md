<p align="center">
  <img src="build/icon.png" alt="Mooz Desktop App Icon" width="160" />
</p>

# Mooz Desktop 🤖💛

<p align="center">
  <a href="https://ermia9246-spec.github.io/mooz-and-blue-desktop/"><b>🌐 Official Website</b></a> •
  <a href="https://github.com/ermia9246-spec/mooz-and-blue-desktop/releases/download/v1.0.0/Mooz-Desktop-Setup-1.0.0.exe"><b>⬇ Download for Windows (v1.0.0)</b></a> •
  <a href="https://github.com/ermia9246-spec/mooz-and-blue-desktop/releases"><b>All Releases</b></a>
</p>

**Mooz Desktop** is an interactive 3D Windows desktop companion app built with **Electron** and **Three.js**. Meet **Mooz** — a cheerful yellow 3D robot with yellow headphones and glowing blue eyes who lives right on your Windows desktop, follows your mouse, reacts to your apps, plays mini-games on his face screen, experiences all 4 real-world seasons, has snowball fights, and chats with you using voice or text!

---

## ✨ Features

### Interactive 3D Robot Companion
- **Mooz:** Expressive 3D head, over-ear yellow headphones with glowing cyan rings, hover charging board, **18 animated emotions**, **20 dance styles**, and articulated walking/jumping/sleeping animations.
- Click Mooz to interact, **double-click** to open his chat bubble, pet his head, or drag him anywhere across multiple monitors.

### 🌍 Full-Desktop Realistic Seasons (Auto-Synced to Real Calendar)
- **❄️ Winter:** 6-pointed crystal snowflakes, icy corner frost, a snowbank sitting cleanly above the taskbar with **5 grabbable snowballs** you can drag & throw at Mooz! When Mooz throws snow back at your monitor, your screen gets snowy and your mouse turns into a **yellow-and-black snow squeegee wiper** to wipe it clean (`Esc` clears anytime).
- **🌸 Spring:** Drifting cherry blossoms, green leaves, and a clickable **butterfly** that equips a **flower crown**.
- **☀️ Summer:** Volumetric sunbeams, golden bokeh, sunglasses, and a clickable **beach ball** you can kick toward Mooz.
- **🍂 Autumn:** Tumbling veined maple leaves and clickable ground leaf piles to toss at Mooz.
- Always synced to real-world seasons by default (`auto`), or switch manually anytime (`winter`, `spring`, `summer`, `autumn`, `off`).

### 🎮 Face-Screen Mini-Games & Wardrobe
- **Tic-Tac-Toe** (`tic tac toe`)
- **Snake** (`snake` — Arrow keys / WASD)
- **Pong** (`pong` — Up/Down or W/S)
- **Simon Says** (`simon` — memory lights with keys `1–4`)
- **Visual Rock-Paper-Scissors** (`rock`, `paper`, `scissors`)
- **Wardrobe (`👕`):** Sunglasses, flower crown, winter beanie, party hat, and 6 headphone colors (`yellow`, `purple`, `cyan`, `red`, `green`, `pink`).

### 🧠 AI Brain, Voice & Windows Assistant
- **Easy Free Gemini Setup** (or bring OpenAI, Groq, OpenRouter, Ollama local free AI, or use built-in **Offline Mode** with zero API key required!).
- **Hands-Free Listening:** Say **"Mooz ..."** with your microphone.
- **Webcam Vision & Presence:** Ask *"what do you see?"* or take a selfie; privacy-safe local presence checks notice when you're at your desk.
- **Smart Daily Tools:** Open websites/apps (`open youtube`, `open edge`, `open calculator`), search Google/YouTube, control media volume, set timers, check weather, **Pomodoro 25/5 focus timer**, **music beat mode**, and reactions when you open **Minecraft**, **Roblox**, **Spotify/YouTube Music**, or **VS Code**.

---

## ⚡ Easy 3-Step Free API Key Setup

Mooz works **immediately offline** with all animations, games, seasons, snowball fights, and Windows commands — no API key needed!

To unlock smart AI chat, voice conversations, and webcam vision for free:
1. Open **Mooz Control Panel → AI Brain**.
2. Click **🔑 Get Free API Key (Google AI Studio)** — it opens `https://aistudio.google.com/app/apikey`. Sign in, click **Create API key**, and copy it.
3. Click **⚡ Paste & Save Free Gemini Key** — Mooz automatically selects `gemini-3.1-flash-lite`, encrypts the key locally using Windows DPAPI (`safeStorage`), enables voice + chat, and tests the connection!

*(Prefer offline/local AI? Select **Ollama** and run it locally at `http://127.0.0.1:11434/v1`.)*

---

## ⌨️ Shortcuts & Commands

| Action | Shortcut / Command |
|---|---|
| Toggle Mooz Chat | `Ctrl+Alt+E` or double-click Mooz |
| Toggle Microphone | `Ctrl+Alt+M` |
| Walk / Dance / Jump / Sleep | Arrow keys / `D` / `J` / `S` |
| Throw Snowball (Winter) | `B`, `❄️` button, or drag from ground snowbank |
| Control Panel | `P` or Tray → Open Control Panel |
| Close Chat / Game / Clear Snow | `Esc` |

---

## 🛠️ Run & Build from Source

Requires **Windows 10/11** and **Node.js 18+**.

```bash
npm install
npm start          # Run in development mode
npm test           # Run unit tests
npm run dist       # Build Windows NSIS installer in dist/
```

---

## 🔒 Privacy & Security
- API keys are encrypted locally on your PC using **Windows DPAPI** via Electron `safeStorage` and are never exposed to the renderer process or committed to source control.
- Webcam presence checks run strictly locally and release the camera immediately after each check.
- Arbitrary shell execution is intentionally blocked; system commands only invoke safe whitelisted actions.

---

## 📄 License
Released under the [MIT License](LICENSE).
