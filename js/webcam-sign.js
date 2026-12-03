// === 2-WAY SIGN MODE: MEDIAPIPE WEBCAM HAND TRACKING -> ISL TEXT & SPEECH ===
let mpHands = null;
let webcamStream = null;
let webcamRunning = false;
let webcamLoopId = null;
let mirrorWebcamToAvatar = false;
let autoSpeakRecognized = false;
let lastCandidateSign = "";
let candidateStreak = 0;
let lastCommittedSign = "";
let lastCommitTime = 0;
let prevPalmX = null;
let waveEnergy = 0;

const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17]
];

function dist2(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function analyzeSingleHand(lm, handednessLabel) {
  const wrist = lm[0];
  const palmSize = Math.max(0.03, dist2(wrist, lm[9]));

  const indexUp  = dist2(wrist, lm[8])  > dist2(wrist, lm[6])  * 1.12;
  const middleUp = dist2(wrist, lm[12]) > dist2(wrist, lm[10]) * 1.12;
  const ringUp   = dist2(wrist, lm[16]) > dist2(wrist, lm[14]) * 1.12;
  const pinkyUp  = dist2(wrist, lm[20]) > dist2(wrist, lm[18]) * 1.12;

  const thumbOut = dist2(lm[4], lm[17]) > dist2(lm[3], lm[17]) * 1.08 && dist2(lm[4], lm[5]) > palmSize * 0.42;
  const thumbUpDir = lm[4].y < lm[3].y && lm[4].y < lm[5].y - palmSize * 0.15;

  const pinchDist = dist2(lm[4], lm[8]) / palmSize;
  const isPinch = pinchDist < 0.34;
  const idxMidSpread = dist2(lm[8], lm[12]) / palmSize;

  function curlRatio(tipIdx, mcpIdx) {
    const ratio = dist2(wrist, lm[tipIdx]) / Math.max(0.02, dist2(wrist, lm[mcpIdx]));
    return Math.max(0, Math.min(1, 1.0 - (ratio - 0.85) / 1.05));
  }
  const curls = [
    thumbOut ? 0.05 : 0.85,
    curlRatio(8, 5),
    curlRatio(12, 9),
    curlRatio(16, 13),
    curlRatio(20, 17),
  ];

  let sign = "";
  const count4 = (indexUp ? 1 : 0) + (middleUp ? 1 : 0) + (ringUp ? 1 : 0) + (pinkyUp ? 1 : 0);

  if (isPinch && middleUp && ringUp && pinkyUp) sign = "OK";
  else if (thumbOut && indexUp && !middleUp && !ringUp && pinkyUp) sign = "LOVE";
  else if (thumbOut && !indexUp && !middleUp && !ringUp && pinkyUp) sign = "WHY";
  else if (thumbOut && thumbUpDir && count4 === 0) sign = "GOOD";
  else if (thumbOut && indexUp && count4 === 1) sign = "L";
  else if (!thumbOut && count4 === 0) sign = "NO";
  else if (indexUp && !middleUp && !ringUp && !pinkyUp) sign = "I";
  else if (indexUp && middleUp && !ringUp && !pinkyUp) sign = idxMidSpread > 0.32 ? "V" : "NAME";
  else if (indexUp && middleUp && ringUp && !pinkyUp) sign = "WATER";
  else if (!thumbOut && count4 === 4) sign = "FOUR";
  else if (thumbOut && count4 === 4) sign = waveEnergy > 0.08 ? "HELLO" : "STOP";

  return {
    lm, label: handednessLabel, palmCenter: lm[9], palmSize,
    indexTip: lm[8], thumbTip: lm[4], middleTip: lm[12], ringTip: lm[16], pinkyTip: lm[20],
    indexUp, middleUp, ringUp, pinkyUp, thumbOut, isPinch, count4, curls, sign
  };
}

function classifyHandsToISL(handResults) {
  const lms = handResults.multiHandLandmarks || [];
  const handed = handResults.multiHandedness || [];
  if (lms.length === 0) {
    waveEnergy *= 0.85;
    prevPalmX = null;
    return { sign: "", detail: "Show hands to webcam...", hands: [] };
  }

  const parsed = lms.map((lm, i) => analyzeSingleHand(lm, (handed[i] && handed[i].label) || (i === 0 ? "Right" : "Left")));
  const p0 = parsed[0].palmCenter;
  if (prevPalmX !== null) waveEnergy = waveEnergy * 0.78 + Math.abs(p0.x - prevPalmX) * 2.4;
  prevPalmX = p0.x;

  if (parsed.length >= 2) {
    const h1 = parsed[0], h2 = parsed[1];
    const avgPalm = (h1.palmSize + h2.palmSize) * 0.5;
    const palmDist = dist2(h1.palmCenter, h2.palmCenter) / avgPalm;

    if (palmDist < 1.15 && h1.count4 >= 3 && h2.count4 >= 3 && Math.abs(h1.palmCenter.y - h2.palmCenter.y) < 0.14) {
      return { sign: "NAMASTE", detail: "Two hands joined (Namaste)", hands: parsed };
    }
    if (h1.indexUp && !h1.middleUp && h2.indexUp && !h2.middleUp && dist2(h1.lm[7], h2.lm[7]) / avgPalm < 0.75) {
      return { sign: "X", detail: "Two-handed ISL 'X'", hands: parsed };
    }
    if ((h1.sign === "GOOD" && h2.count4 >= 3 && palmDist < 1.5) || (h2.sign === "GOOD" && h1.count4 >= 3 && palmDist < 1.5)) {
      return { sign: "HELP", detail: "Two-handed ISL 'HELP'", hands: parsed };
    }

    const pointer = h1.indexUp && h1.count4 <= 2 ? h1 : (h2.indexUp && h2.count4 <= 2 ? h2 : null);
    const baseHand = pointer === h1 ? h2 : h1;
    if (pointer && baseHand.count4 >= 3) {
      const tip = pointer.indexTip;
      const vowelTargets = [
        ["A", baseHand.thumbTip],
        ["E", baseHand.indexTip],
        ["I", baseHand.middleTip],
        ["O", baseHand.ringTip],
        ["U", baseHand.pinkyTip],
      ];
      for (const [vowel, targetLm] of vowelTargets) {
        if (dist2(tip, targetLm) / baseHand.palmSize < 0.42) {
          return { sign: vowel, detail: `Two-handed ISL Vowel '${vowel}'`, hands: parsed };
        }
      }
    }
    if (palmDist < 1.1 && h1.count4 === 0 && h2.count4 === 0) {
      return { sign: "FRIEND", detail: "Two-handed ISL 'FRIEND'", hands: parsed };
    }
  }

  if (parsed[0].sign) {
    return { sign: parsed[0].sign, detail: `Single-hand ISL '${parsed[0].sign}'`, hands: parsed };
  }
  return { sign: "", detail: "Hand detected (hold clear ISL shape)", hands: parsed };
}

function drawHandOverlay(ctx, width, height, results) {
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-width, 0);
  if (results.image) ctx.drawImage(results.image, 0, 0, width, height);
  (results.multiHandLandmarks || []).forEach((lm, idx) => {
    ctx.strokeStyle = idx === 0 ? "#38bdf8" : "#a78bfa";
    ctx.lineWidth = 2.2;
    HAND_CONNECTIONS.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(lm[a].x * width, lm[a].y * height);
      ctx.lineTo(lm[b].x * width, lm[b].y * height);
      ctx.stroke();
    });
    lm.forEach((pt, j) => {
      ctx.fillStyle = [4, 8, 12, 16, 20].includes(j) ? "#facc15" : "#ffffff";
      ctx.beginPath();
      ctx.arc(pt.x * width, pt.y * height, j === 0 ? 4.5 : 3.0, 0, Math.PI * 2);
      ctx.fill();
    });
  });
  ctx.restore();
}

