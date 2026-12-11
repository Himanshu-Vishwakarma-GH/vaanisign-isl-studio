/**
 * VaaniSign ISL Studio — 3D Orientation- & Scale-Invariant Webcam Feature Extractor.
 *
 * UMD/global browser + Node module exporting:
 *   - createLandmarkSmoother({ minAlpha, maxAlpha, resetAfterMs, speedRef })
 *   - createMotionTracker({ windowMs, resetAfterMs, velTauMs, minReversalDist })
 *   - canonicalizeHand(lm, handednessLabel)
 *   - extractHandFeatures(lm, handednessLabel, motionState)
 *   - vectorizeHand(features)
 *   - extractFrameFeatures(multiHandLandmarks, multiHandedness, options)
 *   - cosineSimilarity(vecA, vecB)
 */
(function (global) {
  "use strict";

  const FINGER_NAMES = ["thumb", "index", "middle", "ring", "pinky"];
  const FINGER_CHAINS = {
    thumb: [0, 1, 2, 3, 4],
    index: [0, 5, 6, 7, 8],
    middle: [0, 9, 10, 11, 12],
    ring: [0, 13, 14, 15, 16],
    pinky: [0, 17, 18, 19, 20],
  };
  const KEY_LANDMARKS = [0, 4, 8, 9, 12, 16, 20];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function pt3(p) {
    return {
      x: Number(p && p.x) || 0,
      y: Number(p && p.y) || 0,
      z: Number(p && p.z) || 0,
    };
  }

  function sub3(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  }

  function add3(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
  }

  function scale3(a, s) {
    return { x: a.x * s, y: a.y * s, z: a.z * s };
  }

  function dot3(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
  }

  function cross3(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    };
  }

  function norm3(a) {
    return Math.hypot(a.x, a.y, a.z);
  }

  function dist3(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  }

  function normalize3(a, fallback) {
    const n = Math.hypot(a.x, a.y, a.z);
    if (n < 1e-8) return fallback ? { x: fallback.x, y: fallback.y, z: fallback.z } : { x: 0, y: 0, z: 0 };
    return { x: a.x / n, y: a.y / n, z: a.z / n };
  }

  function normalizeLabel(handednessLabel, fallbackIndex) {
    if (handednessLabel && typeof handednessLabel === "object" && handednessLabel.label) {
      handednessLabel = handednessLabel.label;
    }
    if (typeof handednessLabel === "string" && handednessLabel.trim()) {
      return handednessLabel.trim().toLowerCase().startsWith("l") ? "Left" : "Right";
    }
    return fallbackIndex === 1 ? "Left" : "Right";
  }

  function nowTimestamp(nowMs) {
    if (typeof nowMs === "number" && Number.isFinite(nowMs)) return nowMs;
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  function computePalmMetrics(pts) {
    const palmLength = dist3(pts[0], pts[9]);
    const palmWidth = dist3(pts[5], pts[17]);
    const d05 = dist3(pts[0], pts[5]);
    const d017 = dist3(pts[0], pts[17]);
    const palmSize = Math.max(1e-4, (palmLength + 0.5 * (d05 + d017)) * 0.5);
    return { palmSize, palmLength: Math.max(1e-4, palmLength), palmWidth: Math.max(1e-4, palmWidth) };
  }

  function cloneLandmarks(lm) {
    return lm.map(pt3);
  }

  /**
   * 3D velocity-adaptive EMA landmark smoother keyed by hand slot/label.
   * Automatically resets a slot when absent for > resetAfterMs (default 250ms).
   */
  function createLandmarkSmoother(options) {
    const opts = options || {};
    const minAlpha = clamp(typeof opts.minAlpha === "number" ? opts.minAlpha : 0.24, 0.01, 1.0);
    const maxAlpha = clamp(typeof opts.maxAlpha === "number" ? opts.maxAlpha : 0.86, minAlpha, 1.0);
    const resetAfterMs = typeof opts.resetAfterMs === "number" ? opts.resetAfterMs : 250;
    const speedRef = typeof opts.speedRef === "number" ? opts.speedRef : 3.2;

    const slots = new Map();

    function prune(nowMs) {
      for (const [k, state] of slots.entries()) {
        if (nowMs - state.lastSeenMs > resetAfterMs) {
          slots.delete(k);
        }
      }
    }

    function smooth(lm, slotKey, nowMs) {
      if (!Array.isArray(lm) || lm.length < 21) return null;
      const t = nowTimestamp(nowMs);
      const key = slotKey != null ? String(slotKey) : "Right";
      const curr = cloneLandmarks(lm);
      const prev = slots.get(key);

      if (!prev || prev.landmarks.length !== curr.length || (t - prev.lastSeenMs) > resetAfterMs) {
        slots.set(key, { landmarks: curr, lastSeenMs: t, lastAlpha: maxAlpha });
        return cloneLandmarks(curr);
      }

      const dtMs = Math.max(1, t - prev.lastSeenMs);
      const dtSec = dtMs / 1000;
      const { palmSize } = computePalmMetrics(curr);

      let maxNormDisp = 0;
      let sumNormDisp = 0;
      for (let i = 0; i < KEY_LANDMARKS.length; i++) {
        const idx = KEY_LANDMARKS[i];
        const d = dist3(curr[idx], prev.landmarks[idx]) / palmSize;
        if (d > maxNormDisp) maxNormDisp = d;
        sumNormDisp += d;
      }
      const meanNormDisp = sumNormDisp / KEY_LANDMARKS.length;
      const speed = (0.65 * maxNormDisp + 0.35 * meanNormDisp) / dtSec;
      const blendRatio = clamp((speed - 0.12) / Math.max(0.1, speedRef), 0, 1);
      const alpha = minAlpha + (maxAlpha - minAlpha) * blendRatio;

      const out = new Array(curr.length);
      for (let i = 0; i < curr.length; i++) {
        const p0 = prev.landmarks[i];
        const p1 = curr[i];
        out[i] = {
          x: p0.x + alpha * (p1.x - p0.x),
          y: p0.y + alpha * (p1.y - p0.y),
          z: p0.z + alpha * (p1.z - p0.z),
        };
      }

      slots.set(key, { landmarks: cloneLandmarks(out), lastSeenMs: t, lastAlpha: alpha });
      return out;
    }

    function smoothFrame(multiHandLandmarks, multiHandedness, nowMs) {
      const t = nowTimestamp(nowMs);
      prune(t);
      const lms = Array.isArray(multiHandLandmarks) ? multiHandLandmarks : [];
      const handed = Array.isArray(multiHandedness) ? multiHandedness : [];
      const usedKeys = new Set();
      return lms.map((lm, i) => {
        let key = normalizeLabel(handed[i], i);
        if (usedKeys.has(key)) key = `${key}#${i}`;
        usedKeys.add(key);
        return smooth(lm, key, t);
      });
    }

    function reset(slotKey) {
      if (slotKey == null) slots.clear();
      else slots.delete(String(slotKey));
    }

    function getState(slotKey) {
      const s = slots.get(String(slotKey));
      return s ? { lastSeenMs: s.lastSeenMs, lastAlpha: s.lastAlpha } : null;
    }

    return { smooth, smoothFrame, reset, prune, getState };
  }

  /**
   * Canonical 3D hand normalization + Left-to-Right mirroring.
   * Left hands are mirrored across X relative to wrist so Left and Right
   * mirror-symmetric poses yield identical canonical landmarks and basis-projected geometry.
   */
  function canonicalizeHand(lm, handednessLabel) {
    if (!Array.isArray(lm) || lm.length < 21) return null;
    const pts = cloneLandmarks(lm);
    const label = normalizeLabel(handednessLabel, 0);
    const isLeft = label === "Left";
    const xSign = isLeft ? -1 : 1;

    const wrist = pts[0];
    const centered = pts.map((p) => ({
      x: (p.x - wrist.x) * xSign,
      y: p.y - wrist.y,
      z: p.z - wrist.z,
    }));

    const metrics = computePalmMetrics(centered);
    const { palmSize } = metrics;

    const eY = normalize3(centered[9], { x: 0, y: -1, z: 0 });
    const vRadial = sub3(centered[5], centered[17]); // pinky MCP -> index MCP
    const vX = sub3(vRadial, scale3(eY, dot3(vRadial, eY)));
    const eX = normalize3(vX, { x: 1, y: 0, z: 0 });
    const eZ = normalize3(cross3(eX, eY), { x: 0, y: 0, z: -1 });

    const canonicalLandmarks = centered.map((p) => ({
      x: dot3(p, eX) / palmSize,
      y: dot3(p, eY) / palmSize,
      z: dot3(p, eZ) / palmSize,
    }));

    return {
      label,
      isLeft,
      palmSize,
      palmLength: metrics.palmLength,
      palmWidth: metrics.palmWidth,
      basis: { eX, eY, eZ },
      centered,
      canonicalLandmarks,
    };
  }

  /**
   * Flexion bend angle in radians at joint B along A -> B -> C (0 = straight, PI = folded back).
   */
  function flexionRad(a, b, c) {
    const u = sub3(b, a);
    const v = sub3(c, b);
    const nu = norm3(u);
    const nv = norm3(v);
    if (nu < 1e-8 || nv < 1e-8) return 0;
    const cosTheta = clamp(dot3(u, v) / (nu * nv), -1, 1);
    return Math.acos(cosTheta);
  }

  function angleBetween3(u, v) {
    const nu = norm3(u);
    const nv = norm3(v);
    if (nu < 1e-8 || nv < 1e-8) return 0;
    return Math.acos(clamp(dot3(u, v) / (nu * nv), -1, 1));
  }

  function emptyMotionState() {
    return {
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      lateralSpeed: 0,
      verticalSpeed: 0,
      lateralPath: 0,
      verticalPath: 0,
      depthPath: 0,
      waveEnergy: 0,
      waveZeroCrossings: 0,
      shakeEnergy: 0,
      nodEnergy: 0,
      verticalZeroCrossings: 0,
      isMoving: false,
      dtMs: 0,
      windowMs: 0,
    };
  }

  /**
   * dt-normalized 3D motion tracker over a 650ms rolling window.
   * Keyed by hand slot/label so multi-hand tracking stays independent.
   */
  function createMotionTracker(options) {
    const opts = options || {};
    const windowMs = typeof opts.windowMs === "number" ? opts.windowMs : 650;
    const resetAfterMs = typeof opts.resetAfterMs === "number" ? opts.resetAfterMs : 450;
    const velTauSec = (typeof opts.velTauMs === "number" ? opts.velTauMs : 55) / 1000;
    const minReversalDist = typeof opts.minReversalDist === "number" ? opts.minReversalDist : 0.08;

    const slots = new Map();

    function countReversals(samples, axis) {
      if (samples.length < 3) return 0;
      let dir = 0;
      let anchor = samples[0][axis];
      let extreme = anchor;
      let crossings = 0;

      for (let i = 1; i < samples.length; i++) {
        const val = samples[i][axis];
        const thresh = minReversalDist * samples[i].palmSize;
        if (dir === 0) {
          const diff = val - anchor;
          if (Math.abs(diff) >= thresh) {
            dir = diff > 0 ? 1 : -1;
            extreme = val;
          }
        } else if (dir > 0) {
          if (val > extreme) extreme = val;
          else if (extreme - val >= thresh) {
            crossings++;
            dir = -1;
            extreme = val;
          }
        } else {
          if (val < extreme) extreme = val;
          else if (val - extreme >= thresh) {
            crossings++;
            dir = 1;
            extreme = val;
          }
        }
      }
      return crossings;
    }

    function update(lm, slotKey, nowMs) {
      if (!Array.isArray(lm) || lm.length < 21) return emptyMotionState();
      const t = nowTimestamp(nowMs);
      const key = slotKey != null ? String(slotKey) : "Right";
      const pts = cloneLandmarks(lm);
      const { palmSize } = computePalmMetrics(pts);

      const wrist = pts[0];
      // Weighted wrist + palm anchor captures both arm sweeps and wrist-pivot waves
      const anchor = {
        x: 0.4 * pts[0].x + 0.6 * pts[9].x,
        y: 0.4 * pts[0].y + 0.6 * pts[9].y,
        z: 0.4 * pts[0].z + 0.6 * pts[9].z,
      };

      let slot = slots.get(key);
      if (!slot || (t - slot.lastTimeMs) > resetAfterMs) {
        slot = {
          lastTimeMs: t,
          lastWrist: wrist,
          vx: 0,
          vy: 0,
          vz: 0,
          history: [{ t, x: anchor.x, y: anchor.y, z: anchor.z, palmSize }],
        };
        slots.set(key, slot);
        return emptyMotionState();
      }

      const dtMs = Math.max(1, t - slot.lastTimeMs);
      const dtSec = dtMs / 1000;
      const scale = Math.max(1e-4, palmSize);

      const instVx = (wrist.x - slot.lastWrist.x) / (scale * dtSec);
      const instVy = (wrist.y - slot.lastWrist.y) / (scale * dtSec);
      const instVz = (wrist.z - slot.lastWrist.z) / (scale * dtSec);

      const alpha = 1 - Math.exp(-dtSec / Math.max(0.005, velTauSec));
      slot.vx += alpha * (instVx - slot.vx);
      slot.vy += alpha * (instVy - slot.vy);
      slot.vz += alpha * (instVz - slot.vz);
      slot.lastWrist = wrist;
      slot.lastTimeMs = t;

      slot.history.push({ t, x: anchor.x, y: anchor.y, z: anchor.z, palmSize: scale });
      while (slot.history.length > 2 && (t - slot.history[0].t) > windowMs) {
        slot.history.shift();
      }

      let lateralPath = 0;
      let verticalPath = 0;
      let depthPath = 0;
      for (let i = 1; i < slot.history.length; i++) {
        const a = slot.history[i - 1];
        const b = slot.history[i];
        const avgScale = 0.5 * (a.palmSize + b.palmSize);
        lateralPath += Math.abs(b.x - a.x) / avgScale;
        verticalPath += Math.abs(b.y - a.y) / avgScale;
        depthPath += Math.abs(b.z - a.z) / avgScale;
      }

      const spanMs = slot.history.length >= 2
        ? Math.max(1, slot.history[slot.history.length - 1].t - slot.history[0].t)
        : dtMs;
      const effWindowSec = Math.max(0.25, spanMs / 1000);

      const lateralSpeed = lateralPath / effWindowSec;
      const verticalSpeed = verticalPath / effWindowSec;

      const waveZeroCrossings = countReversals(slot.history, "x");
      const verticalZeroCrossings = countReversals(slot.history, "y");

      const latSpeedScore = clamp((lateralSpeed - 0.25) / 2.2, 0, 1);
      const latOscScore = latSpeedScore > 0.08 ? clamp(waveZeroCrossings / 2, 0, 1) : 0;
      const waveEnergy = clamp(0.65 * latSpeedScore + 0.35 * latOscScore, 0, 1);

      const shakeSpeedScore = clamp((lateralSpeed - 0.35) / 2.4, 0, 1);
      const shakeOscScore = shakeSpeedScore > 0.08 ? clamp(waveZeroCrossings / 3, 0, 1) : 0;
      const shakeEnergy = clamp(0.5 * shakeSpeedScore + 0.5 * shakeOscScore, 0, 1);

      const vertSpeedScore = clamp((verticalSpeed - 0.25) / 2.0, 0, 1);
      const vertOscScore = vertSpeedScore > 0.08 ? clamp(verticalZeroCrossings / 2, 0, 1) : 0;
      const nodEnergy = clamp(0.65 * vertSpeedScore + 0.35 * vertOscScore, 0, 1);

      const speed = Math.hypot(slot.vx, slot.vy, slot.vz);

      return {
        vx: slot.vx,
        vy: slot.vy,
        vz: slot.vz,
        speed,
        lateralSpeed,
        verticalSpeed,
        lateralPath,
        verticalPath,
        depthPath,
        waveEnergy,
        waveZeroCrossings,
        shakeEnergy,
        nodEnergy,
        verticalZeroCrossings,
        isMoving: speed > 0.6 || waveEnergy > 0.25 || nodEnergy > 0.25,
        dtMs,
        windowMs: spanMs,
      };
    }

    function reset(slotKey) {
      if (slotKey == null) slots.clear();
      else slots.delete(String(slotKey));
    }

    return { update, reset };
  }

  /**
   * Extracts orientation- & scale-invariant 3D features plus world-space palm normal
   * and avatar-3d-compatible { label, palmCenter, curls }.
   */
  function extractHandFeatures(lm, handednessLabel, motionState) {
    if (!Array.isArray(lm) || lm.length < 21) return null;
    const pts = cloneLandmarks(lm);
    const canon = canonicalizeHand(pts, handednessLabel);
    if (!canon) return null;

    const { label, isLeft, palmSize, palmLength, palmWidth, canonicalLandmarks } = canon;

    // World-space orientation vectors
    const handUp = normalize3(sub3(pts[9], pts[0]), { x: 0, y: -1, z: 0 });
    const wAcross = normalize3(sub3(pts[5], pts[17]), { x: isLeft ? -1 : 1, y: 0, z: 0 });
    const rawNormal = isLeft ? cross3(handUp, wAcross) : cross3(wAcross, handUp);
    const palmNormalVec = normalize3(rawNormal, { x: 0, y: 0, z: -1 });
    const thumbDir = normalize3(sub3(pts[4], pts[2]), { x: isLeft ? -1 : 1, y: -0.5, z: 0 });

    // 3D joint flexion angles (MCP, PIP, DIP) in canonical space
    const angles = {};
    const curls = new Array(5);

    for (let f = 0; f < FINGER_NAMES.length; f++) {
      const name = FINGER_NAMES[f];
      const [i0, i1, i2, i3, i4] = FINGER_CHAINS[name];
      const mcp = flexionRad(canonicalLandmarks[i0], canonicalLandmarks[i1], canonicalLandmarks[i2]);
      const pip = flexionRad(canonicalLandmarks[i1], canonicalLandmarks[i2], canonicalLandmarks[i3]);
      const dip = flexionRad(canonicalLandmarks[i2], canonicalLandmarks[i3], canonicalLandmarks[i4]);
      const totalRad = mcp + pip + dip;
      angles[name] = {
        mcp,
        pip,
        dip,
        totalRad,
        mcpDeg: (mcp * 180) / Math.PI,
        pipDeg: (pip * 180) / Math.PI,
        dipDeg: (dip * 180) / Math.PI,
      };

      if (f > 0) {
        // Finger curl [0..1]: 0 = straight, 1 = fully curled fist (matches avatar-3d ~4.2 rad max)
        const angleCurl = clamp((totalRad - 0.30) / 3.60, 0, 1);
        const wristToTip = dist3(canonicalLandmarks[i4], canonicalLandmarks[0]);
        const wristToMcp = Math.max(0.2, dist3(canonicalLandmarks[i1], canonicalLandmarks[0]));
        const distCurl = clamp(1.0 - (wristToTip / wristToMcp - 0.72) / 1.15, 0, 1);
        curls[f] = clamp(0.78 * angleCurl + 0.22 * distCurl, 0, 1);
      }
    }

    // 3D thumb abduction & opposition (computed in canonical space for L/R invariance)
    const thumbVec = sub3(canonicalLandmarks[4], canonicalLandmarks[2]);
    const indexMcpVec = sub3(canonicalLandmarks[5], canonicalLandmarks[0]);
    const thumbAbductionRad = angleBetween3(thumbVec, indexMcpVec);
    const thumbToIndexMcp = dist3(canonicalLandmarks[4], canonicalLandmarks[5]);
    const thumbToPinkyMcp = dist3(canonicalLandmarks[4], canonicalLandmarks[17]);
    const thumbToMidMcp = dist3(canonicalLandmarks[4], canonicalLandmarks[9]);

    const thumbAbduction = clamp(
      0.60 * clamp((thumbAbductionRad - 0.26) / 0.92, 0, 1) +
      0.40 * clamp((thumbToIndexMcp - 0.30) / 0.65, 0, 1),
      0,
      1
    );

    const minPalmCenterDist = Math.min(
      thumbToMidMcp,
      dist3(canonicalLandmarks[4], canonicalLandmarks[8]),
      dist3(canonicalLandmarks[4], canonicalLandmarks[12])
    );
    const zProj = clamp(Math.abs(canonicalLandmarks[4].z) / 0.65, 0, 1);
    const acrossPalm = clamp(1.0 - (thumbToPinkyMcp - 0.45) / 1.10, 0, 1);
    const tipApproach = clamp(1.0 - (minPalmCenterDist - 0.15) / 0.95, 0, 1);
    const thumbOpposition = clamp(0.45 * tipApproach + 0.30 * acrossPalm + 0.25 * zProj, 0, 1);

    // Thumb curl [0..1]: < 0.30 means open in avatar-3d, > 0.55 means tucked/curled
    const thumbBend = angles.thumb.pip + angles.thumb.dip;
    const thumbAngleCurl = clamp((thumbBend - 0.20) / 1.65, 0, 1);
    const thumbTuckCurl = clamp(1.0 - (thumbToPinkyMcp - 0.52) / 0.85, 0, 1);
    curls[0] = clamp(0.55 * thumbAngleCurl + 0.45 * thumbTuckCurl, 0, 1);

    const extensions = curls.map((c) => 1 - c);

    // Normalized 3D pairwise fingertip distances (scale-invariant via canonicalLandmarks)
    const pinches = {
      thumbIndex: dist3(canonicalLandmarks[4], canonicalLandmarks[8]),
      thumbMiddle: dist3(canonicalLandmarks[4], canonicalLandmarks[12]),
      thumbRing: dist3(canonicalLandmarks[4], canonicalLandmarks[16]),
      thumbPinky: dist3(canonicalLandmarks[4], canonicalLandmarks[20]),
    };

    const spreads = {
      indexMiddle: dist3(canonicalLandmarks[8], canonicalLandmarks[12]),
      middleRing: dist3(canonicalLandmarks[12], canonicalLandmarks[16]),
      ringPinky: dist3(canonicalLandmarks[16], canonicalLandmarks[20]),
      indexPinky: dist3(canonicalLandmarks[8], canonicalLandmarks[20]),
    };

    const tipToWrist = [4, 8, 12, 16, 20].map((i) => dist3(canonicalLandmarks[i], canonicalLandmarks[0]));
    const tipToMcp = [
      dist3(canonicalLandmarks[4], canonicalLandmarks[2]),
      dist3(canonicalLandmarks[8], canonicalLandmarks[5]),
      dist3(canonicalLandmarks[12], canonicalLandmarks[9]),
      dist3(canonicalLandmarks[16], canonicalLandmarks[13]),
      dist3(canonicalLandmarks[20], canonicalLandmarks[17]),
    ];

    const motion = motionState ? Object.assign(emptyMotionState(), motionState) : emptyMotionState();

    const palmCenter = { x: pts[9].x, y: pts[9].y, z: pts[9].z };
    const palmNormal = {
      x: palmNormalVec.x,
      y: palmNormalVec.y,
      z: palmNormalVec.z,
      nx: palmNormalVec.x,
      ny: palmNormalVec.y,
      nz: palmNormalVec.z,
    };

    return {
      // Avatar-3d mirror contract
      label,
      palmCenter,
      curls,
      // Canonical & world geometry
      lm: pts,
      canonicalLandmarks,
      palmSize,
      palmLength,
      palmWidth,
      palmNormal,
      handUp,
      thumbDir,
      // Finger articulation
      angles,
      extensions,
      thumbAbduction,
      thumbAbductionRad,
      thumbOpposition,
      pinches,
      spreads,
      tipToWrist,
      tipToMcp,
      tips: {
        thumb: pts[4],
        index: pts[8],
        middle: pts[12],
        ring: pts[16],
        pinky: pts[20],
      },
      motion,
    };
  }

  /**
   * Fixed-length (43-dim) L2-normalized feature vector for cosine k-NN calibration.
   * Left-to-Right invariant and scale/translation invariant.
   */
  function vectorizeHand(features) {
    if (!features || !features.curls || !features.angles) return null;
    const vec = [];

    // 5 curls
    for (let i = 0; i < 5; i++) vec.push(clamp(features.curls[i] || 0, 0, 1));

    // 15 joint flexion angles (normalized by PI)
    for (let i = 0; i < FINGER_NAMES.length; i++) {
      const a = features.angles[FINGER_NAMES[i]];
      vec.push(0.8 * clamp(a.mcp / Math.PI, 0, 1));
      vec.push(0.8 * clamp(a.pip / Math.PI, 0, 1));
      vec.push(0.8 * clamp(a.dip / Math.PI, 0, 1));
    }

    // 4 pinches
    vec.push(clamp((features.pinches.thumbIndex || 0) / 1.5, 0, 1));
    vec.push(clamp((features.pinches.thumbMiddle || 0) / 1.5, 0, 1));
    vec.push(clamp((features.pinches.thumbRing || 0) / 1.5, 0, 1));
    vec.push(clamp((features.pinches.thumbPinky || 0) / 1.5, 0, 1));

    // 4 spreads
    vec.push(0.8 * clamp((features.spreads.indexMiddle || 0) / 1.2, 0, 1));
    vec.push(0.8 * clamp((features.spreads.middleRing || 0) / 1.2, 0, 1));
    vec.push(0.8 * clamp((features.spreads.ringPinky || 0) / 1.2, 0, 1));
    vec.push(0.8 * clamp((features.spreads.indexPinky || 0) / 1.6, 0, 1));

    // 2 thumb metrics
    vec.push(clamp(features.thumbAbduction || 0, 0, 1));
    vec.push(clamp(features.thumbOpposition || 0, 0, 1));

    // 5 tip-to-wrist distances
    for (let i = 0; i < 5; i++) {
      vec.push(0.6 * clamp((features.tipToWrist[i] || 0) / 2.2, 0, 1));
    }

    // 3 canonical thumb tip coordinates
    const cThumb = features.canonicalLandmarks[4] || { x: 0, y: 0, z: 0 };
    vec.push(0.5 * clamp(cThumb.x, -2, 2));
    vec.push(0.5 * clamp(cThumb.y, -2, 2));
    vec.push(0.5 * clamp(cThumb.z, -2, 2));

    // 5 Left/Right-invariant orientation cues (separates GOOD vs BAD, facing camera vs sideways)
    const pn = features.palmNormal || { nx: 0, ny: 0, nz: -1 };
    const td = features.thumbDir || { x: 0, y: 0, z: 0 };
    const hu = features.handUp || { x: 0, y: -1, z: 0 };
    vec.push(0.35 * Math.abs(pn.nx));
    vec.push(0.35 * clamp(pn.ny, -1, 1));
    vec.push(0.45 * clamp(pn.nz, -1, 1));
    vec.push(0.45 * clamp(td.y, -1, 1));
    vec.push(0.35 * clamp(hu.y, -1, 1));

    let normSq = 0;
    for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
    const norm = Math.sqrt(normSq);
    if (norm < 1e-9) {
      vec[0] = 1;
      return vec;
    }
    for (let i = 0; i < vec.length; i++) vec[i] /= norm;
    return vec;
  }

  function cosineSimilarity(a, b) {
    if (!a || !b || a.length !== b.length || a.length === 0) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom > 1e-9 ? clamp(dot / denom, -1, 1) : 0;
  }

  /**
   * Convenience pipeline helper for full MediaPipe frame results.
   */
  function extractFrameFeatures(multiHandLandmarks, multiHandedness, options) {
    const opts = options || {};
    const t = nowTimestamp(opts.nowMs);
    const lms = Array.isArray(multiHandLandmarks) ? multiHandLandmarks : [];
    const handed = Array.isArray(multiHandedness) ? multiHandedness : [];
    const usedKeys = new Set();
    const results = [];

    for (let i = 0; i < lms.length; i++) {
      const label = normalizeLabel(handed[i], i);
      let slotKey = label;
      if (usedKeys.has(slotKey)) slotKey = `${label}#${i}`;
      usedKeys.add(slotKey);

      const smoothedLm = opts.smoother ? opts.smoother.smooth(lms[i], slotKey, t) : cloneLandmarks(lms[i]);
      if (!smoothedLm) continue;
      const motion = opts.motionTracker ? opts.motionTracker.update(smoothedLm, slotKey, t) : null;
      const feat = extractHandFeatures(smoothedLm, label, motion);
      if (feat) results.push(feat);
    }
    return results;
  }

  const api = {
    FINGER_NAMES,
    createLandmarkSmoother,
    createMotionTracker,
    canonicalizeHand,
    extractHandFeatures,
    extractFrameFeatures,
    vectorizeHand,
    cosineSimilarity,
  };

  global.WebcamISLFeatures = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
