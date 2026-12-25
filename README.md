# Mooz & Blue Desktop 🤖💙

**Mooz & Blue Desktop** is an interactive 3D Windows desktop companion app built with **Electron** and **Three.js**. Meet **Mooz** (a cheerful yellow robot with yellow headphones and glowing blue eyes) and his mischievous little blue brother **Blue** — they live right on your Windows desktop, follow your mouse, react to your apps, play mini-games on their face screen, experience all 4 real-world seasons, have snowball fights, and chat with you using voice or text!

---

## ✨ Features

### Two Distinct 3D Robot Companions
- **Mooz (Yellow Big Brother):** Expressive 3D head, over-ear yellow headphones with glowing cyan rings, hover charging board, **18 animated emotions**, **20 dance styles**, and articulated walking/jumping/sleeping animations.
- **Blue (Mischievous Little Brother):** Miniature blue robot with matching blue headphones, independent voice pitch & talking mouth animation, dedicated **blue chat panel**, full outfit & emotion parity with Mooz, and **5 playful kid-like pranks** (`bump`, `spotlight`, `hide`, `spin`, `snow-prank`).
- Click directly on Mooz or Blue to interact, **double-click** either one to open their own chat panel, or drag Mooz anywhere across multiple monitors.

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
- **Separate Voices & Speaker Routing:** Mooz (`Puck`) and Blue (`Aoede`, higher playful pitch) speak with distinct voices and independent mouth animation.
- **Hands-Free Listening:** Say **"Mooz ..."** or **"Blue ..."** with your microphone.
- **Webcam Vision & Presence:** Ask *"what do you see?"* or take a selfie; privacy-safe local presence checks keep Mooz cheerful (and Blue helps keep him company when you're away!).
- **Smart Daily Tools:** Open websites/apps (`open youtube`, `open edge`, `open calculator`), search Google/YouTube, control media volume, set timers, check weather, **Pomodoro 25/5 focus timer**, **music beat mode**, and reactions when you open **Minecraft**, **Roblox**, **Spotify/YouTube Music**, or **VS Code**.

---

## ⚡ Easy 3-Step Free API Key Setup

Mooz & Blue work **immediately offline** with all animations, games, seasons, snowball fights, and Windows commands — no API key needed!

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
| Toggle Blue Chat | Click `💬` or double-click Blue |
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
