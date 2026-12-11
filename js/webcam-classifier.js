/**
 * VaaniSign ISL Studio — Continuous Fuzzy 3D ISL Classifier, Calibrator & 4-State FSM.
 *
 * UMD/global browser + Node module exporting:
 *   - SIGNS, SINGLE_HAND_SIGNS, TWO_HAND_SIGNS
 *   - scoreSingleHand(feat)
 *   - scoreTwoHands(f1, f2)
 *   - classifyFrame(featuresList, options)
 *   - classifyLandmarks(multiHandLandmarks, multiHandedness, options)
 *   - createCalibrator(options)
 *   - createSignStateMachine(options)
 *   - createClassifierPipeline(options)
 */
(function (global) {
  "use strict";

  let Features = global.WebcamISLFeatures || null;
  if (!Features && typeof require === "function") {
    try {
      Features = require("./webcam-features.js");
    } catch (_) {
      Features = null;
    }
  }

  const SINGLE_HAND_SIGNS = [
    "HELLO",
    "STOP",
    "FOUR",
    "OK",
    "NO",
    "YES",
    "GOOD",
    "BAD",
    "LOVE",
    "WHY",
    "L",
    "I",
    "V",
    "NAME",
    "WATER",
    "PLEASE",
    "THANK-YOU",
  ];

  const TWO_HAND_SIGNS = [
    "NAMASTE",
    "HELP",
    "FRIEND",
    "X",
    "A",
    "E",
    "I",
    "O",
    "U",
  ];

  const SIGNS = Array.from(new Set(SINGLE_HAND_SIGNS.concat(TWO_HAND_SIGNS)));

  const DEFAULT_CALIBRATION_KEY = "vaanisign_isl_calibration_v1";

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(edge0, edge1, x) {
    if (edge0 === edge1) return x >= edge1 ? 1 : 0;
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function rampUp(x, lo, hi) {
    return smoothstep(lo, hi, x);
  }

  function rampDown(x, lo, hi) {
    return 1 - smoothstep(lo, hi, x);
  }

  function softAll(items) {
    let wSum = 0;
    let prod = 1;
    for (let i = 0; i < items.length; i++) {
      const v = clamp(items[i][0], 0, 1);
      const w = items[i][1] != null ? items[i][1] : 1;
      if (w <= 0) continue;
      wSum += w;
      prod *= Math.pow(Math.max(1e-5, v), w);
    }
    if (wSum <= 0) return 0;
    return clamp(Math.pow(prod, 1 / wSum), 0, 1);
  }

  function softMax(arr) {
    let m = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] > m) m = arr[i];
    }
    return m;
  }

  function interHandDist(a, b) {
    if (!a || !b) return 999;
    // MediaPipe hand z is normalized relative to each hand's own wrist, so downweight cross-hand dz.
    const dz = ((a.z || 0) - (b.z || 0)) * 0.35;
    return Math.hypot((a.x || 0) - (b.x || 0), (a.y || 0) - (b.y || 0), dz);
  }

  function rankScores(scoresObj, source) {
    const entries = [];
    const keys = Object.keys(scoresObj);
    for (let i = 0; i < keys.length; i++) {
      const sign = keys[i];
      entries.push({ sign, score: clamp(scoresObj[sign] || 0, 0, 1), source: source || "rule" });
    }
    entries.sort((a, b) => b.score - a.score);
    return {
      scores: scoresObj,
      ranked: entries,
      top1: entries[0] || null,
      top2: entries[1] || null,
    };
  }

  /**
   * Continuous [0..1] fuzzy confidence scoring for a single hand.
   * Uses 3D curls, flexion angles, palm normal, pinches, spreads, and dt-normalized motion.
   */
  function scoreSingleHand(feat) {
    const scores = {};
    for (let i = 0; i < SINGLE_HAND_SIGNS.length; i++) {
      scores[SINGLE_HAND_SIGNS[i]] = 0;
    }
    if (!feat || !feat.curls) return rankScores(scores, "single-hand");

    const curls = feat.curls;
    const pn = feat.palmNormal || { nx: 0, ny: 0, nz: -1 };
    const hu = feat.handUp || { x: 0, y: -1, z: 0 };
    const td = feat.thumbDir || { x: 0, y: -1, z: 0 };
    const pinches = feat.pinches || { thumbIndex: 1, thumbMiddle: 1, thumbRing: 1, thumbPinky: 1 };
    const spreads = feat.spreads || { indexMiddle: 0.25, middleRing: 0.25, ringPinky: 0.25, indexPinky: 0.6 };
    const motion = feat.motion || {};
    const thumbAbd = typeof feat.thumbAbduction === "number" ? feat.thumbAbduction : 0.5;
    const thumbOpp = typeof feat.thumbOpposition === "number" ? feat.thumbOpposition : 0.3;

    const waveEnergy = motion.waveEnergy || 0;
    const shakeEnergy = motion.shakeEnergy || 0;
    const nodEnergy = motion.nodEnergy || 0;
    const latSpeed = motion.lateralSpeed || 0;
    const vertSpeed = motion.verticalSpeed || 0;

    // Continuous finger state memberships
    const ext = [
      rampDown(curls[0], 0.30, 0.62),
      rampDown(curls[1], 0.26, 0.56),
      rampDown(curls[2], 0.26, 0.56),
      rampDown(curls[3], 0.26, 0.56),
      rampDown(curls[4], 0.26, 0.56),
    ];
    const curled = [
      rampUp(curls[0], 0.36, 0.68),
      rampUp(curls[1], 0.40, 0.72),
      rampUp(curls[2], 0.40, 0.72),
      rampUp(curls[3], 0.40, 0.72),
      rampUp(curls[4], 0.40, 0.72),
    ];

    // Relaxed extension for OK middle/ring/pinky
    const relaxedOpen2 = rampDown(curls[2], 0.46, 0.78);
    const relaxedOpen3 = rampDown(curls[3], 0.46, 0.78);
    const relaxedOpen4 = rampDown(curls[4], 0.46, 0.78);

    const open4 = softAll([[ext[1], 1], [ext[2], 1], [ext[3], 1], [ext[4], 1]]);
    const fist4 = softAll([[curled[1], 1], [curled[2], 1], [curled[3], 1], [curled[4], 1]]);

    const thumbOut = softAll([
      [rampDown(curls[0], 0.36, 0.64), 1.3],
      [rampDown(thumbOpp, 0.50, 0.78), 0.7],
    ]);
    const thumbTucked = softAll([
      [rampUp(curls[0], 0.36, 0.66), 1.3],
      [rampUp(thumbOpp, 0.36, 0.66), 0.7],
    ]);

    const waveCue = clamp(
      0.72 * rampUp(waveEnergy, 0.15, 0.44) +
      0.28 * rampUp(latSpeed, 0.55, 1.65),
      0,
      1
    );
    const stillForWave = rampDown(waveEnergy, 0.12, 0.36) * rampDown(latSpeed, 0.75, 1.75);
    const uprightHand = rampDown(hu.y, -0.10, 0.42);
    const notDrooping = rampDown(hu.y, 0.18, 0.65);

    // 1. HELLO: Open 4 fingers + lateral wave (thumb may be open OR tucked near palm)
    const helloThumbNeutral = 0.88 + 0.12 * thumbOut;
    scores.HELLO = softAll([
      [open4, 1.3],
      [waveCue, 1.4],
      [notDrooping, 0.6],
      [helloThumbNeutral, 0.3],
    ]);

    // 2. STOP: Still open palm facing camera, thumb open
    const palmTowardCam = rampUp(-pn.nz, -0.12, 0.42);
    const notTiltedUpPalm = rampDown(-pn.ny, 0.45, 0.85);
    scores.STOP = softAll([
      [open4, 1.3],
      [thumbOut, 1.0],
      [stillForWave, 1.15],
      [uprightHand, 0.8],
      [palmTowardCam, 0.85],
      [notTiltedUpPalm, 0.5],
    ]);

    // 3. FOUR: Still 4 fingers up, thumb tucked across palm
    scores.FOUR = softAll([
      [open4, 1.3],
      [thumbTucked, 1.15],
      [stillForWave, 1.05],
      [uprightHand, 0.7],
      [rampDown(-pn.ny, 0.55, 0.90), 0.4],
    ]);

    // 4. OK: 3D thumb-index pinch/circle + relaxed middle/ring/pinky tolerance
    const okPinch = rampDown(pinches.thumbIndex, 0.26, 0.54);
    const okMiddleRingPinky = softAll([[relaxedOpen2, 1], [relaxedOpen3, 1], [relaxedOpen4, 1]]);
    const okIndexNotFist = rampDown(curls[1], 0.72, 0.96);
    const okSeparation = clamp(0.45 + 0.55 * rampUp(pinches.thumbMiddle - pinches.thumbIndex, 0.06, 0.32), 0, 1);
    scores.OK = softAll([
      [okPinch, 1.4],
      [okMiddleRingPinky, 1.2],
      [okIndexNotFist, 0.5],
      [okSeparation, 0.5],
      [notDrooping, 0.4],
    ]);

    // 5. GOOD: Thumb up (tilt-tolerant) + 4 fingers curled
    const thumbUpScore = rampUp(-td.y, 0.12, 0.52);
    scores.GOOD = softAll([
      [fist4, 1.2],
      [thumbOut, 1.0],
      [thumbUpScore, 1.35],
    ]);

    // 6. BAD: Thumb down (tilt-tolerant) + 4 fingers curled
    const thumbDownScore = rampUp(td.y, 0.12, 0.52);
    scores.BAD = softAll([
      [fist4, 1.2],
      [thumbOut, 1.0],
      [thumbDownScore, 1.35],
    ]);

    // 7. NO: Index-middle snap/pinch onto thumb (ring/pinky curled) OR side-shake (non-4-finger pose)
    const noSnapPinch = softAll([
      [rampDown(pinches.thumbIndex, 0.28, 0.54), 1.1],
      [rampDown(pinches.thumbMiddle, 0.30, 0.58), 1.1],
      [rampDown(curls[1], 0.66, 0.92), 0.6],
      [rampDown(curls[2], 0.68, 0.92), 0.6],
      [curled[3], 1.1],
      [curled[4], 1.1],
      [rampDown(spreads.indexMiddle, 0.28, 0.52), 0.5],
    ]);
    const shakeCue = clamp(
      0.72 * rampUp(shakeEnergy, 0.20, 0.50) +
      0.28 * rampUp(waveEnergy, 0.25, 0.60),
      0,
      1
    );
    const notThumbUpDown = clamp(rampDown(Math.abs(td.y), 0.55, 0.88) + 0.5 * thumbTucked, 0, 1);
    const nonOpenHand = rampDown(open4, 0.30, 0.70);
    const noShakePose = softAll([
      [shakeCue, 1.4],
      [nonOpenHand, 1.0],
      [notThumbUpDown, 0.7],
      [softMax([fist4, softAll([[ext[1], 1], [curled[3], 1], [curled[4], 1]])]), 0.8],
    ]);
    scores.NO = softMax([noSnapPinch, noShakePose]);

    // 8. YES: Fist nod OR clear YES upright closed fist (distinct from GOOD/BAD and non-shaking)
    const nodCue = clamp(
      0.75 * rampUp(nodEnergy, 0.16, 0.45) +
      0.25 * rampUp(vertSpeed, 0.55, 1.60),
      0,
      1
    );
    const notShaking = rampDown(shakeEnergy, 0.18, 0.48);
    const thumbNotExtremeUD = rampDown(Math.abs(td.y), 0.45, 0.82);
    const yesBaseFist = softAll([
      [fist4, 1.3],
      [thumbTucked, 0.95],
      [thumbNotExtremeUD, 0.9],
      [notShaking, 0.9],
      [notDrooping, 0.75],
    ]);
    const yesNodBoost = softAll([
      [fist4, 1.2],
      [nodCue, 1.3],
      [thumbNotExtremeUD, 0.7],
      [notShaking, 0.8],
    ]);
    // Still fist yields ~0.78..0.82 so clear YES pose commits cleanly; nodding boosts to ~0.95
    scores.YES = softMax([0.82 * yesBaseFist, yesNodBoost]);

    // 9. LOVE (ILY): Thumb out + Index + Pinky extended, Middle + Ring curled
    scores.LOVE = softAll([
      [thumbOut, 1.05],
      [ext[1], 1.15],
      [curled[2], 1.15],
      [curled[3], 1.15],
      [ext[4], 1.15],
      [notDrooping, 0.5],
    ]);

    // 10. WHY (Y): Thumb out + Pinky extended, Index + Middle + Ring curled
    scores.WHY = softAll([
      [thumbOut, 1.05],
      [curled[1], 1.15],
      [curled[2], 1.15],
      [curled[3], 1.15],
      [ext[4], 1.15],
      [notDrooping, 0.5],
    ]);

    // 11. L: Thumb out + Index extended, Middle + Ring + Pinky curled
    const lSpread = rampUp(pinches.thumbIndex, 0.42, 0.78);
    scores.L = softAll([
      [thumbOut, 1.1],
      [ext[1], 1.2],
      [curled[2], 1.15],
      [curled[3], 1.15],
      [curled[4], 1.15],
      [lSpread, 0.8],
      [notDrooping, 0.4],
    ]);

    // 12. I (single-hand): Index extended, Thumb tucked, Middle + Ring + Pinky curled
    const notPinchThumbIdx = rampUp(pinches.thumbIndex, 0.34, 0.62);
    scores.I = softAll([
      [thumbTucked, 1.0],
      [ext[1], 1.25],
      [curled[2], 1.15],
      [curled[3], 1.15],
      [curled[4], 1.15],
      [notPinchThumbIdx, 0.6],
      [notDrooping, 0.4],
    ]);

    // 13. V: Index + Middle extended & spread, Ring + Pinky curled, Thumb tucked
    const idxMidSpreadWide = rampUp(spreads.indexMiddle, 0.25, 0.44);
    scores.V = softAll([
      [ext[1], 1.2],
      [ext[2], 1.2],
      [curled[3], 1.15],
      [curled[4], 1.15],
      [idxMidSpreadWide, 1.1],
      [thumbTucked, 0.7],
      [notDrooping, 0.4],
    ]);

    // 14. NAME: Index + Middle extended & together, Ring + Pinky curled, Thumb tucked
    const idxMidTogether = rampDown(spreads.indexMiddle, 0.22, 0.39);
    scores.NAME = softAll([
      [ext[1], 1.2],
      [ext[2], 1.2],
      [curled[3], 1.15],
      [curled[4], 1.15],
      [idxMidTogether, 1.1],
      [thumbTucked, 0.65],
    ]);

    // 15. WATER: Index + Middle + Ring extended, Pinky curled
    scores.WATER = softAll([
      [ext[1], 1.15],
      [ext[2], 1.15],
      [ext[3], 1.15],
      [curled[4], 1.25],
      [notDrooping, 0.4],
    ]);

    // 16. PLEASE: Open flat hand with fingers together, palm facing inward (chest) or sideways-inward
    const fingersTogether = softAll([
      [rampDown(spreads.indexMiddle, 0.26, 0.48), 1],
      [rampDown(spreads.middleRing, 0.26, 0.48), 1],
    ]);
    const palmInwardOrChest = softMax([
      rampUp(pn.nz, 0.08, 0.50),
      softAll([[rampUp(Math.abs(hu.x), 0.42, 0.80), 1], [rampUp(pn.nz, -0.15, 0.35), 0.8]]),
    ]);
    scores.PLEASE = softAll([
      [open4, 1.2],
      [fingersTogether, 0.8],
      [palmInwardOrChest, 1.25],
      [stillForWave, 0.8],
    ]);

    // 17. THANK-YOU: Open flat hand with palm facing upward (ny < 0) and fingers forward/upward
    const palmUpward = rampUp(-pn.ny, 0.24, 0.65);
    const notCamPalm = rampDown(-pn.nz, 0.50, 0.85);
    scores["THANK-YOU"] = softAll([
      [open4, 1.2],
      [fingersTogether, 0.7],
      [palmUpward, 1.3],
      [notCamPalm, 0.6],
      [stillForWave, 0.7],
    ]);

    return rankScores(scores, "single-hand");
  }

  /**
   * Continuous [0..1] fuzzy confidence scoring for a two-hand pair (f1, f2).
   * Evaluates NAMASTE, HELP, FRIEND, X, and two-handed ISL vowels A, E, I, O, U.
   */
  function scoreTwoHands(f1, f2) {
    const scores = {};
    for (let i = 0; i < TWO_HAND_SIGNS.length; i++) {
      scores[TWO_HAND_SIGNS[i]] = 0;
    }
    if (!f1 || !f2 || !f1.curls || !f2.curls) return rankScores(scores, "two-hand");

    const avgPalm = Math.max(0.03, 0.5 * ((f1.palmSize || 0.1) + (f2.palmSize || 0.1)));
    const palmDist = interHandDist(f1.palmCenter, f2.palmCenter) / avgPalm;
    const heightDiff = Math.abs((f1.palmCenter.y || 0) - (f2.palmCenter.y || 0)) / avgPalm;

    function handOpen4(f) {
      return softAll([
        [rampDown(f.curls[1], 0.28, 0.60), 1],
        [rampDown(f.curls[2], 0.28, 0.60), 1],
        [rampDown(f.curls[3], 0.28, 0.60), 1],
        [rampDown(f.curls[4], 0.30, 0.64), 0.9],
      ]);
    }
    function handFist4(f) {
      return softAll([
        [rampUp(f.curls[1], 0.40, 0.72), 1],
        [rampUp(f.curls[2], 0.40, 0.72), 1],
        [rampUp(f.curls[3], 0.40, 0.72), 1],
        [rampUp(f.curls[4], 0.40, 0.72), 1],
      ]);
    }
    function handPointer(f) {
      return softAll([
        [rampDown(f.curls[1], 0.28, 0.58), 1.3],
        [rampUp(f.curls[2], 0.38, 0.70), 1.0],
        [rampUp(f.curls[3], 0.40, 0.72), 1.0],
        [rampUp(f.curls[4], 0.40, 0.72), 1.0],
      ]);
    }
    function handGood(f) {
      const td = f.thumbDir || { y: 0 };
      const thumbOpp = typeof f.thumbOpposition === "number" ? f.thumbOpposition : 0.3;
      const thumbOpen = softAll([
        [rampDown(f.curls[0], 0.36, 0.64), 1.3],
        [rampDown(thumbOpp, 0.50, 0.78), 0.7],
      ]);
      return softAll([
        [handFist4(f), 1.2],
        [thumbOpen, 1.0],
        [rampUp(-td.y, 0.10, 0.50), 1.3],
      ]);
    }

    function segDist2D(a1, a2, b1, b2) {
      // Closest distance between segments a1-a2 and b1-b2 in XY (+ damped Z)
      let best = Infinity;
      const steps = 4;
      for (let i = 0; i <= steps; i++) {
        const ta = i / steps;
        const pa = {
          x: a1.x + ta * (a2.x - a1.x),
          y: a1.y + ta * (a2.y - a1.y),
          z: (a1.z || 0) + ta * ((a2.z || 0) - (a1.z || 0)),
        };
        for (let j = 0; j <= steps; j++) {
          const tb = j / steps;
          const pb = {
            x: b1.x + tb * (b2.x - b1.x),
            y: b1.y + tb * (b2.y - b1.y),
            z: (b1.z || 0) + tb * ((b2.z || 0) - (b1.z || 0)),
          };
          const d = interHandDist(pa, pb);
          if (d < best) best = d;
        }
      }
      return best;
    }

    const open1 = handOpen4(f1);
    const open2 = handOpen4(f2);
    const fist1 = handFist4(f1);
    const fist2 = handFist4(f2);

    // 1. NAMASTE: Two open upright hands joined together at chest/heart height
    const n1 = f1.palmNormal || { nx: 0, ny: 0, nz: -1 };
    const n2 = f2.palmNormal || { nx: 0, ny: 0, nz: -1 };
    const normalDot = n1.nx * n2.nx + n1.ny * n2.ny + n1.nz * n2.nz;
    const facingEachOther = clamp(0.55 + 0.45 * rampUp(-normalDot, 0.0, 0.75), 0, 1);
    const bothUpright = softAll([
      [rampDown((f1.handUp || { y: -1 }).y, -0.05, 0.40), 1],
      [rampDown((f2.handUp || { y: -1 }).y, -0.05, 0.40), 1],
    ]);
    scores.NAMASTE = softAll([
      [open1, 1.15],
      [open2, 1.15],
      [rampDown(palmDist, 0.80, 1.65), 1.3],
      [rampDown(heightDiff, 0.35, 1.05), 0.9],
      [bothUpright, 0.9],
      [facingEachOther, 0.65],
    ]);

    // 2. X: Both hands index-only extended and index fingers crossing/touching
    const ptr1 = handPointer(f1);
    const ptr2 = handPointer(f2);
    const mcp1 = (f1.lm && f1.lm[5]) || f1.palmCenter;
    const mcp2 = (f2.lm && f2.lm[5]) || f2.palmCenter;
    const tip1 = (f1.tips && f1.tips.index) || (f1.lm && f1.lm[8]) || f1.palmCenter;
    const tip2 = (f2.tips && f2.tips.index) || (f2.lm && f2.lm[8]) || f2.palmCenter;
    const xDist = segDist2D(mcp1, tip1, mcp2, tip2) / avgPalm;
    scores.X = softAll([
      [ptr1, 1.2],
      [ptr2, 1.2],
      [rampDown(xDist, 0.42, 1.10), 1.35],
    ]);

    // 3. HELP: One hand GOOD (thumb up fist) resting on / close to other open palm
    function helpDirScore(fistH, baseH) {
      const g = handGood(fistH);
      const b = handOpen4(baseH);
      const wristToPalm = fistH.lm && fistH.lm[0] ? interHandDist(fistH.lm[0], baseH.palmCenter) / avgPalm : palmDist;
      const pinkyToPalm = fistH.lm && fistH.lm[17] ? interHandDist(fistH.lm[17], baseH.palmCenter) / avgPalm : palmDist;
      const contactDist = Math.min(palmDist, wristToPalm, pinkyToPalm);
      const close = rampDown(contactDist, 0.85, 1.85);
      // Base palm should be roughly at or below fist
      const baseNotFarAbove = rampUp((baseH.palmCenter.y - fistH.palmCenter.y) / avgPalm, -0.55, 0.25);
      return softAll([
        [g, 1.25],
        [b, 1.2],
        [close, 1.25],
        [baseNotFarAbove, 0.7],
      ]);
    }
    scores.HELP = softMax([helpDirScore(f1, f2), helpDirScore(f2, f1)]);

    // 4. FRIEND: Two closed fists close together (non-GOOD/non-BAD or interlocked)
    const td1 = f1.thumbDir || { y: 0 };
    const td2 = f2.thumbDir || { y: 0 };
    const notBothThumbsUp = rampDown(Math.min(-td1.y, -td2.y), 0.45, 0.85);
    scores.FRIEND = softAll([
      [fist1, 1.25],
      [fist2, 1.25],
      [rampDown(palmDist, 0.75, 1.55), 1.3],
      [rampDown(heightDiff, 0.45, 1.20), 0.7],
      [notBothThumbsUp, 0.6],
    ]);

    // 5. Two-handed ISL Vowels: A (thumb), E (index), I (middle), O (ring), U (pinky)
    const VOWEL_KEYS = [
      ["A", "thumb"],
      ["E", "index"],
      ["I", "middle"],
      ["O", "ring"],
      ["U", "pinky"],
    ];

    function evalVowelsForOrder(pointerH, baseH) {
      const pScore = handPointer(pointerH);
      const bScore = handOpen4(baseH);
      const baseScale = Math.max(0.03, baseH.palmSize || avgPalm);
      const pTip = (pointerH.tips && pointerH.tips.index) || (pointerH.lm && pointerH.lm[8]);
      if (!pTip || !baseH.tips) return { A: 0, E: 0, I: 0, O: 0, U: 0 };

      const dists = {};
      const allDists = [];
      for (let i = 0; i < VOWEL_KEYS.length; i++) {
        const [v, fingerName] = VOWEL_KEYS[i];
        const target = baseH.tips[fingerName];
        const d = target ? interHandDist(pTip, target) / baseScale : 99;
        dists[v] = d;
        allDists.push({ v, d });
      }
      allDists.sort((a, b) => a.d - b.d);

      const out = {};
      for (let i = 0; i < VOWEL_KEYS.length; i++) {
        const v = VOWEL_KEYS[i][0];
        const d = dists[v];
        const nearestOther = allDists[0].v === v ? allDists[1].d : allDists[0].d;
        const closeness = rampDown(d, 0.22, 0.64);
        const exclusivity = clamp(0.68 + 0.32 * rampUp(nearestOther - d, 0.0, 0.22), 0, 1);
        out[v] = softAll([
          [pScore, 1.15],
          [bScore, 1.15],
          [closeness, 1.45],
          [exclusivity, 0.85],
        ]);
      }
      return out;
    }

    const v12 = evalVowelsForOrder(f1, f2);
    const v21 = evalVowelsForOrder(f2, f1);
    for (let i = 0; i < VOWEL_KEYS.length; i++) {
      const v = VOWEL_KEYS[i][0];
      scores[v] = Math.max(v12[v], v21[v]);
    }

    return rankScores(scores, "two-hand");
  }

  /**
   * localStorage-backed few-shot cosine-similarity calibrator.
   * Stores normalized feature vectors from WebcamISLFeatures.vectorizeHand().
   */
  function createCalibrator(options) {
    const opts = options || {};
    const storageKey = opts.storageKey || DEFAULT_CALIBRATION_KEY;
    const maxPerSign = typeof opts.maxSamplesPerSign === "number" ? opts.maxSamplesPerSign : 25;
    const simFloor = typeof opts.similarityFloor === "number" ? opts.similarityFloor : 0.80;
    const simCeil = typeof opts.similarityCeil === "number" ? opts.similarityCeil : 0.97;
    const topK = typeof opts.topK === "number" ? opts.topK : 3;

    const memoryFallback = new Map();
    function getStorage() {
      if (opts.storage) return opts.storage;
      if (typeof global !== "undefined" && global.localStorage) return global.localStorage;
      if (typeof localStorage !== "undefined") return localStorage;
      return {
        getItem: (k) => (memoryFallback.has(k) ? memoryFallback.get(k) : null),
        setItem: (k, v) => { memoryFallback.set(k, String(v)); },
        removeItem: (k) => { memoryFallback.delete(k); },
      };
    }

    let db = {};

    function load() {
      try {
        const raw = getStorage().getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            db = parsed;
            return;
          }
        }
      } catch (_) {}
      db = {};
    }

    function save() {
      try {
        getStorage().setItem(storageKey, JSON.stringify(db));
      } catch (_) {}
    }

    load();

    function toVector(featuresOrVec) {
      if (!featuresOrVec) return null;
      if (Array.isArray(featuresOrVec)) return featuresOrVec.slice();
      if (Features && typeof Features.vectorizeHand === "function") {
        return Features.vectorizeHand(featuresOrVec);
      }
      return null;
    }

    function cosine(a, b) {
      if (Features && typeof Features.cosineSimilarity === "function") {
        return Features.cosineSimilarity(a, b);
      }
      if (!a || !b || a.length !== b.length || a.length === 0) return 0;
      let dot = 0, na = 0, nb = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
      }
      const denom = Math.sqrt(na) * Math.sqrt(nb);
      return denom > 1e-9 ? clamp(dot / denom, -1, 1) : 0;
    }

    function normalizeSignLabel(label) {
      return String(label || "").trim().toUpperCase();
    }

    function addSample(label, featuresOrVec) {
      const sign = normalizeSignLabel(label);
      const vec = toVector(featuresOrVec);
      if (!sign || !vec || vec.length === 0) return false;
      if (!Array.isArray(db[sign])) db[sign] = [];
      db[sign].push(vec);
      if (db[sign].length > maxPerSign) {
        db[sign].shift();
      }
      save();
      return true;
    }

    function addSamples(label, list) {
      if (!Array.isArray(list)) return 0;
      let added = 0;
      for (let i = 0; i < list.length; i++) {
        if (addSample(label, list[i])) added++;
      }
      return added;
    }

    function match(featuresOrVec) {
      const vec = toVector(featuresOrVec);
      const scores = {};
      const similarities = {};
      if (!vec || vec.length === 0) {
        return { scores, similarities, best: null };
      }

      let best = null;
      const labels = Object.keys(db);
      for (let i = 0; i < labels.length; i++) {
        const sign = labels[i];
        const samples = db[sign];
        if (!Array.isArray(samples) || samples.length === 0) continue;

        const sims = [];
        for (let j = 0; j < samples.length; j++) {
          sims.push(cosine(vec, samples[j]));
        }
        sims.sort((a, b) => b - a);
        const k = Math.min(topK, sims.length);
        let simSum = 0;
        for (let j = 0; j < k; j++) simSum += sims[j];
        const meanTopKSim = simSum / k;
        const conf = rampUp(meanTopKSim, simFloor, simCeil);
        similarities[sign] = meanTopKSim;
        scores[sign] = conf;
        if (!best || conf > best.score) {
          best = { sign, score: conf, similarity: meanTopKSim };
        }
      }
      return { scores, similarities, best };
    }

    function clear(label) {
      if (label != null && String(label).trim()) {
        delete db[normalizeSignLabel(label)];
        save();
      } else {
        db = {};
        try {
          getStorage().removeItem(storageKey);
        } catch (_) {}
      }
    }

    function listLabels() {
      return Object.keys(db).filter((k) => Array.isArray(db[k]) && db[k].length > 0);
    }

    function getSampleCount(label) {
      if (label != null && String(label).trim()) {
        const arr = db[normalizeSignLabel(label)];
        return Array.isArray(arr) ? arr.length : 0;
      }
      let total = 0;
      const keys = Object.keys(db);
      for (let i = 0; i < keys.length; i++) {
        total += Array.isArray(db[keys[i]]) ? db[keys[i]].length : 0;
      }
      return total;
    }

    function getSummary() {
      const summary = {};
      const keys = Object.keys(db);
      for (let i = 0; i < keys.length; i++) {
        if (Array.isArray(db[keys[i]]) && db[keys[i]].length > 0) {
          summary[keys[i]] = db[keys[i]].length;
        }
      }
      return summary;
    }

    function exportData() {
      return JSON.stringify(db);
    }

    function importData(jsonStr) {
      const parsed = typeof jsonStr === "string" ? JSON.parse(jsonStr) : jsonStr;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        db = parsed;
        save();
        return true;
      }
      return false;
    }

    return {
      addSample,
      addSamples,
      match,
      clear,
      listLabels,
      getSampleCount,
      getSummary,
      exportData,
      importData,
    };
  }

  /**
   * Multi-hand resolver evaluating two-hand pairs AND both single hands independently,
   * blending calibrator prototypes and applying margin gating (top1 >= 0.65, top1 - top2 >= 0.08).
   */
  function classifyFrame(featuresList, options) {
    const opts = options || {};
    const minConfidence = typeof opts.minConfidence === "number" ? opts.minConfidence : 0.65;
    const minMargin = typeof opts.minMargin === "number" ? opts.minMargin : 0.08;
    const calibrator = opts.calibrator || null;

    const hands = Array.isArray(featuresList) ? featuresList.filter(Boolean) : [];
    if (hands.length === 0) {
      return {
        sign: "",
        confidence: 0,
        margin: 0,
        passedGate: false,
        gateReason: "no-hands",
        source: "none",
        activeHandIndex: -1,
        top1: null,
        top2: null,
        candidates: [],
        perHandScores: [],
        twoHandScores: null,
        detail: "Show hands to webcam...",
        hands: [],
      };
    }

    // Score every single hand independently (plus optional calibration blend)
    const perHandScores = hands.map((feat, idx) => {
      const ruleRes = scoreSingleHand(feat);
      const merged = Object.assign({}, ruleRes.scores);
      const calSources = {};

      if (calibrator && typeof calibrator.match === "function") {
        const cal = calibrator.match(feat);
        const calKeys = Object.keys(cal.scores);
        for (let i = 0; i < calKeys.length; i++) {
          const sign = calKeys[i];
          const calScore = cal.scores[sign];
          const ruleScore = merged[sign] || 0;
          if (calScore > 0.05) {
            const blended = ruleScore > 0
              ? Math.max(ruleScore, 0.30 * ruleScore + 0.70 * calScore)
              : calScore;
            if (blended > ruleScore) calSources[sign] = true;
            merged[sign] = clamp(blended, 0, 1);
          }
        }
      }

      // Mildly damp obviously drooping & still resting hands (except BAD which points thumb down)
      const hu = feat.handUp || { y: -1 };
      const isMoving = feat.motion && feat.motion.isMoving;
      if (hu.y > 0.35 && !isMoving) {
        const restingDamp = rampDown(hu.y, 0.35, 0.75) * 0.45 + 0.55;
        const keys = Object.keys(merged);
        for (let i = 0; i < keys.length; i++) {
          if (keys[i] !== "BAD") merged[keys[i]] *= restingDamp;
        }
      }

      return { handIndex: idx, scores: merged, calSources };
    });

    // Evaluate two-hand pair if >= 2 hands are present
    let twoHandScores = null;
    let bestTwoScore = 0;
    if (hands.length >= 2) {
      twoHandScores = scoreTwoHands(hands[0], hands[1]);
      if (twoHandScores.top1) bestTwoScore = twoHandScores.top1.score;
    }

    // When a genuine two-hand sign is strongly present, damp single-hand sub-parts of those hands
    // so components like GOOD/STOP/I don't block the two-hand sign's margin gate.
    const singleDamp = hands.length >= 2 ? 1 - 0.45 * rampUp(bestTwoScore, 0.62, 0.86) : 1;

    // Aggregate best candidate per distinct sign label
    const bestBySign = new Map();
    function considerCandidate(sign, score, source, handIndex) {
      const prev = bestBySign.get(sign);
      if (!prev || score > prev.score) {
        bestBySign.set(sign, { sign, score, source, handIndex });
      }
    }

    for (let h = 0; h < perHandScores.length; h++) {
      const item = perHandScores[h];
      const keys = Object.keys(item.scores);
      for (let k = 0; k < keys.length; k++) {
        const sign = keys[k];
        const rawScore = item.scores[sign];
        const isCal = !!item.calSources[sign];
        const effScore = isCal ? rawScore : rawScore * singleDamp;
        considerCandidate(sign, effScore, isCal ? "calibrated" : "single-hand", h);
      }
    }

    if (twoHandScores) {
      const twoKeys = Object.keys(twoHandScores.scores);
      for (let k = 0; k < twoKeys.length; k++) {
        const sign = twoKeys[k];
        considerCandidate(sign, twoHandScores.scores[sign], "two-hand", -1);
      }
    }

    const candidates = Array.from(bestBySign.values()).sort((a, b) => b.score - a.score);
    const top1 = candidates[0] || null;
    const top2 = candidates[1] || null;

    const top1Score = top1 ? top1.score : 0;
    const top2Score = top2 ? top2.score : 0;
    const margin = top1Score - top2Score;

    let passedGate = false;
    let gateReason = "low-confidence";
    if (top1Score >= minConfidence) {
      if (margin >= minMargin || !top2) {
        passedGate = true;
        gateReason = "ok";
      } else {
        gateReason = "low-margin";
      }
    }

    const sign = passedGate && top1 ? top1.sign : "";
    let detail = "Hand detected (hold clear ISL shape)";
    if (sign) {
      const labelType = top1.source === "two-hand"
        ? "Two-handed ISL"
        : top1.source === "calibrated"
        ? "Calibrated ISL"
        : "Single-hand ISL";
      detail = `${labelType} '${sign}' (${Math.round(top1Score * 100)}%)`;
    } else if (top1 && top1Score >= 0.45) {
      detail = `Candidate ${top1.sign} (${Math.round(top1Score * 100)}%) — hold steady`;
    }

    return {
      sign,
      confidence: top1Score,
      margin,
      passedGate,
      gateReason,
      source: passedGate && top1 ? top1.source : "none",
      activeHandIndex: passedGate && top1 ? top1.handIndex : -1,
      top1,
      top2,
      candidates,
      perHandScores,
      twoHandScores,
      detail,
      hands,
    };
  }

  function classifyLandmarks(multiHandLandmarks, multiHandedness, options) {
    if (!Features || typeof Features.extractFrameFeatures !== "function") {
      throw new Error("WebcamISLFeatures must be loaded before classifyLandmarks");
    }
    const opts = options || {};
    const hands = Features.extractFrameFeatures(multiHandLandmarks, multiHandedness, opts);
    return classifyFrame(hands, opts);
  }

  function nowTimestamp(nowMs) {
    if (typeof nowMs === "number" && Number.isFinite(nowMs)) return nowMs;
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  /**
   * Time-based 4-state FSM: IDLE -> HOLDING -> COMMITTED -> RELEASE
   * Uses nowMs (~320ms dwell over a 550ms rolling consensus window, tolerant of 1-2 noisy frames,
   * plus release & cooldown gating so holding a sign never spams duplicates).
   */
  function createSignStateMachine(options) {
    const opts = options || {};
    const windowMs = typeof opts.windowMs === "number" ? opts.windowMs : 550;
    const dwellMs = typeof opts.dwellMs === "number" ? opts.dwellMs : 320;
    const minConsensusRatio = typeof opts.minConsensusRatio === "number" ? opts.minConsensusRatio : 0.58;
    const minFrames = typeof opts.minFrames === "number" ? opts.minFrames : 2;
    const noiseGraceMs = typeof opts.noiseGraceMs === "number" ? opts.noiseGraceMs : 220;
    const releaseGapMs = typeof opts.releaseGapMs === "number" ? opts.releaseGapMs : 180;
    const cooldownMs = typeof opts.cooldownMs === "number" ? opts.cooldownMs : 180;
    const sameSignCooldownMs = typeof opts.sameSignCooldownMs === "number" ? opts.sameSignCooldownMs : 420;

    let state = "IDLE";
    let candidateSign = "";
    let holdStartMs = 0;
    let lastSeenCandidateMs = 0;
    let committedSign = "";
    let committedAtMs = 0;
    let absenceStartMs = null;
    let releaseAtMs = 0;
    let history = [];

    function pruneHistory(t) {
      while (history.length > 0 && t - history[0].t > windowMs) {
        history.shift();
      }
    }

    function computeConsensus() {
      if (history.length === 0) {
        return { winner: "", count: 0, ratio: 0, total: 0, avgConf: 0, firstSeenMs: 0 };
      }
      const counts = new Map();
      const confSums = new Map();
      const firstSeen = new Map();

      for (let i = 0; i < history.length; i++) {
        const h = history[i];
        if (!h.sign) continue;
        counts.set(h.sign, (counts.get(h.sign) || 0) + 1);
        confSums.set(h.sign, (confSums.get(h.sign) || 0) + h.confidence);
        if (!firstSeen.has(h.sign)) firstSeen.set(h.sign, h.t);
      }

      let winner = "";
      let bestCount = 0;
      for (const [sign, c] of counts.entries()) {
        if (c > bestCount) {
          bestCount = c;
          winner = sign;
        }
      }
      if (!winner) {
        return { winner: "", count: 0, ratio: 0, total: history.length, avgConf: 0, firstSeenMs: 0 };
      }
      return {
        winner,
        count: bestCount,
        ratio: bestCount / history.length,
        total: history.length,
        avgConf: (confSums.get(winner) || 0) / bestCount,
        firstSeenMs: firstSeen.get(winner) || 0,
      };
    }

    function reset() {
      state = "IDLE";
      candidateSign = "";
      holdStartMs = 0;
      lastSeenCandidateMs = 0;
      committedSign = "";
      committedAtMs = 0;
      absenceStartMs = null;
      releaseAtMs = 0;
      history = [];
    }

    function update(classification, nowMs) {
      const t = nowTimestamp(nowMs);
      const cls = classification || {};
      const sign = cls.sign || "";
      const confidence = typeof cls.confidence === "number" ? cls.confidence : 0;

      history.push({ t, sign, confidence });
      pruneHistory(t);
      const consensus = computeConsensus();

      let newlyCommitted = false;
      let emittedSign = "";

      if (state === "IDLE") {
        const startSign = sign || (consensus.ratio >= minConsensusRatio ? consensus.winner : "");
        if (startSign) {
          state = "HOLDING";
          candidateSign = startSign;
          holdStartMs = consensus.winner === startSign && consensus.firstSeenMs ? consensus.firstSeenMs : t;
          lastSeenCandidateMs = t;
        }
      } else if (state === "HOLDING") {
        if (sign === candidateSign) {
          lastSeenCandidateMs = t;
        }

        const timeSinceSeen = t - lastSeenCandidateMs;
        if (consensus.winner && consensus.winner !== candidateSign && consensus.ratio >= 0.62 && consensus.count >= minFrames) {
          // Smoothly switch to a newly dominant sign
          candidateSign = consensus.winner;
          holdStartMs = consensus.firstSeenMs || t;
          lastSeenCandidateMs = t;
        } else if (timeSinceSeen > noiseGraceMs && consensus.winner !== candidateSign) {
          state = "IDLE";
          candidateSign = "";
          holdStartMs = 0;
        }

        if (state === "HOLDING") {
          const heldMs = t - holdStartMs;
          if (
            heldMs >= dwellMs &&
            consensus.winner === candidateSign &&
            consensus.count >= minFrames &&
            consensus.ratio >= minConsensusRatio
          ) {
            state = "COMMITTED";
            committedSign = candidateSign;
            committedAtMs = t;
            absenceStartMs = null;
            newlyCommitted = true;
            emittedSign = committedSign;
          }
        }
      } else if (state === "COMMITTED") {
        if (sign === committedSign || consensus.winner === committedSign) {
          if (sign === committedSign) {
            absenceStartMs = null;
          } else {
            if (absenceStartMs === null) absenceStartMs = t;
          }
        } else {
          if (absenceStartMs === null) absenceStartMs = t;
        }

        if (absenceStartMs !== null && t - absenceStartMs >= releaseGapMs) {
          state = "RELEASE";
          releaseAtMs = t;
          candidateSign = "";
          holdStartMs = 0;
        }
      } else if (state === "RELEASE") {
        const elapsedSinceRelease = t - releaseAtMs;
        if (sign && sign !== committedSign && elapsedSinceRelease >= Math.min(120, cooldownMs)) {
          state = "HOLDING";
          candidateSign = sign;
          holdStartMs = t;
          lastSeenCandidateMs = t;
        } else if (sign === committedSign && elapsedSinceRelease >= sameSignCooldownMs) {
          state = "HOLDING";
          candidateSign = sign;
          holdStartMs = t;
          lastSeenCandidateMs = t;
        } else if (!sign && elapsedSinceRelease >= cooldownMs && elapsedSinceRelease >= sameSignCooldownMs * 0.5) {
          state = "IDLE";
          candidateSign = "";
        } else if (!sign && elapsedSinceRelease >= cooldownMs) {
          state = "IDLE";
          candidateSign = "";
        }
      }

      // Guard in IDLE if user immediately re-shows the exact same committed sign inside sameSignCooldownMs
      if (state === "HOLDING" && candidateSign === committedSign && releaseAtMs > 0 && t - releaseAtMs < sameSignCooldownMs) {
        if (t - committedAtMs < dwellMs + releaseGapMs + sameSignCooldownMs) {
          holdStartMs = Math.max(holdStartMs, releaseAtMs + sameSignCooldownMs);
        }
      }

      const progress = state === "COMMITTED"
        ? 1
        : state === "HOLDING"
        ? clamp((t - holdStartMs) / Math.max(1, dwellMs), 0, 1)
        : 0;

      return {
        state,
        candidateSign,
        committedSign: emittedSign,
        lastCommittedSign: committedSign,
        committed: newlyCommitted,
        progress,
        consensusRatio: consensus.ratio,
        top1: cls.top1 || null,
        top2: cls.top2 || null,
        detail: cls.detail || "",
      };
    }

    function getState() {
      return {
        state,
        candidateSign,
        lastCommittedSign: committedSign,
        holdStartMs,
        committedAtMs,
        releaseAtMs,
      };
    }

    return { update, reset, getState };
  }

  /**
   * Convenience end-to-end pipeline wiring smoother, motionTracker, calibrator, and FSM.
   */
  function createClassifierPipeline(options) {
    if (!Features) {
      throw new Error("WebcamISLFeatures must be loaded before createClassifierPipeline");
    }
    const opts = options || {};
    const smoother = opts.smoother || Features.createLandmarkSmoother(opts.smootherOptions);
    const motionTracker = opts.motionTracker || Features.createMotionTracker(opts.motionOptions);
    const calibrator = opts.calibrator || createCalibrator(opts.calibratorOptions);
    const fsm = opts.fsm || createSignStateMachine(opts.fsmOptions);

    function processFrame(multiHandLandmarks, multiHandedness, nowMs) {
      const t = nowTimestamp(nowMs);
      const hands = Features.extractFrameFeatures(multiHandLandmarks, multiHandedness, {
        smoother,
        motionTracker,
        nowMs: t,
      });
      const classification = classifyFrame(hands, {
        calibrator,
        minConfidence: opts.minConfidence,
        minMargin: opts.minMargin,
      });
      const fsmState = fsm.update(classification, t);
      return {
        hands,
        classification,
        fsm: fsmState,
      };
    }

    function reset() {
      smoother.reset();
      motionTracker.reset();
      fsm.reset();
    }

    return {
      smoother,
      motionTracker,
      calibrator,
      fsm,
      processFrame,
      reset,
    };
  }

  const api = {
    SIGNS,
    SINGLE_HAND_SIGNS,
    TWO_HAND_SIGNS,
    scoreSingleHand,
    scoreTwoHands,
    classifyFrame,
    classifyLandmarks,
    createCalibrator,
    createSignStateMachine,
    createClassifierPipeline,
  };

  global.WebcamISLClassifier = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
