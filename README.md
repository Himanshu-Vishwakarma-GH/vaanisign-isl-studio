# ISL Studio — Real-Time English Speech to Indian Sign Language (ISL) 3D Avatar

A real-time, browser-native **3D Indian Sign Language (ISL) Avatar** with articulated 5-finger hands, facial Non-Manual Markers (NMMs), English-to-ISL SOV grammar translation, and **2-Way Webcam Sign-to-Text**.

Designed for **zero-backend static deployment on Vercel** (with automatic HTTPS so browser Microphone & Webcam APIs work out of the box).

---

## Features
- **3D Articulated Signer (Three.js):**
  - 2-Bone Analytical Arm IK with shoulder elevation & forward follow-through
  - Per-joint `[MCP, PIP, DIP]` 5-finger + 3-axis thumb kinematics (`PINCH`, `O_SHAPE`, `RING_G`, `CLAW`, `BENT_V`, `L_SHAPE`, `Y_SHAPE`, `THUMB_UP`, `FIST`, `FLAT`, `OPEN`, `CUP`)
  - Quaternion (`YXZ`) slerp wrist blending and bell-enveloped dynamic motions
- **Visual Clarity Pack:**
  - **Picture-in-Picture Hand Zoom Lens** that auto-tracks the active signing hands
  - **3D Fingertip Motion Trails** (right & left hand ribbon paths)
  - **Lip-Sync / ISL Mouthing** blended with emotional NMM facial expressions (`QUESTION_WH`, `QUESTION_YN`, `NEGATION`, `HAPPY`, `SAD`, `ANGRY`, `GREETING`, `THINKING`)
- **English → ISL Grammar Engine (`js/isl-grammar.js`):**
  - Time-first topic placement, Subject–Object–Verb (SOV) reordering, sentence-final negation & WH-questions
  - **85 core ISL signs** + **36 two-handed ISL fingerspelling (A–Z) & number (0–9)** configurations
- **2-Way Webcam Sign-to-Text (`js/webcam-sign.js`):**
  - MediaPipe 21-point hand landmark tracking in WebAssembly
  - Recognizes `NAMASTE`, `HELLO`, `GOOD`, `OK`, `LOVE`, `WHY`, `NO`, `HELP`, `FRIEND`, `WATER`, `X`, `L`, and two-handed ISL vowels (`A`, `E`, `I`, `O`, `U`)
  - Optional **Mirror Hands to Avatar** & **Auto-Speak (TTS)**

---

## Project Structure

```text
isl-studio-web/
├── index.html          # Main application shell & floating glass UI
├── vercel.json         # Static Vercel config + Mic/Camera Permissions-Policy headers
├── .gitignore          # Standard exclusions
├── README.md           # Documentation & deployment guide
├── css/
│   └── styles.css      # Modern minimal dark-glass styling
└── js/
    ├── isl-assets.json # Handshapes, expressions, 85 ISL signs, A-Z two-handed fingerspelling
    ├── isl-grammar.js  # English -> ISL SOV grammar & fingerspelling expander
    ├── avatar-3d.js    # Three.js rig, 2-bone IK, PiP zoom, motion trails & lip-sync
    ├── webcam-sign.js  # MediaPipe 21-point 2-way sign recognition & mirroring
    └── app.js          # Web Speech API (en-IN) & UI drawer controller
```

---

## Run Locally

Because `app.js` fetches `./js/isl-assets.json`, serve the folder with any static HTTP server:

```bash
cd isl-studio-web
python3 -m http.server 8080
```

Then open `http://localhost:8080` in Chrome or Edge (localhost supports Mic & Webcam permissions).

---

## Deploy to GitHub & Vercel

### 1. Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit: ISL Studio 3D Avatar"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

### 2. Deploy on Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Leave **Framework Preset** as **Other** (pure static site) and **Output Directory** as `.` (root).
3. Click **Deploy** — Vercel serves your app over HTTPS automatically, enabling live English speech recognition and MediaPipe webcam tracking.
