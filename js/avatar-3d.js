/**
 * Three.js 3D Indian Sign Language (ISL) Humanoid Avatar Engine.
 * Features:
 *   - 2-Bone Analytical Arm IK + shoulder follow-through
 *   - Per-joint 5-finger + 3-axis thumb kinematics
 *   - Euler YXZ Quaternion slerp wrist interpolation
 *   - Bell-enveloped dynamic sign motions
 *   - Picture-in-Picture Hand Zoom Lens + 3D Fingertip Motion Trails
 *   - NMM Facial Expressions + Lip-Sync / ISL Mouthing
 */
(function (global) {
  function initAvatarEngine(ASSETS) {
    const HANDSHAPES = ASSETS.handshapes;
    const EXPRESSIONS = ASSETS.expressions;
    const REST_POSE = ASSETS.restPose;
    const LEXICON = ASSETS.lexicon;
    const FINGERSPELLING = ASSETS.fingerspelling;

    let playbackSpeed = 1.0;
    let isPaused = false;
    let showPipLens = true;
    let showMotionTrails = true;
    let webcamMirrorTimeout = 0;
    let signQueue = [];
    let activeTimeline = [];
    let currentStep = null;
    let stepElapsed = 0;
    let lastTranslation = null;
    let targetPose = clonePose(REST_POSE);
    let currentExpr = Object.assign({}, EXPRESSIONS.NEUTRAL);
    let targetExpr = Object.assign({}, EXPRESSIONS.NEUTRAL);
    let blinkTimer = 0;
    let nextBlinkAt = 2.8;
    let lastBlinkAmt = 0;
    let idleTime = 0;
    let avatarMode = "classic";
    let isLoadingGLB = false;
    try {
      const savedMode = localStorage.getItem("vaanisign_avatar_mode");
      if (savedMode === "realistic" || savedMode === "classic") avatarMode = savedMode;
    } catch (_) {}

    function clonePose(p) {
      return {
        rPos: p.rPos.slice(),
        lPos: p.lPos.slice(),
        rRot: p.rRot.slice(),
        lRot: p.lRot.slice(),
        rHand: p.rHand || "REST",
        lHand: p.lHand || "REST",
        motion: p.motion || "hold",
        duration: p.duration || 0.75,
        expression: p.expression || "NEUTRAL",
      };
    }

    const host = document.getElementById("canvas-host");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 30);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.autoClear = false;
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xdbeafe, 0.68));
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.15);
    keyLight.position.set(1.6, 2.8, 2.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.52);
    fillLight.position.set(-2.2, 1.8, 1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rimLight.position.set(0.0, 2.2, -2.2);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 48),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(4.0, 16, 0x334155, 0x1e293b);
    grid.position.y = 0.002;
    scene.add(grid);

    // Camera Orbit
    const camState = {
      theta: 0.0, phi: 1.46, radius: 1.25, target: new THREE.Vector3(0, 1.38, 0.08),
      goalTheta: 0.0, goalPhi: 1.46, goalRadius: 1.25, goalTarget: new THREE.Vector3(0, 1.38, 0.08),
      dragging: false, lastX: 0, lastY: 0,
    };

    function setCameraPreset(name, btnEl) {
      document.querySelectorAll(".cam-btn").forEach((b) => b.classList.remove("active"));
      if (btnEl) btnEl.classList.add("active");
      if (name === "front") {
        camState.goalTheta = 0.0; camState.goalPhi = 1.46; camState.goalRadius = 1.25; camState.goalTarget.set(0, 1.38, 0.08);
      } else if (name === "hands") {
        camState.goalTheta = 0.12; camState.goalPhi = 1.42; camState.goalRadius = 0.78; camState.goalTarget.set(0, 1.26, 0.26);
      } else if (name === "face") {
        camState.goalTheta = 0.0; camState.goalPhi = 1.48; camState.goalRadius = 0.62; camState.goalTarget.set(0, 1.58, 0.12);
      } else if (name === "angle") {
        camState.goalTheta = 0.55; camState.goalPhi = 1.40; camState.goalRadius = 1.32; camState.goalTarget.set(0, 1.38, 0.10);
      }
    }

    renderer.domElement.addEventListener("pointerdown", (e) => {
      camState.dragging = true;
      camState.lastX = e.clientX;
      camState.lastY = e.clientY;
    });
    window.addEventListener("pointerup", () => { camState.dragging = false; });
    window.addEventListener("pointermove", (e) => {
      if (!camState.dragging) return;
      const dx = e.clientX - camState.lastX;
      const dy = e.clientY - camState.lastY;
      camState.lastX = e.clientX;
      camState.lastY = e.clientY;
      camState.goalTheta -= dx * 0.008;
      camState.goalPhi = Math.max(0.65, Math.min(2.15, camState.goalPhi - dy * 0.007));
    });
    renderer.domElement.addEventListener("wheel", (e) => {
      e.preventDefault();
      camState.goalRadius = Math.max(0.45, Math.min(2.8, camState.goalRadius + e.deltaY * 0.0012));
    }, { passive: false });

    // Materials & Avatar
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xd99b72, roughness: 0.55, metalness: 0.02 });
    const matSkinShade = new THREE.MeshStandardMaterial({ color: 0xc5835a, roughness: 0.60, metalness: 0.02 });
    const matNail = new THREE.MeshStandardMaterial({ color: 0xf4d5c4, roughness: 0.35, metalness: 0.05 });
    const matShirt = new THREE.MeshStandardMaterial({ color: 0x284b7e, roughness: 0.72, metalness: 0.05 });
    const matCollar = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.60 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.80 });
    const matHair = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.75 });
    const matEyeWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
    const matIris = new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.2 });
    const matLip = new THREE.MeshStandardMaterial({ color: 0xa6534b, roughness: 0.45 });
    const matMouthInner = new THREE.MeshStandardMaterial({ color: 0x3b1214, roughness: 0.9 });

    const avatarRoot = new THREE.Group();
    scene.add(avatarRoot);

    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.90, 0);
    avatarRoot.add(pelvis);

    function addLimbMesh(parent, rTop, rBot, len, mat, yOffset) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 18), mat);
      m.position.y = yOffset;
      m.castShadow = true;
      parent.add(m);
      return m;
    }
    [-1, 1].forEach((side) => {
      addLimbMesh(pelvis, 0.088, 0.068, 0.44, matPants, -0.22).position.x = side * 0.10;
      addLimbMesh(pelvis, 0.065, 0.048, 0.44, matPants, -0.66).position.x = side * 0.10;
    });
    const hipMesh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 16), matPants);
    hipMesh.scale.set(1.18, 0.72, 0.82);
    pelvis.add(hipMesh);

    const torsoGroup = new THREE.Group();
    pelvis.add(torsoGroup);

    const waistMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.135, 0.24, 22), matShirt);
    waistMesh.position.y = 0.14;
    waistMesh.scale.set(1.05, 1.0, 0.78);
    waistMesh.castShadow = true;
    torsoGroup.add(waistMesh);

    const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.145, 0.27, 24), matShirt);
    chestMesh.position.y = 0.37;
    chestMesh.scale.set(1.08, 1.0, 0.76);
    chestMesh.castShadow = true;
    torsoGroup.add(chestMesh);

    const shoulderBar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.41, 16), matShirt);
    shoulderBar.rotation.z = Math.PI / 2;
    shoulderBar.position.set(0, 0.48, 0.0);
    shoulderBar.scale.set(1.0, 1.0, 0.85);
    torsoGroup.add(shoulderBar);

    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.014, 10, 24), matCollar);
    collarRing.rotation.x = Math.PI / 2 + 0.18;
    collarRing.position.set(0, 0.515, 0.015);
    torsoGroup.add(collarRing);

    const neckGroup = new THREE.Group();
    neckGroup.position.set(0, 0.51, 0.01);
    torsoGroup.add(neckGroup);

    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.11, 16), matSkin);
    neckMesh.position.y = 0.05;
    neckMesh.castShadow = true;
    neckGroup.add(neckMesh);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.17, 0.01);
    neckGroup.add(headGroup);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.112, 26, 22), matSkin);
    cranium.scale.set(0.88, 1.06, 0.96);
    cranium.castShadow = true;
    headGroup.add(cranium);

    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.082, 20, 16), matSkin);
    jaw.position.set(0, -0.042, 0.025);
    jaw.scale.set(0.86, 0.85, 0.90);
    headGroup.add(jaw);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.042, 12), matSkinShade);
    nose.position.set(0, -0.006, 0.108);
    nose.rotation.x = 0.35;
    headGroup.add(nose);

    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 12), matSkinShade);
      ear.scale.set(0.45, 1.0, 0.72);
      ear.position.set(s * 0.098, -0.005, 0.0);
      headGroup.add(ear);
    });

    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.117, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), matHair);
    hairTop.scale.set(0.90, 1.07, 0.99);
    hairTop.position.set(0, 0.012, -0.008);
    hairTop.rotation.x = -0.22;
    headGroup.add(hairTop);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 16), matHair);
    hairBack.scale.set(0.88, 0.95, 0.82);
    hairBack.position.set(0, 0.008, -0.032);
    headGroup.add(hairBack);

    const faceRig = { leftEyelid: null, rightEyelid: null, leftBrow: null, rightBrow: null, upperLip: null, lowerLip: null, mouthCavity: null };
    [-1, 1].forEach((s) => {
      const eyeX = s * 0.037, eyeY = 0.015, eyeZ = 0.088;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 14), matEyeWhite);
      sclera.scale.set(1.05, 0.85, 0.75);
      sclera.position.set(eyeX, eyeY, eyeZ);
      headGroup.add(sclera);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 12, 12), matIris);
      iris.position.set(eyeX, eyeY, eyeZ + 0.009);
      headGroup.add(iris);

      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), matSkinShade);
      lid.position.set(eyeX, eyeY + 0.002, eyeZ);
      lid.rotation.x = -Math.PI * 0.42;
      headGroup.add(lid);
      if (s < 0) faceRig.rightEyelid = lid; else faceRig.leftEyelid = lid;

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.007, 0.012), matHair);
      brow.position.set(eyeX, eyeY + 0.028, eyeZ + 0.012);
      headGroup.add(brow);
      if (s < 0) faceRig.rightBrow = brow; else faceRig.leftBrow = brow;
    });

    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.052, 0.095);
    headGroup.add(mouthGroup);

    faceRig.mouthCavity = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.010), matMouthInner);
    faceRig.mouthCavity.position.z = -0.002;
    mouthGroup.add(faceRig.mouthCavity);

    faceRig.upperLip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.0065, 0.012), matLip);
    faceRig.upperLip.position.set(0, 0.0035, 0.003);
    mouthGroup.add(faceRig.upperLip);

    faceRig.lowerLip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.0065, 0.012), matLip);
    faceRig.lowerLip.position.set(0, -0.0035, 0.002);
    mouthGroup.add(faceRig.lowerLip);

    const UPPER_ARM_LEN = 0.285;
    const FOREARM_LEN = 0.265;

    function createArticulatedHand(side) {
      const root = new THREE.Group();
      root.rotation.order = "YXZ";

      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.078, 0.020), matSkin);
      palm.position.set(0, 0.044, 0);
      palm.castShadow = true;
      root.add(palm);

      [-1, 1].forEach((edge) => {
        const sideEdge = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.0095, 0.078, 12), matSkin);
        sideEdge.position.set(edge * 0.032, 0.044, 0);
        sideEdge.castShadow = true;
        root.add(sideEdge);
      });

      const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.068, 12), matSkin);
      knuckleBar.rotation.z = Math.PI / 2;
      knuckleBar.position.set(0, 0.084, 0);
      root.add(knuckleBar);

      const wristBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.023, 0.020, 14), matSkin);
      wristBridge.scale.set(1.1, 1.0, 0.55);
      wristBridge.position.set(0, 0.006, 0);
      root.add(wristBridge);

      const palmPad = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 14), matSkinShade);
      palmPad.scale.set(0.90, 1.35, 0.62);
      palmPad.position.set(side * 0.021, 0.032, 0.008);
      root.add(palmPad);

      const thumbBase = new THREE.Group();
      thumbBase.position.set(side * 0.035, 0.024, 0.009);
      root.add(thumbBase);

      const thumbOpp = new THREE.Group();
      thumbBase.add(thumbOpp);

      const tSeg1Len = 0.031, tSeg2Len = 0.025;
      thumbOpp.add(new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 10), matSkinShade));
      const tMesh1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0092, 0.0102, tSeg1Len, 12), matSkin);
      tMesh1.position.y = tSeg1Len * 0.5;
      tMesh1.castShadow = true;
      thumbOpp.add(tMesh1);

      const thumbDistal = new THREE.Group();
      thumbDistal.position.y = tSeg1Len;
      thumbOpp.add(thumbDistal);
      thumbDistal.add(new THREE.Mesh(new THREE.SphereGeometry(0.0088, 10, 10), matSkinShade));
      const tMesh2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0088, tSeg2Len, 12), matSkin);
      tMesh2.position.y = tSeg2Len * 0.5;
      tMesh2.castShadow = true;
      thumbDistal.add(tMesh2);
      const tTip = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 10, 10), matSkin);
      tTip.position.y = tSeg2Len;
      thumbDistal.add(tTip);
      const tNail = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.010, 0.003), matNail);
      tNail.position.set(0, tSeg2Len * 0.72, -0.0062);
      thumbDistal.add(tNail);

      const fingers = [];
      const fingerSpecs = [
        { name: "index",  x: side * 0.026,  len: [0.035, 0.024, 0.018], r: 0.0083 },
        { name: "middle", x: side * 0.009,  len: [0.039, 0.026, 0.019], r: 0.0086 },
        { name: "ring",   x: side * -0.009, len: [0.036, 0.024, 0.018], r: 0.0081 },
        { name: "pinky",  x: side * -0.027, len: [0.028, 0.019, 0.015], r: 0.0070 },
      ];

      fingerSpecs.forEach((spec, idx) => {
        const mcp = new THREE.Group();
        mcp.position.set(spec.x, 0.086, 0);
        root.add(mcp);
        mcp.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 1.04, 10, 10), matSkinShade));
        const m1 = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.94, spec.r, spec.len[0], 12), matSkin);
        m1.position.y = spec.len[0] * 0.5;
        m1.castShadow = true;
        mcp.add(m1);

        const pip = new THREE.Group();
        pip.position.y = spec.len[0];
        mcp.add(pip);
        pip.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.90, 10, 10), matSkinShade));
        const m2 = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.84, spec.r * 0.92, spec.len[1], 12), matSkin);
        m2.position.y = spec.len[1] * 0.5;
        m2.castShadow = true;
        pip.add(m2);

        const dip = new THREE.Group();
        dip.position.y = spec.len[1];
        pip.add(dip);
        dip.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.80, 10, 10), matSkinShade));
        const m3 = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.68, spec.r * 0.82, spec.len[2], 12), matSkin);
        m3.position.y = spec.len[2] * 0.5;
        m3.castShadow = true;
        dip.add(m3);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.68, 10, 10), matSkin);
        tip.position.y = spec.len[2];
        dip.add(tip);

        const nail = new THREE.Mesh(new THREE.BoxGeometry(spec.r * 1.15, spec.len[2] * 0.50, 0.0028), matNail);
        nail.position.set(0, spec.len[2] * 0.66, -spec.r * 0.72);
        dip.add(nail);
        fingers.push({ idx, mcp, pip, dip });
      });

      return {
        root, thumbBase, thumbOpp, thumbDistal, fingers,
        thumbState: [0.30, 0.35, 0.22],
        fingerState: [[0.18, 0.28, 0.16], [0.24, 0.34, 0.20], [0.30, 0.40, 0.24], [0.36, 0.46, 0.28]],
        spread: 0.08,
      };
    }

    function createArmUnit(side) {
      const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 14), matShirt);
      avatarRoot.add(shoulderJoint);

      const upperArmGroup = new THREE.Group();
      const sleeveMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, UPPER_ARM_LEN * 0.55, 16), matShirt);
      sleeveMesh.position.y = UPPER_ARM_LEN * 0.275;
      sleeveMesh.castShadow = true;
      upperArmGroup.add(sleeveMesh);
      const armSkinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.034, UPPER_ARM_LEN * 0.48, 16), matSkin);
      armSkinMesh.position.y = UPPER_ARM_LEN * 0.76;
      armSkinMesh.castShadow = true;
      upperArmGroup.add(armSkinMesh);
      avatarRoot.add(upperArmGroup);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 14), matSkin);
      avatarRoot.add(elbowJoint);

      const forearmGroup = new THREE.Group();
      const forearmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.025, FOREARM_LEN, 16), matSkin);
      forearmMesh.position.y = FOREARM_LEN * 0.5;
      forearmMesh.castShadow = true;
      forearmGroup.add(forearmMesh);
      avatarRoot.add(forearmGroup);

      const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 14), matSkin);
      avatarRoot.add(wristJoint);

      const handRig = createArticulatedHand(side);
      avatarRoot.add(handRig.root);
      return { side, shoulderJoint, upperArmGroup, elbowJoint, forearmGroup, wristJoint, handRig };
    }

    const rightArm = createArmUnit(-1);
    const leftArm = createArmUnit(1);

    const _tmpDir = new THREE.Vector3();
    const _tmpUp = new THREE.Vector3(0, 1, 0);
    function alignLimb(group, a, b) {
      group.position.copy(a);
      _tmpDir.subVectors(b, a);
      const len = _tmpDir.length();
      if (len > 1e-5) {
        _tmpDir.divideScalar(len);
        group.quaternion.setFromUnitVectors(_tmpUp, _tmpDir);
      }
    }

    const _vST = new THREE.Vector3(), _vPole = new THREE.Vector3(), _vPerp = new THREE.Vector3();
    function solveArmIK(armUnit, shoulderPos, wristTarget) {
      const L1 = UPPER_ARM_LEN, L2 = FOREARM_LEN;
      _vST.subVectors(wristTarget, shoulderPos);
      let d = Math.max(0.09, Math.min(L1 + L2 - 0.008, _vST.length()));
      const dir = _vST.clone().normalize();
      _vPole.set(armUnit.side * 0.42, -0.45, -0.22).normalize();
      _vPerp.copy(_vPole).addScaledVector(dir, -_vPole.dot(dir));
      if (_vPerp.lengthSq() < 1e-4) _vPerp.set(armUnit.side, -1, 0);
      _vPerp.normalize();

      const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      const elbowPos = shoulderPos.clone().addScaledVector(dir, L1 * cosA).addScaledVector(_vPerp, L1 * sinA);
      const clampedWrist = shoulderPos.clone().addScaledVector(dir, d);

      armUnit.shoulderJoint.position.copy(shoulderPos);
      armUnit.elbowJoint.position.copy(elbowPos);
      armUnit.wristJoint.position.copy(clampedWrist);
      alignLimb(armUnit.upperArmGroup, shoulderPos, elbowPos);
      alignLimb(armUnit.forearmGroup, elbowPos, clampedWrist);
      armUnit.handRig.root.position.copy(clampedWrist);
    }

    function applyHandPose(handRig, side, shapeName, dtLerp) {
      const shape = HANDSHAPES[shapeName] || HANDSHAPES.REST;
      for (let i = 0; i < 3; i++) handRig.thumbState[i] += (shape.thumb[i] - handRig.thumbState[i]) * dtLerp;
      for (let f = 0; f < 4; f++) {
        for (let j = 0; j < 3; j++) handRig.fingerState[f][j] += (shape.fingers[f][j] - handRig.fingerState[f][j]) * dtLerp;
      }
      handRig.spread += ((shape.spread || 0) - handRig.spread) * dtLerp;

      const [abduct, opp, bend] = handRig.thumbState;
      handRig.thumbBase.rotation.x = opp * 0.72;
      handRig.thumbBase.rotation.z = -side * (0.14 + abduct * 0.68 - opp * 0.34);
      handRig.thumbOpp.rotation.z = side * (bend * 0.52 + opp * 0.24);
      handRig.thumbDistal.rotation.z = side * bend * 0.88;

      const spreadOffsets = [1.0, 0.28, -0.35, -1.05];
      handRig.fingers.forEach((f, idx) => {
        const [mcpC, pipC, dipC] = handRig.fingerState[idx];
        f.mcp.rotation.x = mcpC * 1.53;
        f.pip.rotation.x = pipC * 1.78;
        f.dip.rotation.x = dipC * 1.26;
        f.mcp.rotation.z = side * handRig.spread * spreadOffsets[idx] * (1.0 - mcpC * 0.65);
      });
    }

    function applyExpressionRig(expr, tNow, mouthing) {
      const bRaise = expr.browRaise || 0, bFurrow = expr.browFurrow || 0;
      const smile = expr.smile || 0, frown = expr.frown || 0;
      const open = Math.min(0.85, (expr.mouthOpen || 0) + (mouthing ? mouthing.open : 0));
      const widthMod = mouthing ? mouthing.width : 0;

      const browY = 0.043 + bRaise * 0.011 - bFurrow * 0.008;
      faceRig.leftBrow.position.y = browY;
      faceRig.rightBrow.position.y = browY;
      faceRig.leftBrow.rotation.z = -bFurrow * 0.24 + bRaise * 0.10;
      faceRig.rightBrow.rotation.z = bFurrow * 0.24 - bRaise * 0.10;

      const mouthW = Math.max(0.70, 1.0 + smile * 0.24 - open * 0.14 + widthMod);
      faceRig.upperLip.scale.x = mouthW;
      faceRig.lowerLip.scale.x = mouthW;
      faceRig.upperLip.position.y = 0.0035 + open * 0.0065 + smile * 0.002 - frown * 0.002;
      faceRig.lowerLip.position.y = -0.0035 - open * 0.0085 - smile * 0.002 + frown * 0.002;
      faceRig.mouthCavity.scale.y = Math.max(0.2, 0.4 + open * 3.0);
      faceRig.mouthCavity.scale.x = mouthW * 0.85;

      blinkTimer += 0.016;
      let blinkAmt = 0;
      if (blinkTimer > nextBlinkAt) {
        const p = (blinkTimer - nextBlinkAt) / 0.15;
        if (p < 1.0) blinkAmt = Math.sin(p * Math.PI);
        else { blinkTimer = 0; nextBlinkAt = 2.6 + Math.random() * 3.0; }
      }
      const lidClose = -Math.PI * 0.42 + blinkAmt * 0.85 + bFurrow * 0.10;
      lastBlinkAmt = blinkAmt;
      faceRig.leftEyelid.rotation.x = lidClose;
      faceRig.rightEyelid.rotation.x = lidClose;

      const nodWave = (expr.headNod || 0) * Math.sin(tNow * 6.0) * 0.14;
      const shakeWave = (expr.headShake || 0) * Math.sin(tNow * 7.5) * 0.22;
      headGroup.rotation.x = 0.03 + nodWave + (expr.headTilt || 0) * 0.18;
      headGroup.rotation.y = shakeWave;
      headGroup.rotation.z = (expr.headTilt || 0) * 0.16;
    }

    function applyDynamicMotion(motion, phase, rPos, lPos, rRot, lRot) {
      const env = Math.pow(Math.sin(Math.min(1.0, Math.max(0.0, phase)) * Math.PI), 0.55);
      const s2 = Math.sin(phase * Math.PI * 4) * env;
      const c2 = (Math.cos(phase * Math.PI * 4) - 1.0) * 0.5 * env;
      const tap = Math.abs(Math.sin(phase * Math.PI * 4)) * env;
      const ease = phase < 0.5 ? 2 * phase * phase : 1 - Math.pow(-2 * phase + 2, 2) / 2;

      switch (motion) {
        case "wave_r": rRot[2] += s2 * 0.38; rPos[0] += s2 * 0.032; break;
        case "bow_slight": torsoGroup.rotation.x = Math.sin(phase * Math.PI) * 0.09; break;
        case "outward_chin": rPos[2] += ease * 0.13; rPos[1] -= ease * 0.06; break;
        case "circle_chest_r":
        case "circle_r": rPos[0] += s2 * 0.042; rPos[1] += c2 * 0.065; break;
        case "circle_both": rPos[0] += s2 * 0.045; rPos[1] += c2 * 0.065; lPos[0] -= s2 * 0.045; lPos[1] += c2 * 0.065; break;
        case "nod_wrist_r": rRot[0] += tap * 0.48; break;
        case "shake_r": rRot[1] += s2 * 0.40; rPos[0] += s2 * 0.035; break;
        case "shake_both": rRot[2] += s2 * 0.34; lRot[2] -= s2 * 0.34; break;
        case "tap_chest_r": case "tap_chin_r": case "tap_mouth_r": case "tap_forehead_r": case "tap_ear_r":
          rPos[2] -= tap * 0.036; break;
        case "tap_hands": case "clap_twice":
          rPos[0] += tap * 0.026; lPos[0] -= tap * 0.026; break;
        case "tap_wrist": rPos[1] -= tap * 0.032; break;
        case "forward_r": case "pull_out_r": rPos[2] += ease * 0.10; break;
        case "forward_both": rPos[2] += ease * 0.10; lPos[2] += ease * 0.10; break;
        case "pull_in_both": rPos[2] -= ease * 0.09; lPos[2] -= ease * 0.09; break;
        case "pull_out_both": rPos[2] += ease * 0.09; lPos[2] += ease * 0.09; break;
        case "sweep_out_r": rPos[0] -= ease * 0.12; break;
        case "sweep_out_both": rPos[0] -= ease * 0.10; lPos[0] += ease * 0.10; break;
        case "sweep_in": rPos[0] += ease * 0.10; lPos[0] -= ease * 0.10; break;
        case "brush_up_both": rPos[1] += tap * 0.06; lPos[1] += tap * 0.06; break;
        case "drop_both": rPos[1] -= ease * 0.11; lPos[1] -= ease * 0.11; break;
        case "lift_r": rPos[1] += ease * 0.09; break;
        case "lift_both": rPos[1] += ease * 0.08; lPos[1] += ease * 0.08; break;
        case "meet_center": rPos[0] += Math.sin(phase * Math.PI) * 0.028; lPos[0] -= Math.sin(phase * Math.PI) * 0.028; break;
        case "flick_temple_r": rPos[1] += ease * 0.05; rPos[2] += ease * 0.05; break;
        case "pat_down_r": rPos[1] -= tap * 0.04; break;
        case "pat_down_both": rPos[1] -= tap * 0.04; lPos[1] -= tap * 0.04; break;
        case "wiggle_both": rRot[0] += s2 * 0.18; lRot[0] -= s2 * 0.18; break;
        default: break;
      }
    }

    function renderGlossStrip(timeline, activeIdx) {
      const strip = document.getElementById("gloss-strip");
      if (!timeline || timeline.length === 0) {
        strip.innerHTML = "";
        return;
      }
      strip.innerHTML = timeline.map((item, i) => {
        const cls = ["gloss-pill", item.type === "fingerspell" ? "fs" : "", i === activeIdx ? "active" : ""].join(" ");
        const label = item.type === "fingerspell" && item.char ? `${item.char}` : item.gloss;
        return `<span class="${cls}" title="${item.type}">${label}</span>`;
      }).join("");
    }

    function enqueueTranslation(translation) {
      if (!translation || !translation.timeline) return;
      lastTranslation = translation;
      document.getElementById("transcript-box").textContent = translation.english || "";
      renderGlossStrip(translation.timeline, -1);
      if (translation.timeline.length === 0) return;

      activeTimeline = translation.timeline;
      signQueue = translation.timeline.map((item, idx) => ({ item, idx }));
      currentStep = null;
      stepElapsed = 0;
      isPaused = false;
      document.getElementById("btn-pause").textContent = "Pause";
    }

    function startNextStep() {
      if (signQueue.length === 0) {
        currentStep = null;
        targetPose = clonePose(REST_POSE);
        targetExpr = Object.assign({}, EXPRESSIONS.NEUTRAL);
        document.getElementById("sign-now").textContent = "READY";
        document.getElementById("expr-badge").textContent = "NEUTRAL";
        document.getElementById("status-dot").className = "dot";
        document.getElementById("status-text").textContent = "Ready";
        document.getElementById("queue-count").textContent = "0 queued";
        renderGlossStrip(activeTimeline, -1);
        return;
      }

      currentStep = signQueue.shift();
      stepElapsed = 0;
      const item = currentStep.item;
      const poseSrc = LEXICON[item.poseKey] || FINGERSPELLING[item.poseKey] || REST_POSE;
      targetPose = clonePose(poseSrc);
      targetPose.duration = item.duration || poseSrc.duration || 0.75;

      const exprName = item.expression || poseSrc.expression || "NEUTRAL";
      targetExpr = Object.assign({}, EXPRESSIONS[exprName] || EXPRESSIONS.NEUTRAL);

      document.getElementById("sign-now").textContent = item.label;
      document.getElementById("expr-badge").textContent = exprName;
      document.getElementById("status-dot").className = "dot signing";
      document.getElementById("status-text").textContent = "Signing";
      document.getElementById("queue-count").textContent = `${signQueue.length} queued`;
      renderGlossStrip(activeTimeline, currentStep.idx);
    }

    const clock = new THREE.Clock();
    const curRPos = new THREE.Vector3(...REST_POSE.rPos);
    const curLPos = new THREE.Vector3(...REST_POSE.lPos);
    const _tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
    const curRQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...REST_POSE.rRot, "YXZ"));
    const curLQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...REST_POSE.lRot, "YXZ"));
    const targetRQuat = new THREE.Quaternion();
    const targetLQuat = new THREE.Quaternion();

    const handPipCam = new THREE.PerspectiveCamera(34, 176 / 130, 0.1, 15);
    const pipLookTarget = new THREE.Vector3(0, 1.26, 0.28);

    function createTrailRibbon(hexColor) {
      const count = 28;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const c = new THREE.Color(hexColor);
      for (let i = 0; i < count; i++) {
        const fade = i / (count - 1);
        colors[i * 3] = c.r * fade; colors[i * 3 + 1] = c.g * fade; colors[i * 3 + 2] = c.b * fade;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
      line.frustumCulled = false;
      scene.add(line);
      return { count, positions, geo, line, initialized: false };
    }
    const rTrail = createTrailRibbon(0x38bdf8);
    const lTrail = createTrailRibbon(0xa78bfa);

    function updateTrail(trail, vecPos, visible) {
      trail.line.visible = visible && showMotionTrails;
      if (!trail.initialized) {
        for (let i = 0; i < trail.count; i++) {
          trail.positions[i * 3] = vecPos.x; trail.positions[i * 3 + 1] = vecPos.y; trail.positions[i * 3 + 2] = vecPos.z;
        }
        trail.initialized = true;
      } else {
        for (let i = 0; i < trail.count - 1; i++) {
          trail.positions[i * 3] = trail.positions[(i + 1) * 3];
          trail.positions[i * 3 + 1] = trail.positions[(i + 1) * 3 + 1];
          trail.positions[i * 3 + 2] = trail.positions[(i + 1) * 3 + 2];
        }
        const last = (trail.count - 1) * 3;
        trail.positions[last] = vecPos.x; trail.positions[last + 1] = vecPos.y; trail.positions[last + 2] = vecPos.z;
      }
      trail.geo.attributes.position.needsUpdate = true;
    }

    function computeMouthingViseme(step, phase) {
      if (!step || !step.item) return { open: 0, width: 0 };
      const word = (step.item.gloss || "").toUpperCase();
      const idx = Math.min(word.length - 1, Math.floor(phase * word.length));
      const ch = word[idx] || "";
      const env = Math.sin(Math.min(1, phase) * Math.PI);
      const pulse = Math.abs(Math.sin(phase * Math.PI * Math.max(2, Math.min(5, word.length * 0.6))));
      if ("AO".includes(ch)) return { open: 0.34 * env * pulse, width: -0.06 * env };
      if ("EI".includes(ch)) return { open: 0.20 * env * pulse, width: 0.16 * env };
      if ("U".includes(ch)) return { open: 0.18 * env * pulse, width: -0.14 * env };
      if ("BMP".includes(ch)) return { open: 0.02, width: -0.04 };
      return { open: 0.16 * env * pulse, width: 0.04 * env };
    }

    let liveMirrorActive = false;
    let mirrorRPos = null, mirrorLPos = null, mirrorRCurls = null, mirrorLCurls = null;
    global.applyWebcamMirrorPose = function (hands) {
      liveMirrorActive = true;
      webcamMirrorTimeout = performance.now() + 900;
      hands.forEach((h, i) => {
        const isRightOnAvatar = h.label === "Right" || (hands.length === 1 && i === 0);
        const ax = (0.5 - h.palmCenter.x) * 0.72;
        const ay = 1.62 - h.palmCenter.y * 0.65;
        if (isRightOnAvatar) {
          mirrorRPos = [Math.max(-0.42, Math.min(0.18, ax)), Math.max(0.95, Math.min(1.66, ay)), 0.32];
          mirrorRCurls = h.curls;
        } else {
          mirrorLPos = [Math.max(-0.18, Math.min(0.42, ax)), Math.max(0.95, Math.min(1.66, ay)), 0.32];
          mirrorLCurls = h.curls;
        }
      });
    };

    function applyMirroredCurls(handRig, side, curls, blend) {
      if (!curls) return;
      const tOpen = curls[0] < 0.3 ? 0.9 : 0.2;
      handRig.thumbState[0] += (tOpen - handRig.thumbState[0]) * blend;
      handRig.thumbState[1] += ((1 - tOpen) * 0.85 - handRig.thumbState[1]) * blend;
      handRig.thumbState[2] += (curls[0] * 0.75 - handRig.thumbState[2]) * blend;
      handRig.thumbBase.rotation.x = handRig.thumbState[1] * 0.72;
      handRig.thumbBase.rotation.z = -side * (0.14 + handRig.thumbState[0] * 0.68 - handRig.thumbState[1] * 0.34);
      handRig.thumbOpp.rotation.z = side * (handRig.thumbState[2] * 0.52 + handRig.thumbState[1] * 0.24);
      handRig.thumbDistal.rotation.z = side * handRig.thumbState[2] * 0.88;
      handRig.fingers.forEach((f, idx) => {
        const c = curls[idx + 1] || 0;
        for (let j = 0; j < 3; j++) handRig.fingerState[idx][j] += (c - handRig.fingerState[idx][j]) * blend;
        f.mcp.rotation.x = handRig.fingerState[idx][0] * 1.53;
        f.pip.rotation.x = handRig.fingerState[idx][1] * 1.78;
        f.dip.rotation.x = handRig.fingerState[idx][2] * 1.26;
      });
    }

    const glbDriver = typeof global.createGLBAvatarDriver === "function"
      ? global.createGLBAvatarDriver(THREE, scene, renderer)
      : null;

    function syncAvatarModeUI(statusMsg) {
      const topBtn = document.getElementById("btn-avatar-mode");
      const btnClassic = document.getElementById("btn-mode-classic");
      const btnRealistic = document.getElementById("btn-mode-realistic");
      const modeStatus = document.getElementById("avatar-mode-status");
      const usingRealistic = avatarMode === "realistic";

      if (topBtn) {
        topBtn.classList.toggle("active", usingRealistic);
        topBtn.textContent = isLoadingGLB ? "Loading 3D..." : (usingRealistic ? "Realistic 3D" : "Classic 3D");
      }
      if (btnClassic) btnClassic.classList.toggle("active", !usingRealistic);
      if (btnRealistic) btnRealistic.classList.toggle("active", usingRealistic);
      if (modeStatus && statusMsg !== undefined) modeStatus.textContent = statusMsg;
    }

    function applyAvatarVisibility() {
      const showGLB = Boolean(avatarMode === "realistic" && glbDriver && glbDriver.isReady());
      avatarRoot.visible = !showGLB;
      grid.visible = !showGLB;
      floor.visible = !showGLB;
      if (glbDriver) glbDriver.setVisible(showGLB);
      renderer.outputEncoding = showGLB ? THREE.sRGBEncoding : THREE.LinearEncoding;
      renderer.toneMapping = showGLB ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      renderer.toneMappingExposure = showGLB ? 1.08 : 1.0;
    }

    async function setAvatarMode(mode) {
      const target = mode === "realistic" ? "realistic" : "classic";
      avatarMode = target;
      try { localStorage.setItem("vaanisign_avatar_mode", target); } catch (_) {}

      if (target === "realistic" && glbDriver && !glbDriver.isReady()) {
        isLoadingGLB = true;
        syncAvatarModeUI("Loading realistic 3D humanoid (~3 MB)...");
        try {
          await glbDriver.load((p) => {
            syncAvatarModeUI(`Loading realistic 3D humanoid (${Math.round(p * 100)}%)...`);
          });
          isLoadingGLB = false;
          applyAvatarVisibility();
          syncAvatarModeUI("Realistic 3D Avatar active (MPFB CC0 + ARKit NMMs).");
        } catch (err) {
          isLoadingGLB = false;
          avatarMode = "classic";
          try { localStorage.setItem("vaanisign_avatar_mode", "classic"); } catch (_) {}
          applyAvatarVisibility();
          syncAvatarModeUI("Realistic 3D unavailable (" + err.message + ") — using Classic 3D.");
        }
        return avatarMode;
      }

      isLoadingGLB = false;
      applyAvatarVisibility();
      syncAvatarModeUI(
        target === "realistic"
          ? "Realistic 3D Avatar active (MPFB CC0 + ARKit NMMs)."
          : "Classic 3D Avatar active (instant geometric rig)."
      );
      return avatarMode;
    }

    function toggleAvatarMode() {
      return setAvatarMode(avatarMode === "realistic" ? "classic" : "realistic");
    }

    if (avatarMode === "realistic") {
      setAvatarMode("realistic");
    } else {
      syncAvatarModeUI("Classic 3D Avatar active (switch anytime).");
    }

    function animate() {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      idleTime += dt;
      if (liveMirrorActive && performance.now() > webcamMirrorTimeout) liveMirrorActive = false;

      camState.theta += (camState.goalTheta - camState.theta) * 0.12;
      camState.phi += (camState.goalPhi - camState.phi) * 0.12;
      camState.radius += (camState.goalRadius - camState.radius) * 0.12;
      camState.target.lerp(camState.goalTarget, 0.12);
      camera.position.set(
        camState.target.x + camState.radius * Math.sin(camState.phi) * Math.sin(camState.theta),
        camState.target.y + camState.radius * Math.cos(camState.phi),
        camState.target.z + camState.radius * Math.sin(camState.phi) * Math.cos(camState.theta)
      );
      camera.lookAt(camState.target);

      torsoGroup.position.y = Math.sin(idleTime * 2.0) * 0.004;
      torsoGroup.rotation.x *= 0.90;

      if (!isPaused && !liveMirrorActive) {
        if (!currentStep && signQueue.length > 0) startNextStep();
        if (currentStep) {
          stepElapsed += dt * playbackSpeed;
          if (stepElapsed / targetPose.duration >= 1.0) startNextStep();
        }
      }

      const phase = currentStep ? Math.min(1.0, stepElapsed / targetPose.duration) : 0;
      const rTarget = liveMirrorActive && mirrorRPos ? mirrorRPos.slice() : targetPose.rPos.slice();
      const lTarget = liveMirrorActive && mirrorLPos ? mirrorLPos.slice() : targetPose.lPos.slice();
      const rRotTarget = liveMirrorActive ? [0.15, 0.20, 0.0] : targetPose.rRot.slice();
      const lRotTarget = liveMirrorActive ? [0.15, -0.20, 0.0] : targetPose.lRot.slice();
      if (currentStep && !liveMirrorActive) {
        applyDynamicMotion(targetPose.motion, phase, rTarget, lTarget, rRotTarget, lRotTarget);
      }

      const blendRate = 1.0 - Math.exp(-13.5 * dt * Math.max(0.7, playbackSpeed));
      curRPos.lerp(new THREE.Vector3(...rTarget), blendRate);
      curLPos.lerp(new THREE.Vector3(...lTarget), blendRate);
      _tmpEuler.set(rRotTarget[0], rRotTarget[1], rRotTarget[2], "YXZ");
      targetRQuat.setFromEuler(_tmpEuler);
      curRQuat.slerp(targetRQuat, blendRate);
      _tmpEuler.set(lRotTarget[0], lRotTarget[1], lRotTarget[2], "YXZ");
      targetLQuat.setFromEuler(_tmpEuler);
      curLQuat.slerp(targetLQuat, blendRate);

      const bodyYOffset = torsoGroup.position.y;
      const rLift = Math.max(0, (curRPos.y - 1.36) * 0.14);
      const lLift = Math.max(0, (curLPos.y - 1.36) * 0.14);
      const rFwd = Math.max(0, (curRPos.z - 0.25) * 0.12);
      const lFwd = Math.max(0, (curLPos.z - 0.25) * 0.12);
      solveArmIK(rightArm, new THREE.Vector3(-0.21, 1.38 + bodyYOffset + rLift, rFwd), curRPos);
      solveArmIK(leftArm, new THREE.Vector3(0.21, 1.38 + bodyYOffset + lLift, lFwd), curLPos);

      rightArm.handRig.root.quaternion.copy(curRQuat);
      leftArm.handRig.root.quaternion.copy(curLQuat);
      if (liveMirrorActive) {
        if (mirrorRCurls) applyMirroredCurls(rightArm.handRig, -1, mirrorRCurls, blendRate);
        if (mirrorLCurls) applyMirroredCurls(leftArm.handRig, 1, mirrorLCurls, blendRate);
      } else {
        applyHandPose(rightArm.handRig, -1, targetPose.rHand, blendRate);
        applyHandPose(leftArm.handRig, 1, targetPose.lHand, blendRate);
      }

      for (const k of Object.keys(currentExpr)) {
        currentExpr[k] += ((targetExpr[k] || 0) - currentExpr[k]) * Math.min(1, dt * 8.0);
      }
      const mouthing = currentStep ? computeMouthingViseme(currentStep, phase) : { open: 0, width: 0 };
      applyExpressionRig(currentExpr, idleTime, mouthing);

      let rTipWorld = new THREE.Vector3(0, 0.14, 0).applyQuaternion(curRQuat).add(curRPos);
      let lTipWorld = new THREE.Vector3(0, 0.14, 0).applyQuaternion(curLQuat).add(curLPos);

      if (avatarMode === "realistic" && glbDriver && glbDriver.isReady()) {
        const glbTips = glbDriver.update({
          curRPos,
          curLPos,
          curRQuat,
          curLQuat,
          rHandRig: rightArm.handRig,
          lHandRig: leftArm.handRig,
          currentExpr,
          mouthing,
          blinkAmt: lastBlinkAmt,
          idleTime,
          torsoRotX: torsoGroup.rotation.x,
        });
        if (glbTips) {
          rTipWorld = glbTips.rTipWorld;
          lTipWorld = glbTips.lTipWorld;
        }
      }

      updateTrail(rTrail, rTipWorld, Boolean(currentStep || liveMirrorActive));
      updateTrail(lTrail, lTipWorld, Boolean((currentStep && targetPose.lHand !== "REST") || (liveMirrorActive && mirrorLPos)));

      const activeMid = curRPos.clone();
      if (targetPose.lHand !== "REST" || (liveMirrorActive && mirrorLPos)) activeMid.add(curLPos).multiplyScalar(0.5);
      else activeMid.x *= 0.65;
      activeMid.y = Math.max(1.06, Math.min(1.62, activeMid.y + 0.05));
      pipLookTarget.lerp(activeMid, 0.10);
      handPipCam.position.set(pipLookTarget.x + 0.06, pipLookTarget.y + 0.06, pipLookTarget.z + 0.56);
      handPipCam.lookAt(pipLookTarget);

      const w = host.clientWidth, h = Math.max(1, host.clientHeight);
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, w, h);
      renderer.setScissorTest(true);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);

      const studioOpen = document.getElementById("studio-drawer").classList.contains("open");
      if (showPipLens && !studioOpen && w >= 420 && h >= 300) {
        const pw = 176, ph = 130;
        const px = w - pw - 16, py = h - ph - 62;
        renderer.setViewport(px, py, pw, ph);
        renderer.setScissor(px, py, pw, ph);
        renderer.setClearColor(0x0b1324, 0.96);
        renderer.clear();
        renderer.render(scene, handPipCam);
      }
      renderer.setScissorTest(false);
    }
    animate();

    new ResizeObserver(() => {
      const w = host.clientWidth, h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }).observe(host);

    return {
      enqueueTranslation,
      setCameraPreset,
      setAvatarMode,
      toggleAvatarMode,
      getAvatarMode: () => avatarMode,
      setPlaybackSpeed: (v) => { playbackSpeed = parseFloat(v) || 1.0; },
      togglePause: () => {
        isPaused = !isPaused;
        document.getElementById("btn-pause").textContent = isPaused ? "Resume" : "Pause";
      },
      replayLast: () => { if (lastTranslation) enqueueTranslation(lastTranslation); },
      clearQueue: () => {
        signQueue = []; currentStep = null; activeTimeline = [];
        targetPose = clonePose(REST_POSE);
        targetExpr = Object.assign({}, EXPRESSIONS.NEUTRAL);
        document.getElementById("sign-now").textContent = "READY";
        document.getElementById("queue-count").textContent = "0 queued";
        renderGlossStrip([], -1);
      },
      togglePipLens: () => {
        showPipLens = !showPipLens;
        document.getElementById("btn-pip").classList.toggle("active", showPipLens);
        document.getElementById("pip-frame").style.display = showPipLens ? "block" : "none";
      },
      toggleMotionTrails: () => {
        showMotionTrails = !showMotionTrails;
        document.getElementById("btn-trails").classList.toggle("active", showMotionTrails);
      },
      isPipVisible: () => showPipLens,
    };
  }

  global.initAvatarEngine = initAvatarEngine;
})(window);