function commitRecognizedSign(sign) {
  const now = performance.now();
  if (!sign) return;
  if (sign === lastCommittedSign && now - lastCommitTime < 1400) return;

  lastCommittedSign = sign;
  lastCommitTime = now;
  const box = document.getElementById("sign2text-output");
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

function onMediaPipeResults(results) {
  const canvas = document.getElementById("webcam-canvas");
  if (!canvas) return;
  drawHandOverlay(canvas.getContext("2d"), canvas.width, canvas.height, results);

  const res = classifyHandsToISL(results);
  const badge = document.getElementById("cam-detect-badge");
  if (res.sign) {
    if (res.sign === lastCandidateSign) candidateStreak++;
    else { lastCandidateSign = res.sign; candidateStreak = 1; }
    const pct = Math.min(100, Math.round((candidateStreak / 8) * 100));
    badge.textContent = `${res.sign} (${pct}%)`;
    if (candidateStreak >= 8) commitRecognizedSign(res.sign);
  } else {
    lastCandidateSign = "";
    candidateStreak = 0;
    badge.textContent = res.detail;
  }

  if (mirrorWebcamToAvatar && res.hands.length > 0 && typeof window.applyWebcamMirrorPose === "function") {
    window.applyWebcamMirrorPose(res.hands);
  }
}

async function toggleWebcamSignMode() {
  const btn = document.getElementById("btn-webcam-toggle");
  const panel = document.getElementById("webcam-panel");
  const status = document.getElementById("webcam-status");

  if (webcamRunning) {
    webcamRunning = false;
    if (webcamLoopId) cancelAnimationFrame(webcamLoopId);
    if (webcamStream) webcamStream.getTracks().forEach(t => t.stop());
    webcamStream = null;
    btn.textContent = "Start Webcam Sign-to-Text";
    btn.classList.remove("recording");
    panel.style.display = "none";
    status.textContent = "Webcam Sign-to-Text stopped.";
    return;
  }

  if (typeof Hands === "undefined") {
    status.innerHTML = '<span style="color:#fbbf24;">MediaPipe Hands library still loading or blocked.</span>';
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status.innerHTML = '<span style="color:#fbbf24;">Camera API requires HTTPS or localhost.</span>';
    return;
  }

  try {
    status.textContent = "Starting camera & MediaPipe Hands (21 landmarks)...";
    webcamStream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" } });
    const video = document.getElementById("webcam-video");
    video.srcObject = webcamStream;
    await video.play();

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
    status.textContent = "Webcam live! Hold ISL signs (NAMASTE, HELLO, GOOD, OK, LOVE, A/E/I/O/U, X, HELP).";

    const processFrame = async () => {
      if (!webcamRunning) return;
      if (video.readyState >= 2) {
        try { await mpHands.send({ image: video }); } catch (_) {}
      }
      webcamLoopId = requestAnimationFrame(processFrame);
    };
    processFrame();
  } catch (err) {
    status.innerHTML = `<span style="color:#fbbf24;">Webcam error: ${err.message}</span>`;
  }
}

function clearSign2Text() {
  const box = document.getElementById("sign2text-output");
  box.dataset.words = "";
  box.textContent = "Recognized ISL words will appear here...";
  lastCommittedSign = "";
}

function speakSign2Text() {
  const text = document.getElementById("sign2text-output").dataset.words || "";
  if (!text || !window.speechSynthesis) return;
  const utter = new SpeechSynthesisUtterance(text.toLowerCase());
  utter.lang = "en-IN";
  window.speechSynthesis.speak(utter);
}
