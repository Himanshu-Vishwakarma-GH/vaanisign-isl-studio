/**
 * VaaniSign — Realistic PBR 3D Indian Sign Language (ISL) Humanoid Avatar Engine.
 * Features:
 *   - ACESFilmicToneMapping + PMREM RoomEnvironment studio reflections
 *   - Procedural PBR skin, iris, hair, and woven fabric textures
 *   - Vertex-sculpted anatomical face (eye sockets, cheekbones, jawline, curved lips, nose bridge)
 *   - Anatomical LatheGeometry tapered limbs & beveled ExtrudeGeometry palm + 30+ DOF fingers
 *   - 2-Bone Analytical Arm IK, YXZ Quaternion slerp, PiP Hand Zoom, Motion Trails & Lip-Sync
 */
(function (global) {
  function makeSkinTextures() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#d89a74");
    grad.addColorStop(0.5, "#cf8f68");
    grad.addColorStop(1, "#c4825c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,220,195,0.035)" : "rgba(130,65,40,0.035)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;

    const b = document.createElement("canvas");
    b.width = 256; b.height = 256;
    const bctx = b.getContext("2d");
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4000; i++) {
      const v = 115 + Math.floor(Math.random() * 26);
      bctx.fillStyle = `rgb(${v},${v},${v})`;
      bctx.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
    }
    const bumpMap = new THREE.CanvasTexture(b);
    return { map, bumpMap };
  }

  function makeIrisTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    const cx = 128, cy = 128;
    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 120);
    grad.addColorStop(0.0, "#090605");
    grad.addColorStop(0.28, "#090605");
    grad.addColorStop(0.32, "#59371e");
    grad.addColorStop(0.75, "#3d2312");
    grad.addColorStop(0.92, "#1a0f08");
    grad.addColorStop(1.0, "#100a06");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = "rgba(185, 125, 75, 0.22)";
    ctx.lineWidth = 1.3;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 36) {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38);
      ctx.lineTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeFabricTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1f324d";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.06)";
      ctx.fillRect(0, y, 128, 1);
    }
    for (let x = 0; x < 128; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.05)";
      ctx.fillRect(x, 0, 1, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSculptedHeadGeometry() {
    const geo = new THREE.SphereGeometry(0.108, 48, 40);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Elongate cranium slightly vertically & depth-wise
      x *= 0.87;
      y *= 1.12;
      z *= 0.96;

      // Taper jaw & lower cheeks cleanly toward chin
      if (y < -0.015) {
        const jawFactor = Math.min(1.0, (-0.015 - y) / 0.105);
        x *= 1.0 - jawFactor * 0.34;
        if (z > 0.02) z += jawFactor * 0.010 * Math.max(0, 1 - Math.abs(x) * 16);
      }

      // Subtle cheekbone prominence
      if (y > -0.035 && y < 0.015 && z > 0.04) {
        const cheek = Math.exp(-Math.pow((Math.abs(x) - 0.046) / 0.022, 2)) * Math.exp(-Math.pow((y + 0.012) / 0.022, 2));
        z += cheek * 0.008;
      }

      // Gentle orbital eye sockets
      if (y > -0.008 && y < 0.034 && z > 0.055) {
        const socket = Math.exp(-Math.pow((Math.abs(x) - 0.034) / 0.018, 2)) * Math.exp(-Math.pow((y - 0.012) / 0.015, 2));
        z -= socket * 0.014;
      }

      // Brow ridge
      if (y >= 0.024 && y < 0.048 && z > 0.055) {
        const brow = Math.exp(-Math.pow((y - 0.034) / 0.010, 2)) * Math.max(0, 1 - Math.abs(x) * 12);
        z += brow * 0.007;
      }

      // Narrow temples slightly
      if (y > 0.01 && y < 0.055 && Math.abs(x) > 0.070 && z > -0.01) {
        x *= 0.95;
      }

      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function createAnatomicalLathe(profile, segs) {
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(pts, segs || 22);
  }

  function createSculptedPalmGeometry(side) {
    // Organic trapezoid palm: narrow wrist (y=0.004) to angled knuckle ridge (y=0.084)
    const shape = new THREE.Shape();
    const tX = side * 0.033;
    const pX = -side * 0.031;
    const wT = side * 0.024;
    const wP = -side * 0.023;
    shape.moveTo(wP, 0.006);
    shape.quadraticCurveTo(0, 0.002, wT, 0.006);
    shape.quadraticCurveTo(side * 0.036, 0.038, tX, 0.083);
    shape.quadraticCurveTo(side * 0.008, 0.089, pX, 0.079);
    shape.quadraticCurveTo(-side * 0.032, 0.042, wP, 0.006);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.011,
      bevelEnabled: true,
      bevelThickness: 0.0065,
      bevelSize: 0.0045,
      bevelSegments: 5,
      curveSegments: 14,
    });
    geo.translate(0, 0, -0.0055);
    geo.computeVertexNormals();
    return geo;
  }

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
    let idleTime = 0;

    function clonePose(p) {
      return {
        rPos: p.rPos.slice(), lPos: p.lPos.slice(),
        rRot: p.rRot.slice(), lRot: p.lRot.slice(),
        rHand: p.rHand || "REST", lHand: p.lHand || "REST",
        motion: p.motion || "hold", duration: p.duration || 0.75,
        expression: p.expression || "NEUTRAL",
      };
    }

    const host = document.getElementById("canvas-host");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 30);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.autoClear = false;
    host.appendChild(renderer.domElement);

    if (THREE.RoomEnvironment) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }

    scene.add(new THREE.AmbientLight(0xdbeafe, 0.34));
    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.05);
    keyLight.position.set(1.5, 2.7, 2.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.44);
    fillLight.position.set(-2.1, 1.8, 1.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.62);
    rimLight.position.set(-0.2, 2.3, -2.2);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.85, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(4.0, 16, 0x1e293b, 0x111827);
    grid.position.y = 0.002;
    scene.add(grid);

    const camState = {
      theta: 0.0, phi: 1.46, radius: 1.22, target: new THREE.Vector3(0, 1.38, 0.08),
      goalTheta: 0.0, goalPhi: 1.46, goalRadius: 1.22, goalTarget: new THREE.Vector3(0, 1.38, 0.08),
      dragging: false, lastX: 0, lastY: 0,
    };

    function setCameraPreset(name, btnEl) {
      document.querySelectorAll(".cam-btn").forEach((b) => b.classList.remove("active"));
      if (btnEl) btnEl.classList.add("active");
      if (name === "front") {
        camState.goalTheta = 0.0; camState.goalPhi = 1.46; camState.goalRadius = 1.22; camState.goalTarget.set(0, 1.38, 0.08);
      } else if (name === "hands") {
        camState.goalTheta = 0.10; camState.goalPhi = 1.42; camState.goalRadius = 0.76; camState.goalTarget.set(0, 1.26, 0.26);
      } else if (name === "face") {
        camState.goalTheta = 0.0; camState.goalPhi = 1.48; camState.goalRadius = 0.58; camState.goalTarget.set(0, 1.58, 0.12);
      } else if (name === "angle") {
        camState.goalTheta = 0.55; camState.goalPhi = 1.40; camState.goalRadius = 1.30; camState.goalTarget.set(0, 1.38, 0.10);
      }
    }

    renderer.domElement.addEventListener("pointerdown", (e) => {
      camState.dragging = true; camState.lastX = e.clientX; camState.lastY = e.clientY;
    });
    window.addEventListener("pointerup", () => { camState.dragging = false; });
    window.addEventListener("pointermove", (e) => {
      if (!camState.dragging) return;
      const dx = e.clientX - camState.lastX, dy = e.clientY - camState.lastY;
      camState.lastX = e.clientX; camState.lastY = e.clientY;
      camState.goalTheta -= dx * 0.008;
      camState.goalPhi = Math.max(0.65, Math.min(2.15, camState.goalPhi - dy * 0.007));
    });
    renderer.domElement.addEventListener("wheel", (e) => {
      e.preventDefault();
      camState.goalRadius = Math.max(0.45, Math.min(2.8, camState.goalRadius + e.deltaY * 0.0012));
    }, { passive: false });

    // === PBR MATERIALS ===
    const skinTex = makeSkinTextures();
    const irisTex = makeIrisTexture();
    const fabricTex = makeFabricTexture();

    const matSkin = new THREE.MeshPhysicalMaterial({
      map: skinTex.map,
      bumpMap: skinTex.bumpMap,
      bumpScale: 0.0009,
      roughness: 0.52,
      metalness: 0.01,
      clearcoat: 0.07,
      clearcoatRoughness: 0.65,
      sheen: 0.28,
      sheenColor: new THREE.Color(0xffb49a),
    });
    const matSkinShade = new THREE.MeshPhysicalMaterial({
      color: 0xc17f59,
      bumpMap: skinTex.bumpMap,
      bumpScale: 0.0008,
      roughness: 0.56,
      metalness: 0.01,
    });
    const matNail = new THREE.MeshPhysicalMaterial({
      color: 0xf4d8cb,
      roughness: 0.25,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
    });
    const matJacket = new THREE.MeshPhysicalMaterial({
      map: fabricTex,
      bumpMap: fabricTex,
      bumpScale: 0.0025,
      roughness: 0.78,
      metalness: 0.04,
      sheen: 0.45,
      sheenColor: new THREE.Color(0x64748b),
    });
    const matInnerShirt = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
    const matButton = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.7 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const matHair = new THREE.MeshPhysicalMaterial({
      color: 0x181311,
      roughness: 0.56,
      metalness: 0.05,
      sheen: 0.35,
      sheenColor: new THREE.Color(0x44352c),
    });
    const matEyeWhite = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.14, clearcoat: 0.5 });
    const matIris = new THREE.MeshStandardMaterial({ map: irisTex, roughness: 0.25 });
    const matCornea = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
      roughness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    const matLip = new THREE.MeshPhysicalMaterial({ color: 0xa6534d, roughness: 0.38, clearcoat: 0.18 });
    const matMouthInner = new THREE.MeshStandardMaterial({ color: 0x2a0b0d, roughness: 0.92 });
    const matTeeth = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28 });

    const avatarRoot = new THREE.Group();
    scene.add(avatarRoot);

    // Lower body
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.90, 0);
    avatarRoot.add(pelvis);

    [-1, 1].forEach((side) => {
      const thigh = new THREE.Mesh(createAnatomicalLathe([[0.068, -0.44], [0.080, -0.22], [0.092, 0.0]], 20), matPants);
      thigh.position.x = side * 0.098;
      thigh.castShadow = true;
      pelvis.add(thigh);
      const shin = new THREE.Mesh(createAnatomicalLathe([[0.048, -0.88], [0.064, -0.62], [0.066, -0.44]], 20), matPants);
      shin.position.x = side * 0.098;
      shin.castShadow = true;
      pelvis.add(shin);
    });
    const hipMesh = new THREE.Mesh(new THREE.SphereGeometry(0.142, 22, 18), matPants);
    hipMesh.scale.set(1.16, 0.72, 0.80);
    pelvis.add(hipMesh);

    // Sculpted Torso (Tailored Nehru-collar jacket)
    const torsoGroup = new THREE.Group();
    pelvis.add(torsoGroup);

    const torsoLathe = createAnatomicalLathe([
      [0.145, 0.00], [0.138, 0.12], [0.155, 0.25], [0.182, 0.39], [0.184, 0.47], [0.082, 0.51]
    ], 28);
    const torsoMesh = new THREE.Mesh(torsoLathe, matJacket);
    torsoMesh.scale.set(1.12, 1.0, 0.72);
    torsoMesh.castShadow = true;
    torsoGroup.add(torsoMesh);

    // Shoulder caps & Mandarin collar + placket
    const shoulderYoke = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.39, 18), matJacket);
    shoulderYoke.rotation.z = Math.PI / 2;
    shoulderYoke.position.set(0, 0.465, 0.0);
    shoulderYoke.scale.set(1.0, 1.0, 0.88);
    torsoGroup.add(shoulderYoke);

    const mandarinCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.072, 0.042, 24, 1, true), matJacket);
    mandarinCollar.position.set(0, 0.515, 0.006);
    torsoGroup.add(mandarinCollar);

    const innerCrew = new THREE.Mesh(new THREE.TorusGeometry(0.060, 0.011, 10, 24), matInnerShirt);
    innerCrew.rotation.x = Math.PI / 2 + 0.15;
    innerCrew.position.set(0, 0.512, 0.012);
    torsoGroup.add(innerCrew);

    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.26, 0.012), matJacket);
    placket.position.set(0, 0.36, 0.130);
    placket.rotation.x = -0.09;
    torsoGroup.add(placket);

    [0.44, 0.37, 0.30].forEach((by, bi) => {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 12), matButton);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0, by, 0.135 - bi * 0.004);
      torsoGroup.add(btn);
    });

    // Anatomical Neck (trapezius flare at base)
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0, 0.505, 0.008);
    torsoGroup.add(neckGroup);

    const neckMesh = new THREE.Mesh(
      createAnatomicalLathe([[0.068, 0.0], [0.052, 0.04], [0.046, 0.09], [0.048, 0.13]], 20),
      matSkin
    );
    neckMesh.castShadow = true;
    neckGroup.add(neckMesh);

    // Sculpted Head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.185, 0.012);
    neckGroup.add(headGroup);

    const headMesh = new THREE.Mesh(createSculptedHeadGeometry(), matSkin);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Sculpted Nose (bridge + tip + nostrils)
    const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.044, 12), matSkin);
    noseBridge.position.set(0, -0.002, 0.098);
    noseBridge.rotation.x = -0.28;
    headGroup.add(noseBridge);

    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 12), matSkin);
    noseTip.scale.set(1.0, 0.88, 1.05);
    noseTip.position.set(0, -0.022, 0.109);
    headGroup.add(noseTip);

    [-1, 1].forEach((s) => {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 10), matSkinShade);
      nostril.scale.set(0.95, 0.75, 0.90);
      nostril.position.set(s * 0.009, -0.025, 0.102);
      headGroup.add(nostril);
    });

    // Sculpted Ears (outer helix + inner shade)
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 14), matSkin);
      ear.scale.set(0.42, 1.05, 0.68);
      ear.position.set(s * 0.094, -0.006, -0.002);
      ear.rotation.y = s * 0.18;
      headGroup.add(ear);
      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), matSkinShade);
      earInner.scale.set(0.4, 0.85, 0.55);
      earInner.position.set(s * 0.096, -0.006, 0.001);
      headGroup.add(earInner);
    });

    // Layered Styled Hair
    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.114, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.56), matHair);
    hairCrown.scale.set(0.90, 1.13, 0.99);
    hairCrown.position.set(0, 0.014, -0.008);
    hairCrown.rotation.x = -0.24;
    headGroup.add(hairCrown);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.108, 22, 18), matHair);
    hairBack.scale.set(0.88, 0.98, 0.85);
    hairBack.position.set(0, 0.012, -0.028);
    headGroup.add(hairBack);

    const hairWave = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), matHair);
    hairWave.scale.set(1.22, 0.55, 0.85);
    hairWave.position.set(0.008, 0.072, 0.044);
    hairWave.rotation.set(0.28, 0.0, -0.14);
    headGroup.add(hairWave);

    [-1, 1].forEach((s) => {
      const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.044, 0.024), matHair);
      sideburn.position.set(s * 0.088, 0.018, 0.016);
      headGroup.add(sideburn);
    });

    // === REALISTIC EYES, BROWS & CURVED LIPS ===
    const faceRig = { leftEyelid: null, rightEyelid: null, leftBrow: null, rightBrow: null, upperLip: null, lowerLip: null, mouthCavity: null, teeth: null, irises: [] };

    [-1, 1].forEach((s) => {
      const eyeX = s * 0.034, eyeY = 0.011, eyeZ = 0.080;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 18, 16), matEyeWhite);
      sclera.scale.set(1.06, 0.88, 0.82);
      sclera.position.set(eyeX, eyeY, eyeZ);
      headGroup.add(sclera);

      const irisPivot = new THREE.Group();
      irisPivot.position.set(eyeX, eyeY, eyeZ);
      headGroup.add(irisPivot);

      const irisDisk = new THREE.Mesh(new THREE.CircleGeometry(0.0078, 20), matIris);
      irisDisk.position.z = 0.0132;
      irisPivot.add(irisDisk);

      const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.0159, 16, 14), matCornea);
      cornea.scale.set(1.04, 0.88, 0.86);
      irisPivot.add(cornea);
      faceRig.irises.push(irisPivot);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.0168, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        matSkinShade
      );
      lid.position.set(eyeX, eyeY + 0.002, eyeZ);
      lid.rotation.x = -Math.PI * 0.42;
      headGroup.add(lid);
      if (s < 0) faceRig.rightEyelid = lid; else faceRig.leftEyelid = lid;

      // Curved tapered 3D eyebrow
      const browCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.017, -0.002, -0.002),
        new THREE.Vector3(0.0, 0.0035, 0.003),
        new THREE.Vector3(0.017, -0.001, -0.004),
      ]);
      const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 12, 0.0036, 8, false), matHair);
      brow.position.set(eyeX, eyeY + 0.025, eyeZ + 0.012);
      headGroup.add(brow);
      if (s < 0) faceRig.rightBrow = brow; else faceRig.leftBrow = brow;
    });

    // Organic curved lips + teeth
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.056, 0.088);
    headGroup.add(mouthGroup);

    faceRig.mouthCavity = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.006, 0.010), matMouthInner);
    faceRig.mouthCavity.position.z = -0.002;
    mouthGroup.add(faceRig.mouthCavity);

    faceRig.teeth = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.004, 0.006), matTeeth);
    faceRig.teeth.position.set(0, 0.0015, 0.001);
    mouthGroup.add(faceRig.teeth);

    const upperLipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.019, -0.002, -0.004),
      new THREE.Vector3(-0.006, 0.0025, 0.004),
      new THREE.Vector3(0.0, 0.001, 0.005),
      new THREE.Vector3(0.006, 0.0025, 0.004),
      new THREE.Vector3(0.019, -0.002, -0.004),
    ]);
    faceRig.upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 16, 0.0032, 8, false), matLip);
    faceRig.upperLip.position.set(0, 0.0028, 0.002);
    mouthGroup.add(faceRig.upperLip);

    const lowerLipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.017, 0.001, -0.004),
      new THREE.Vector3(0.0, -0.0025, 0.005),
      new THREE.Vector3(0.017, 0.001, -0.004),
    ]);
    faceRig.lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 14, 0.0036, 8, false), matLip);
    faceRig.lowerLip.position.set(0, -0.0028, 0.002);
    mouthGroup.add(faceRig.lowerLip);

    // === ANATOMICAL ARMS & SCULPTED 5-FINGER HANDS ===
    const UPPER_ARM_LEN = 0.285;
    const FOREARM_LEN = 0.265;

    function createArticulatedHand(side) {
      const root = new THREE.Group();
      root.rotation.order = "YXZ";

      // Beveled anatomical palm + thenar pad
      const palmMesh = new THREE.Mesh(createSculptedPalmGeometry(side), matSkin);
      palmMesh.castShadow = true;
      root.add(palmMesh);

      const palmPad = new THREE.Mesh(new THREE.SphereGeometry(0.020, 14, 14), matSkinShade);
      palmPad.scale.set(0.88, 1.35, 0.62);
      palmPad.position.set(side * 0.020, 0.032, 0.007);
      root.add(palmPad);

      const wristBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.018, 14), matSkin);
      wristBridge.scale.set(1.12, 1.0, 0.60);
      wristBridge.position.set(0, 0.005, 0);
      root.add(wristBridge);

      const thumbBase = new THREE.Group();
      thumbBase.position.set(side * 0.033, 0.024, 0.009);
      root.add(thumbBase);

      const thumbOpp = new THREE.Group();
      thumbBase.add(thumbOpp);

      const tSeg1Len = 0.031, tSeg2Len = 0.025;
      thumbOpp.add(new THREE.Mesh(new THREE.SphereGeometry(0.0102, 12, 12), matSkinShade));
      const tMesh1 = new THREE.Mesh(createAnatomicalLathe([[0.010, 0], [0.0096, tSeg1Len * 0.5], [0.0088, tSeg1Len]], 12), matSkin);
      tMesh1.castShadow = true;
      thumbOpp.add(tMesh1);

      const thumbDistal = new THREE.Group();
      thumbDistal.position.y = tSeg1Len;
      thumbOpp.add(thumbDistal);
      thumbDistal.add(new THREE.Mesh(new THREE.SphereGeometry(0.0086, 12, 12), matSkinShade));
      const tMesh2 = new THREE.Mesh(createAnatomicalLathe([[0.0086, 0], [0.0082, tSeg2Len * 0.5], [0.0068, tSeg2Len]], 12), matSkin);
      tMesh2.castShadow = true;
      thumbDistal.add(tMesh2);
      const tTip = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 12, 12), matSkin);
      tTip.position.y = tSeg2Len;
      thumbDistal.add(tTip);
      const tNail = new THREE.Mesh(new THREE.BoxGeometry(0.0082, 0.010, 0.0028), matNail);
      tNail.position.set(0, tSeg2Len * 0.72, -0.0058);
      thumbDistal.add(tNail);

      const fingers = [];
      const fingerSpecs = [
        { name: "index",  x: side * 0.025,  y: 0.084, len: [0.035, 0.024, 0.018], r: 0.0082 },
        { name: "middle", x: side * 0.008,  y: 0.086, len: [0.039, 0.026, 0.019], r: 0.0085 },
        { name: "ring",   x: side * -0.009, y: 0.084, len: [0.036, 0.024, 0.018], r: 0.0080 },
        { name: "pinky",  x: side * -0.026, y: 0.079, len: [0.028, 0.019, 0.015], r: 0.0069 },
      ];

      fingerSpecs.forEach((spec, idx) => {
        const mcp = new THREE.Group();
        mcp.position.set(spec.x, spec.y, 0);
        root.add(mcp);
        mcp.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 1.02, 12, 12), matSkinShade));
        const m1 = new THREE.Mesh(createAnatomicalLathe([[spec.r, 0], [spec.r * 0.92, spec.len[0] * 0.5], [spec.r * 0.88, spec.len[0]]], 12), matSkin);
        m1.castShadow = true;
        mcp.add(m1);

        const pip = new THREE.Group();
        pip.position.y = spec.len[0];
        mcp.add(pip);
        pip.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.88, 12, 12), matSkinShade));
        const m2 = new THREE.Mesh(createAnatomicalLathe([[spec.r * 0.88, 0], [spec.r * 0.82, spec.len[1] * 0.5], [spec.r * 0.78, spec.len[1]]], 12), matSkin);
        m2.castShadow = true;
        pip.add(m2);

        const dip = new THREE.Group();
        dip.position.y = spec.len[1];
        pip.add(dip);
        dip.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.78, 12, 12), matSkinShade));
        const m3 = new THREE.Mesh(createAnatomicalLathe([[spec.r * 0.78, 0], [spec.r * 0.72, spec.len[2] * 0.55], [spec.r * 0.64, spec.len[2]]], 12), matSkin);
        m3.castShadow = true;
        dip.add(m3);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.64, 12, 12), matSkin);
        tip.position.y = spec.len[2];
        dip.add(tip);

        const nail = new THREE.Mesh(new THREE.BoxGeometry(spec.r * 1.12, spec.len[2] * 0.50, 0.0026), matNail);
        nail.position.set(0, spec.len[2] * 0.66, -spec.r * 0.68);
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
      const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 16), matJacket);
      avatarRoot.add(shoulderJoint);

      const upperArmGroup = new THREE.Group();
      const sleeveMesh = new THREE.Mesh(
        createAnatomicalLathe([[0.050, 0.0], [0.051, UPPER_ARM_LEN * 0.30], [0.044, UPPER_ARM_LEN * 0.56]], 18),
        matJacket
      );
      sleeveMesh.castShadow = true;
      upperArmGroup.add(sleeveMesh);
      const armSkinMesh = new THREE.Mesh(
        createAnatomicalLathe([[0.040, UPPER_ARM_LEN * 0.53], [0.041, UPPER_ARM_LEN * 0.72], [0.034, UPPER_ARM_LEN]], 18),
        matSkin
      );
      armSkinMesh.castShadow = true;
      upperArmGroup.add(armSkinMesh);
      avatarRoot.add(upperArmGroup);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 16), matSkin);
      avatarRoot.add(elbowJoint);

      const forearmGroup = new THREE.Group();
      const forearmMesh = new THREE.Mesh(
        createAnatomicalLathe([[0.034, 0.0], [0.038, FOREARM_LEN * 0.25], [0.031, FOREARM_LEN * 0.62], [0.023, FOREARM_LEN]], 18),
        matSkin
      );
      forearmMesh.castShadow = true;
      forearmGroup.add(forearmMesh);
      avatarRoot.add(forearmGroup);

      const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.023, 14, 14), matSkin);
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

    function applyExpressionRig(expr, tNow, mouthing, gazeTarget) {
      const bRaise = expr.browRaise || 0, bFurrow = expr.browFurrow || 0;
      const smile = expr.smile || 0, frown = expr.frown || 0;
      const open = Math.min(0.85, (expr.mouthOpen || 0) + (mouthing ? mouthing.open : 0));
      const widthMod = mouthing ? mouthing.width : 0;

      const browY = 0.036 + bRaise * 0.010 - bFurrow * 0.007;
      faceRig.leftBrow.position.y = browY;
      faceRig.rightBrow.position.y = browY;
      faceRig.leftBrow.rotation.z = -bFurrow * 0.24 + bRaise * 0.10;
      faceRig.rightBrow.rotation.z = bFurrow * 0.24 - bRaise * 0.10;

      const mouthW = Math.max(0.74, 1.0 + smile * 0.22 - open * 0.14 + widthMod);
      faceRig.upperLip.scale.x = mouthW;
      faceRig.lowerLip.scale.x = mouthW;
      faceRig.upperLip.position.y = 0.0028 + open * 0.0055 + smile * 0.002 - frown * 0.002;
      faceRig.lowerLip.position.y = -0.0028 - open * 0.0075 - smile * 0.002 + frown * 0.002;
      faceRig.mouthCavity.scale.y = Math.max(0.2, 0.4 + open * 2.6);
      faceRig.mouthCavity.scale.x = mouthW * 0.85;
      faceRig.teeth.visible = open > 0.08 || smile > 0.35;

      blinkTimer += 0.016;
      let blinkAmt = 0;
      if (blinkTimer > nextBlinkAt) {
        const p = (blinkTimer - nextBlinkAt) / 0.15;
        if (p < 1.0) blinkAmt = Math.sin(p * Math.PI);
        else { blinkTimer = 0; nextBlinkAt = 2.6 + Math.random() * 3.0; }
      }
      const lidClose = -Math.PI * 0.42 + blinkAmt * 0.85 + bFurrow * 0.10;
      faceRig.leftEyelid.rotation.x = lidClose;
      faceRig.rightEyelid.rotation.x = lidClose;

      // Subtle eye saccades / gaze tracking
      const gx = gazeTarget ? Math.max(-0.08, Math.min(0.08, gazeTarget.x * 0.18)) : 0;
      const gy = gazeTarget ? Math.max(-0.08, Math.min(0.06, (gazeTarget.y - 1.56) * 0.18)) : 0;
      faceRig.irises.forEach((ip) => {
        ip.rotation.y += (gx - ip.rotation.y) * 0.12;
        ip.rotation.x += (-gy - ip.rotation.x) * 0.12;
      });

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
      if (!timeline || timeline.length === 0) { strip.innerHTML = ""; return; }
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
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.82 }));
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

      // Subtle upper-body counter-twist toward signing hands
      const twistGoal = currentStep ? Math.max(-0.08, Math.min(0.08, (curRPos.x + (targetPose.lHand !== "REST" ? curLPos.x : 0)) * 0.16)) : 0;
      torsoGroup.rotation.y += (twistGoal - torsoGroup.rotation.y) * 0.08;

      const bodyYOffset = torsoGroup.position.y;
      const rLift = Math.max(0, (curRPos.y - 1.36) * 0.14);
      const lLift = Math.max(0, (curLPos.y - 1.36) * 0.14);
      const rFwd = Math.max(0, (curRPos.z - 0.25) * 0.12);
      const lFwd = Math.max(0, (curLPos.z - 0.25) * 0.12);
      solveArmIK(rightArm, new THREE.Vector3(-0.205, 1.38 + bodyYOffset + rLift, rFwd), curRPos);
      solveArmIK(leftArm, new THREE.Vector3(0.205, 1.38 + bodyYOffset + lLift, lFwd), curLPos);

      rightArm.handRig.root.quaternion.copy(curRQuat);
      leftArm.handRig.root.quaternion.copy(curLQuat);
      if (liveMirrorActive) {
        if (mirrorRCurls) applyMirroredCurls(rightArm.handRig, -1, mirrorRCurls, blendRate);
        if (mirrorLCurls) applyMirroredCurls(leftArm.handRig, 1, mirrorLCurls, blendRate);
      } else {
        applyHandPose(rightArm.handRig, -1, targetPose.rHand, blendRate);
        applyHandPose(leftArm.handRig, 1, targetPose.lHand, blendRate);
      }

      const rTipWorld = new THREE.Vector3(0, 0.14, 0).applyQuaternion(curRQuat).add(curRPos);
      const lTipWorld = new THREE.Vector3(0, 0.14, 0).applyQuaternion(curLQuat).add(curLPos);
      updateTrail(rTrail, rTipWorld, Boolean(currentStep || liveMirrorActive));
      updateTrail(lTrail, lTipWorld, Boolean((currentStep && targetPose.lHand !== "REST") || (liveMirrorActive && mirrorLPos)));

      for (const k of Object.keys(currentExpr)) {
        currentExpr[k] += ((targetExpr[k] || 0) - currentExpr[k]) * Math.min(1, dt * 8.0);
      }
      applyExpressionRig(
        currentExpr,
        idleTime,
        currentStep ? computeMouthingViseme(currentStep, phase) : { open: 0, width: 0 },
        currentStep ? curRPos : null
      );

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
