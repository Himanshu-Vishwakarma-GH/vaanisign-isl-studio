// === 2-WAY SIGN MODE: MEDIAPIPE 3D WEBCAM HAND TRACKING -> ISL TEXT & SPEECH ===
let mpHands = null;
let webcamStream = null;
let webcamRunning = false;
let webcamLoopId = null;
let mirrorWebcamToAvatar = false;
let autoSpeakRecognized = false;
let lastCommittedSign = "";

let webcamPipeline = null;

// Teach Sign (1s / 10-prototype calibration capture) state
let teachSession = null;

// Record Clip (3s JSON landmark exporter) state
let clipSession = null;

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
];

function getWebcamPipeline() {
  if (!webcamPipeline && typeof WebcamISLClassifier !== "undefined") {
    webcamPipeline = WebcamISLClassifier.createClassifierPipeline();
  }
  return webcamPipeline;
}

function setWebcamStatus(htmlOrText, isHtml) {
  const el = document.getElementById("webcam-status");
  if (!el) return;
  if (isHtml) el.innerHTML = htmlOrText;
  else el.textContent = htmlOrText;
}

function syncCanvasResolution(canvas, video, results) {
  const img = results && results.image;
  const targetW = (img && img.width) || (video && video.videoWidth) || 640;
  const targetH = (img && img.height) || (video && video.videoHeight) || 480;
  if (targetW > 0 && targetH > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}

function drawHandOverlay(ctx, width, height, results, activeHandIndex) {
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-width, 0);
  if (results && results.image) {
    ctx.drawImage(results.image, 0, 0, width, height);
  }
  const scaleFactor = Math.max(1, width / 320);
  const landmarksList = (results && results.multiHandLandmarks) || [];
  landmarksList.forEach((lm, idx) => {
    const isActive = activeHandIndex === idx || activeHandIndex === -1;
    ctx.strokeStyle = idx === 0 ? (isActive ? "#38bdf8" : "rgba(56, 189, 248, 0.55)") : (isActive ? "#a78bfa" : "rgba(167, 139, 250, 0.55)");
    ctx.lineWidth = 2.0 * scaleFactor;
    HAND_CONNECTIONS.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(lm[a].x * width, lm[a].y * height);
      ctx.lineTo(lm[b].x * width, lm[b].y * height);
      ctx.stroke();
    });
    lm.forEach((pt, j) => {
      ctx.fillStyle = [4, 8, 12, 16, 20].includes(j) ? "#facc15" : "#ffffff";
      ctx.beginPath();
      ctx.arc(pt.x * width, pt.y * height, (j === 0 ? 4.0 : 2.6) * scaleFactor, 0, Math.PI * 2);
      ctx.fill();
    });
  });
  ctx.restore();
}

function updateTelemetryUI(classification, fsm) {
  const badge = document.getElementById("cam-detect-badge");
  const fsmPill = document.getElementById("cam-fsm-state");
  const dwellBar = document.getElementById("cam-dwell-bar");

  const state = (fsm && fsm.state) || "IDLE";
  const progressPct = Math.round(((fsm && fsm.progress) || 0) * 100);

  if (fsmPill) {
    fsmPill.className = "cam-fsm-pill " + state.toLowerCase();
    if (state === "HOLDING") fsmPill.textContent = "Hold...";
    else if (state === "COMMITTED") fsmPill.textContent = "Committed";
    else if (state === "RELEASE") fsmPill.textContent = "Release";
    else fsmPill.textContent = "Idle";
  }

  if (dwellBar) {
    dwellBar.style.width = `${Math.max(0, Math.min(100, progressPct))}%`;
  }

  const top1 = (classification && classification.top1) || null;
  const top2 = (classification && classification.top2) || null;

  const c1Name = document.getElementById("cam-cand1-name");
  const c1Fill = document.getElementById("cam-cand1-fill");
  const c1Pct = document.getElementById("cam-cand1-pct");
  if (c1Name && c1Fill && c1Pct) {
    const pct1 = top1 ? Math.round(top1.score * 100) : 0;
    c1Name.textContent = top1 ? top1.sign : "—";
    c1Fill.style.width = `${pct1}%`;
    c1Pct.textContent = `${pct1}%`;
  }

  const c2Name = document.getElementById("cam-cand2-name");
  const c2Fill = document.getElementById("cam-cand2-fill");
  const c2Pct = document.getElementById("cam-cand2-pct");
  if (c2Name && c2Fill && c2Pct) {
    const pct2 = top2 ? Math.round(top2.score * 100) : 0;
    c2Name.textContent = top2 ? top2.sign : "—";
    c2Fill.style.width = `${pct2}%`;
    c2Pct.textContent = `${pct2}%`;
  }

  if (badge) {
    if (teachSession) {
      badge.textContent = `Teaching ${teachSession.label} (${teachSession.samples.length}/${teachSession.targetCount})...`;
    } else if (state === "COMMITTED") {
      badge.textContent = `Committed: ${fsm.lastCommittedSign || (top1 && top1.sign) || ""}`;
    } else if (state === "HOLDING" && fsm.candidateSign) {
      badge.textContent = `Hold... ${fsm.candidateSign} (${progressPct}%)`;
    } else if (state === "RELEASE") {
      badge.textContent = `Release (${fsm.lastCommittedSign || "ready"})`;
    } else {
      badge.textContent = (classification && classification.detail) || "Show hands to webcam...";
    }
  }
}

