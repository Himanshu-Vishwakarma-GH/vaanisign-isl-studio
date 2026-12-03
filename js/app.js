/**
 * ISL Studio — App Controller, Web Speech API (en-IN) & UI Drawers
 */
let avatarAssets = null;
let avatarCtrl = null;
let recognition = null;
let liveListening = false;
let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const row = document.getElementById("pwa-install-row");
  if (row) row.style.display = "flex";
});

async function installVaaniSignApp() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  const row = document.getElementById("pwa-install-row");
  if (row) row.style.display = "none";
}

async function bootstrap() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("SW registration skipped:", err));
  }
  try {
    const resp = await fetch("./js/isl-assets.json");
    avatarAssets = await resp.json();
    avatarCtrl = window.initAvatarEngine(avatarAssets);
    document.getElementById("transcript-box").textContent = "Waiting for speech or text...";
    setTimeout(() => runSample("Namaste, happy to meet you!"), 450);
  } catch (err) {
    document.getElementById("transcript-box").textContent = "Failed to load ISL assets: " + err.message;
  }
}

function translateAndSign(text) {
  const trimmed = (text || "").trim();
  if (!trimmed || !avatarAssets || !avatarCtrl) return;
  const translation = window.ISLGrammar.translateEnglishToISL(trimmed, avatarAssets);
  avatarCtrl.enqueueTranslation(translation);
}

function submitText() {
  translateAndSign(document.getElementById("text-input").value);
}

function runSample(txt) {
  document.getElementById("text-input").value = txt;
  translateAndSign(txt);
}

function setCameraPreset(name, btnEl) {
  if (avatarCtrl) avatarCtrl.setCameraPreset(name, btnEl);
}

function setPlaybackSpeed(val) {
  document.getElementById("speed-val").textContent = val + "x";
  if (avatarCtrl) avatarCtrl.setPlaybackSpeed(val);
}

function togglePause() {
  if (avatarCtrl) avatarCtrl.togglePause();
}

function replayLast() {
  if (avatarCtrl) avatarCtrl.replayLast();
}

function clearQueue() {
  if (avatarCtrl) avatarCtrl.clearQueue();
}

function togglePipLens() {
  if (avatarCtrl) avatarCtrl.togglePipLens();
}

function toggleMotionTrails() {
  if (avatarCtrl) avatarCtrl.toggleMotionTrails();
}

function toggleStudioDrawer() {
  const d = document.getElementById("studio-drawer");
  const open = d.classList.toggle("open");
  document.getElementById("btn-studio").classList.toggle("active", open);
  if (avatarCtrl && avatarCtrl.isPipVisible()) {
    document.getElementById("pip-frame").style.display = open ? "none" : "block";
  }
}

function toggle2WayDrawer() {
  const c = document.getElementById("two-way-card");
  const open = c.classList.toggle("open");
  document.getElementById("btn-2way").classList.toggle("active", open);
}

function toggleLiveSpeech() {
  const btn = document.getElementById("btn-live-mic");
  const status = document.getElementById("mic-status");
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SR) {
    status.innerHTML = '<span style="color:#fbbf24;">Web Speech API requires Chrome / Edge over HTTPS. Type text anytime!</span>';
    document.getElementById("transcript-box").textContent = "Speech recognition unavailable in this browser — use text input.";
    return;
  }

  if (liveListening && recognition) {
    liveListening = false;
    recognition.stop();
    btn.textContent = "Mic";
    btn.classList.remove("recording");
    document.getElementById("status-dot").className = "dot";
    document.getElementById("status-text").textContent = "Ready";
    return;
  }

  recognition = new SR();
  recognition.lang = "en-IN";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onstart = () => {
    liveListening = true;
    btn.textContent = "Stop";
    btn.classList.add("recording");
    document.getElementById("status-dot").className = "dot live";
    document.getElementById("status-text").textContent = "Listening...";
    status.textContent = "Listening continuously in English (en-IN)...";
  };

  recognition.onresult = (event) => {
    let interim = "";
    let finalChunk = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalChunk += t + " ";
      else interim += t;
    }
    if (interim) document.getElementById("transcript-box").textContent = interim + " ...";
    if (finalChunk.trim()) translateAndSign(finalChunk.trim());
  };

  recognition.onerror = (e) => {
    liveListening = false;
    btn.textContent = "Mic";
    btn.classList.remove("recording");
    document.getElementById("status-dot").className = "dot";
    document.getElementById("status-text").textContent = "Ready";
    status.innerHTML = `<span style="color:#fbbf24;">Mic error (${e.error}). Allow microphone permissions in browser.</span>`;
  };

  recognition.onend = () => {
    if (liveListening) {
      try { recognition.start(); } catch (_) {}
    }
  };

  try {
    recognition.start();
  } catch (err) {
    status.innerHTML = `<span style="color:#fbbf24;">Could not start mic: ${err.message}</span>`;
  }
}

window.addEventListener("DOMContentLoaded", bootstrap);
