<div align="center">

<img src="./assets/hero-banner.jpg" alt="VaaniSign — Real-Time English Speech to Indian Sign Language 3D Studio" width="100%" />

# VaaniSign — Real-Time Speech to Indian Sign Language (ISL) 3D Studio

**Bidirectional AI Accessibility Platform: Real-Time English Speech → 3D Articulated ISL Avatar &amp; Webcam Sign-to-Speech**

[![Three.js](https://img.shields.io/badge/3D_Engine-Three.js_r147-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/Hand_Tracking-MediaPipe_21pt-0097A7?style=for-the-badge&logo=google&logoColor=white)](https://developers.google.com/mediapipe)
[![ISL](https://img.shields.io/badge/ISL_Lexicon-245_Signs_(209_Words_%2B_36_A--Z%2F0--9)-38BDF8?style=for-the-badge)](#linguistic-engineering)
[![PWA](https://img.shields.io/badge/Installable-PWA_Offline_Ready-818CF8?style=for-the-badge)](#install-as-an-app-pwa)
[![Vercel](https://img.shields.io/badge/Live_Demo-Vercel_HTTPS-22C55E?style=for-the-badge&logo=vercel&logoColor=white)](https://vaanisign-isl-studio.vercel.app)

</div>

---

## Product Overview

**VaaniSign** is a zero-backend, browser-native **two-way Indian Sign Language (ISL) studio** built for real-time accessibility. Unlike generic sign translators that substitute one-handed ASL alphabets, VaaniSign models **authentic Indian Sign Language** — combining **Subject–Object–Verb (SOV) grammar reordering**, **two-handed ISL fingerspelling (`A–Z`)**, **Non-Manual Markers (NMMs)** on a 3D expressive face, and **real-time MediaPipe 21-point webcam recognition** running at **60 FPS** directly in the browser.

### Why VaaniSign?
- **Zero Server Latency & Privacy-First:** 3D inverse kinematics, NLP gloss reordering, Web Speech recognition (`en-IN`), and MediaPipe WASM hand tracking all execute on-device in the browser.
- **Built for Visual Clarity:** An auto-framing **Picture-in-Picture Hand Zoom Lens** lets users watch facial NMM cues and close-up finger articulation simultaneously.
- **Deployable Anywhere:** Ships as a pure static HTTPS web application (Vercel / GitHub Pages / Netlify) with `Permissions-Policy` preconfigured for microphone and camera access.

---

## System Architecture & 2-Way AI Pipeline

<div align="center">
  <img src="./assets/pipeline-showcase.jpg" alt="VaaniSign 2-Way Indian Sign Language Pipeline" width="100%" />
</div>

```mermaid
flowchart LR
    subgraph S2S["Speech / Text to ISL (60 FPS 3D)"]
        A["English Voice (Web Speech en-IN)<br/>or Text Input"] --> B["ISL SOV Grammar Engine<br/>(js/isl-grammar.js)"]
        B -->|"Time-First + SOV + WH/NEG<br/>+ 2-Handed Fingerspelling"| C["Timeline & NMM Sequencer"]
        C --> D["Three.js 3D Avatar<br/>2-Bone Arm IK + YXZ Slerp"]
        D --> E["Per-Joint Finger Rig<br/>PiP Zoom + Trails + Mouthing"]
    end

    subgraph W2T["2-Way Webcam Sign-to-Text"]
        F["Webcam Video Stream"] --> G["MediaPipe Hands (WASM)<br/>21 Landmarks x 2 Hands"]
        G --> H["Geometric ISL Classifier<br/>+ Temporal Debouncer"]
        H --> I["Live Gloss Buffer &<br/>Web Speech TTS (en-IN)"]
        G -.->|"Optional Live Mirror"| D
    end
```

---

## Key Engineering Highlights

### 1. 3D Kinematic Signer (`js/avatar-3d.js`)
- **Analytical 2-Bone Arm Inverse Kinematics:** Solves `shoulder -> elbow -> wrist` positions in real time with anatomical elbow pole vectors and dynamic shoulder elevation/forward follow-through.
- **Per-Joint Hand & 3-Axis Thumb Rig:** Independent `[MCP, PIP, DIP]` flexion across all fingers plus `[abduct, opposition, bend]` thumb kinematics across **20 sculpted handshapes** (`PINCH`, `O_SHAPE`, `RING_G`, `CLAW`, `BENT_V`, `L_SHAPE`, `Y_SHAPE`, `THUMB_UP`, `FIST`, `FLAT`, `OPEN`, `CUP`, etc.).
- **Quaternion `YXZ` Slerp & Bell-Enveloped Motions:** Eliminates wrist gimbal flips and pose snapping by blending wrist quaternions and modulating cyclic motions (`wave`, `circle`, `tap`, `nod`, `shake`) with a smooth sine envelope.

### 2. Linguistic & NMM Engine (`js/isl-grammar.js`, `js/isl-assets.json`)
- **English → ISL SOV Reordering:** Extracts time markers (`TODAY`, `TOMORROW`, `NOW`, weekdays) to topic-first position, strips English copulas/articles (`is`, `am`, `are`, `a`, `the`), reorders clauses into **Subject–Object–Verb**, and moves negation/WH-words to sentence-final position.
- **Smart Number, Currency & Time Parser:** Automatically converts times (`10:30` → `TIME 10 3 0`), currency (`₹500` → `MONEY 5 100`), and multi-digit quantities (`10`, `100`, `1000`, `2000`) into ISL numeric sequences.
- **Facial Non-Manual Markers (NMMs) & Lip-Sync:** Drives eyebrow raise/furrow, periodic blinking, smiles/frowns, head nods/shakes/tilts (`QUESTION_WH`, `QUESTION_YN`, `NEGATION`, `HAPPY`, `SAD`, `ANGRY`, `GREETING`, `THINKING`), and syllable-level lip mouthing.
- **Expanded Lexicon + Two-Handed ISL Fingerspelling:** **209 core ISL word/phrase signs** (greetings, medical/emergency, travel/daily objects, places/directions, weekdays, colors, family, verbs) + **36 two-handed ISL fingerspelling (`A–Z`) and digit (`0–9`)** poses (**245 total signs**).

### 3. Visual Clarity & 2-Way Recognition (`js/webcam-sign.js`)
- **PiP Hand Zoom Lens:** Dual-pass WebGL scissor/viewport rendering (`handPipCam`) that tracks the active hand midpoint in real time.
- **3D Motion Trails:** Vertex-colored `THREE.Line` fingertip ribbons highlighting directional and circular sign paths.
- **2-Way MediaPipe Sign-to-Text + Live Avatar Mirroring:** Detects single- and two-handed ISL signs (`NAMASTE`, `HELLO`, `GOOD`, `OK`, `LOVE`, `HELP`, `FRIEND`, `WATER`, `X`, `L`, and two-handed ISL vowels `A, E, I, O, U`), speaks recognized words aloud via Web Speech Synthesis, and can mirror user hand poses directly onto the 3D avatar.

---

## Project Structure

```text
vaanisign-isl-studio/
├── index.html             # Modern minimal glass UI shell & PWA meta
├── manifest.webmanifest   # Progressive Web App manifest (installable desktop/mobile)
├── sw.js                  # Offline service worker cache for app shell & ISL lexicon
├── vercel.json            # Static HTTPS config & Mic/Camera Permissions-Policy headers
├── .gitignore             # Git exclusions
├── README.md              # Product & engineering documentation
├── assets/
│   ├── hero-banner.jpg    # Product showcase banner
│   ├── pipeline-showcase.jpg # 2-Way AI pipeline illustration
│   ├── icon-192.png       # PWA icon (192x192)
│   └── icon-512.png       # PWA icon (512x512)
├── css/
│   └── styles.css         # Dark-glass UI styling & collapsible studio drawers
└── js/
    ├── isl-assets.json    # Handshapes, NMM expressions, 209 ISL signs, A-Z & 0-9 poses
    ├── isl-grammar.js     # Pure-JS English -> ISL SOV, numbers/time & fingerspelling engine
    ├── avatar-3d.js       # Three.js rig, 2-bone IK, PiP zoom, motion trails & lip-sync
    ├── webcam-sign.js     # MediaPipe 21-point 2-way sign recognition & avatar mirroring
    └── app.js             # Web Speech API (en-IN), PWA install & floating dock controller
```

---

## Install as an App (PWA)

VaaniSign includes `manifest.webmanifest` and an offline service worker (`sw.js`). On **Chrome / Edge (Windows, macOS, Android)**:
1. Open the deployed Vercel HTTPS URL.
2. Click the **Install** icon in the browser address bar (or open **Studio → Install VaaniSign App**) to run VaaniSign in its own standalone desktop/mobile window with offline text-to-sign support.

---

## Quick Start (Local)

Serve over HTTP (required for `fetch('./js/isl-assets.json')`; `localhost` also enables browser Microphone & Webcam permissions):

```bash
git clone https://github.com/Himanshu-Vishwakarma-GH/vaanisign-isl-studio.git
cd vaanisign-isl-studio
python3 -m http.server 8080
```

Open `http://localhost:8080` in **Google Chrome** or **Microsoft Edge**.

---

## Deploy on Vercel (1-Minute Setup)

1. Push this repository to GitHub.
2. Open [vercel.com/new](https://vercel.com/new) and import the repository.
3. Set **Framework Preset** to `Other` and **Output Directory** to `.`.
4. Click **Deploy** — Vercel provisions automatic HTTPS so live Microphone & Webcam features work immediately.