function resetTelemetryUI() {
  updateTelemetryUI(
    { top1: null, top2: null, detail: "Show hands to webcam..." },
    { state: "IDLE", progress: 0 }
  );
}

function commitRecognizedSign(sign) {
  if (!sign) return;
  lastCommittedSign = sign;
  const box = document.getElementById("sign2text-output");
  if (!box) return;

  const cur = box.dataset.words ? box.dataset.words.split(" ") : [];
  cur.push(sign);
  if (cur.length > 18) cur.shift();
  box.dataset.words = cur.join(" ");
  box.textContent = box.dataset.words;

  if (autoSpeakRecognized && window.speechSynthesis) {
    try {
      const utter = new SpeechSynthesisUtterance(sign.toLowerCase());
      utter.lang = "en-IN";
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }
}

function updateCalibrationBadge() {
  const badge = document.getElementById("cal-count-badge");
  if (!badge) return;
  const pipeline = getWebcamPipeline();
  if (!pipeline || !pipeline.calibrator) {
    badge.textContent = "0 saved";
    return;
  }
  const summary = pipeline.calibrator.getSummary();
  const labels = Object.keys(summary);
  const total = pipeline.calibrator.getSampleCount();
  if (labels.length === 0) {
    badge.textContent = "0 saved";
  } else if (labels.length <= 2) {
    badge.textContent = labels.map((k) => `${k}(${summary[k]})`).join(" ");
  } else {
    badge.textContent = `${total} (${labels.length} signs)`;
  }
}

function populateTeachSignOptions() {
  const list = document.getElementById("teach-sign-list");
  if (!list || typeof WebcamISLClassifier === "undefined" || !Array.isArray(WebcamISLClassifier.SIGNS)) return;
  list.innerHTML = "";
  WebcamISLClassifier.SIGNS.forEach((sign) => {
    const opt = document.createElement("option");
    opt.value = sign;
    list.appendChild(opt);
  });
}

function finishTeachSession(saveCaptured) {
  if (!teachSession) return;
  const session = teachSession;
  teachSession = null;
  if (session.timerId) clearTimeout(session.timerId);

  const btn = document.getElementById("btn-teach-sign");
  if (btn) {
    btn.textContent = "Teach Sign";
    btn.classList.remove("recording");
  }

  const pipeline = getWebcamPipeline();
  if (saveCaptured && pipeline && pipeline.calibrator && session.samples.length > 0) {
    const added = pipeline.calibrator.addSamples(session.label, session.samples);
    const totalForSign = pipeline.calibrator.getSampleCount(session.label);
    updateCalibrationBadge();
    setWebcamStatus(`Calibrated '${session.label}': +${added} prototypes (${totalForSign} stored).`);
  } else if (saveCaptured) {
    setWebcamStatus(`No hand detected during '${session.label}' capture — hold hand in view and try again.`);
  }
}

function startTeachSignCapture() {
  if (teachSession) {
    finishTeachSession(true);
    return;
  }
  if (!webcamRunning) {
    setWebcamStatus("Start webcam first to capture sign prototypes.");
    return;
  }
  const input = document.getElementById("teach-sign-input");
  const label = ((input && input.value) || "").trim().toUpperCase();
  if (!label) {
    setWebcamStatus("Enter or choose a sign name before clicking Teach Sign.");
    return;
  }
  if (input) input.value = label;

  const btn = document.getElementById("btn-teach-sign");
  if (btn) {
    btn.textContent = "Teaching 0/10...";
    btn.classList.add("recording");
  }

  teachSession = {
    label,
    targetCount: 10,
    durationMs: 1000,
    minIntervalMs: 90,
    startMs: performance.now(),
    lastSampleMs: -Infinity,
    samples: [],
    timerId: setTimeout(() => finishTeachSession(true), 1100)
  };
  setWebcamStatus(`Hold '${label}' steadily for 1s to capture 10 prototypes...`);
}

function clearCalibration() {
  if (teachSession) finishTeachSession(false);
  const pipeline = getWebcamPipeline();
  if (pipeline && pipeline.calibrator) {
    pipeline.calibrator.clear();
  }
  updateCalibrationBadge();
  setWebcamStatus("Cleared saved sign calibration prototypes.");
}

function processTeachFrame(hands, classification, nowMs) {
  if (!teachSession || !Array.isArray(hands) || hands.length === 0) return;
  if (typeof WebcamISLFeatures === "undefined" || typeof WebcamISLFeatures.vectorizeHand !== "function") return;

  if (nowMs - teachSession.lastSampleMs < teachSession.minIntervalMs) return;

  const activeIdx = classification && classification.activeHandIndex >= 0 && hands[classification.activeHandIndex]
    ? classification.activeHandIndex
    : 0;
  const vec = WebcamISLFeatures.vectorizeHand(hands[activeIdx]);
  if (!vec) return;

  teachSession.samples.push(vec);
  teachSession.lastSampleMs = nowMs;

  const btn = document.getElementById("btn-teach-sign");
  if (btn) {
    btn.textContent = `Teaching ${teachSession.samples.length}/${teachSession.targetCount}...`;
  }

  if (teachSession.samples.length >= teachSession.targetCount || nowMs - teachSession.startMs >= teachSession.durationMs) {
    finishTeachSession(true);
  }
}

function downloadClipJson(payload) {
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const link = document.createElement("a");
  link.href = url;
  link.download = `vaanisign-clip-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function finishRecordClip(shouldExport) {
  if (!clipSession) return;
  const session = clipSession;
  clipSession = null;
  if (session.timerId) clearTimeout(session.timerId);

  const btn = document.getElementById("btn-record-clip");
  if (btn) {
    btn.textContent = "Record Clip (3s JSON)";
    btn.classList.remove("recording");
  }

  if (!shouldExport) return;

  const canvas = document.getElementById("webcam-canvas");
  const payload = {
    schema: "vaanisign-mediapipe-clip-v1",
    recordedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - session.startMs),
    frameCount: session.frames.length,
    resolution: {
      width: (canvas && canvas.width) || 640,
      height: (canvas && canvas.height) || 480
    },
    frames: session.frames
  };
  downloadClipJson(payload);
  setWebcamStatus(`Exported 3s MediaPipe clip (${payload.frameCount} frames) as JSON.`);
}

function startRecordClip() {
  if (clipSession) {
    finishRecordClip(true);
    return;
  }
  if (!webcamRunning) {
    setWebcamStatus("Start webcam first to record a 3s landmark clip.");
    return;
  }

  const startMs = performance.now();
  const btn = document.getElementById("btn-record-clip");
  if (btn) {
    btn.textContent = "Recording 3.0s...";
    btn.classList.add("recording");
  }

  clipSession = {
    startMs,
    durationMs: 3000,
    frames: [],
    timerId: setTimeout(() => finishRecordClip(true), 3050)
  };
  setWebcamStatus("Recording 3s of MediaPipe landmarks...");
}

function processClipFrame(results, out, nowMs) {
  if (!clipSession) return;
  const elapsed = nowMs - clipSession.startMs;

  const multiHandLandmarks = (results.multiHandLandmarks || []).map((lm) =>
    lm.map((pt) => ({
      x: Number(pt.x.toFixed(5)),
      y: Number(pt.y.toFixed(5)),
      z: Number((pt.z || 0).toFixed(5))
    }))
  );
  const multiHandedness = (results.multiHandedness || []).map((h) => ({
    label: (h && h.label) || "Right",
    score: typeof (h && h.score) === "number" ? Number(h.score.toFixed(4)) : 1
  }));

  clipSession.frames.push({
    tMs: Number(elapsed.toFixed(2)),
    multiHandLandmarks,
    multiHandedness,
    prediction: {
      sign: (out.classification && out.classification.sign) || "",
      confidence: Number(((out.classification && out.classification.confidence) || 0).toFixed(4)),
      margin: Number(((out.classification && out.classification.margin) || 0).toFixed(4)),
      fsmState: (out.fsm && out.fsm.state) || "IDLE",
      candidateSign: (out.fsm && out.fsm.candidateSign) || ""
    }
  });

  const btn = document.getElementById("btn-record-clip");
  if (btn) {
    const rem = Math.max(0, (clipSession.durationMs - elapsed) / 1000);
    btn.textContent = `Recording ${rem.toFixed(1)}s...`;
  }

  if (elapsed >= clipSession.durationMs) {
    finishRecordClip(true);
  }
}

function onMediaPipeResults(results) {
  const canvas = document.getElementById("webcam-canvas");
  if (!canvas) return;
  const video = document.getElementById("webcam-video");
  syncCanvasResolution(canvas, video, results);

  const nowMs = performance.now();
  const pipeline = getWebcamPipeline();
  const lms = (results && results.multiHandLandmarks) || [];
  const handed = (results && results.multiHandedness) || [];

  let out = null;
  if (pipeline) {
    out = pipeline.processFrame(lms, handed, nowMs);
  } else {
    out = {
      hands: [],
      classification: { sign: "", confidence: 0, margin: 0, activeHandIndex: -1, top1: null, top2: null, detail: "Classifier loading..." },
      fsm: { state: "IDLE", candidateSign: "", committedSign: "", lastCommittedSign: "", committed: false, progress: 0 }
    };
  }

  drawHandOverlay(canvas.getContext("2d"), canvas.width, canvas.height, results, out.classification.activeHandIndex);

  if (teachSession) {
    processTeachFrame(out.hands, out.classification, nowMs);
  }
  if (clipSession) {
    processClipFrame(results, out, nowMs);
  }

  updateTelemetryUI(out.classification, out.fsm);

  if (!teachSession && out.fsm && out.fsm.committed && out.fsm.committedSign) {
    commitRecognizedSign(out.fsm.committedSign);
  }

  if (mirrorWebcamToAvatar && out.hands.length > 0 && typeof window.applyWebcamMirrorPose === "function") {
    window.applyWebcamMirrorPose(out.hands);
  }
}

async function toggleWebcamSignMode() {
  const btn = document.getElementById("btn-webcam-toggle");
  const panel = document.getElementById("webcam-panel");

  if (webcamRunning) {
    webcamRunning = false;
    if (teachSession) finishTeachSession(false);
    if (clipSession) finishRecordClip(false);
    if (webcamLoopId) cancelAnimationFrame(webcamLoopId);
    webcamLoopId = null;
    if (webcamStream) webcamStream.getTracks().forEach((t) => t.stop());
    webcamStream = null;
    if (webcamPipeline) webcamPipeline.reset();
    resetTelemetryUI();
    btn.textContent = "Start Webcam Sign-to-Text";
    btn.classList.remove("recording");
    panel.style.display = "none";
    setWebcamStatus("Webcam Sign-to-Text stopped.");
    return;
  }

  if (typeof Hands === "undefined") {
    setWebcamStatus('<span style="color:#fbbf24;">MediaPipe Hands library still loading or blocked.</span>', true);
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setWebcamStatus('<span style="color:#fbbf24;">Camera API requires HTTPS or localhost.</span>', true);
    return;
  }

  try {
    setWebcamStatus("Starting 640x480 camera & 3D MediaPipe Hands...");
    webcamStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }
    });
    const video = document.getElementById("webcam-video");
    video.srcObject = webcamStream;
    await video.play();

    const canvas = document.getElementById("webcam-canvas");
    if (canvas) syncCanvasResolution(canvas, video, null);

    const pipeline = getWebcamPipeline();
    if (pipeline) pipeline.reset();
    resetTelemetryUI();

    if (!mpHands) {
      mpHands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
      });
      mpHands.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.62, minTrackingConfidence: 0.58 });
      mpHands.onResults(onMediaPipeResults);
    }

    webcamRunning = true;
    panel.style.display = "block";
    btn.textContent = "Stop Webcam";
    btn.classList.add("recording");
    setWebcamStatus("Webcam live! Hold ISL signs steadily (~0.3s) or Teach Sign.");

    const processFrame = async () => {
      if (!webcamRunning) return;
      if (video.readyState >= 2) {
        try { await mpHands.send({ image: video }); } catch (_) {}
      }
      webcamLoopId = requestAnimationFrame(processFrame);
    };
    processFrame();
  } catch (err) {
    setWebcamStatus(`<span style="color:#fbbf24;">Webcam error: ${err.message}</span>`, true);
  }
}

function clearSign2Text() {
  const box = document.getElementById("sign2text-output");
  if (box) {
    box.dataset.words = "";
    box.textContent = "Recognized ISL words will appear here...";
  }
  lastCommittedSign = "";
  if (webcamPipeline && webcamPipeline.fsm) {
    webcamPipeline.fsm.reset();
  }
}

function speakSign2Text() {
  const box = document.getElementById("sign2text-output");
  const text = (box && box.dataset.words) || "";
  if (!text || !window.speechSynthesis) return;
  const utter = new SpeechSynthesisUtterance(text.toLowerCase());
  utter.lang = "en-IN";
  window.speechSynthesis.speak(utter);
}

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => {
    populateTeachSignOptions();
    updateCalibrationBadge();
  });
}
