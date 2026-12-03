/**
 * VaaniSign — Stylized-Realistic PBR 3D Indian Sign Language (ISL) Humanoid Avatar.
 * Styled to match the VaaniSign product aesthetic:
 *   - Sleek dark-charcoal long-sleeve pullover with tailored wrist cuffs
 *   - Smooth stylized-realistic sculpted head, eyes, lips, and fitted hair
 *   - Dual cyan (#38bdf8) + violet (#a78bfa) studio rim lighting & ACESFilmicToneMapping
 *   - Crisp articulated 30+ DOF fingers with subtle joint crease definition & glossy nails
 *   - 2-Bone Analytical Arm IK, YXZ Quaternion slerp, PiP Hand Zoom, Smooth Spline Trails & Lip-Sync
 */
(function (global) {
  function makeSkinTextures() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#e3a882");
    grad.addColorStop(0.55, "#da9c76");
    grad.addColorStop(1, "#cf8f69");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,228,205,0.025)" : "rgba(140,75,45,0.022)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;

    const b = document.createElement("canvas");
    b.width = 256; b.height = 256;
    const bctx = b.getContext("2d");
    bctx.fillStyle = "#808080";
    bctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const v = 120 + Math.floor(Math.random() * 16);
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
    grad.addColorStop(0.0, "#080605");
    grad.addColorStop(0.30, "#080605");
    grad.addColorStop(0.34, "#4f2e18");
    grad.addColorStop(0.76, "#361e0e");
    grad.addColorStop(0.93, "#170c06");
    grad.addColorStop(1.0, "#0e0805");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = "rgba(180, 120, 72, 0.22)";
    ctx.lineWidth = 1.2;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 36) {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
      ctx.lineTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeSweaterTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#2b313f";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.045)";
      ctx.fillRect(0, y, 128, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSculptedHeadGeometry() {
    const geo = new THREE.SphereGeometry(0.106, 56, 48);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      x *= 0.89;
      y *= 1.11;
      z *= 0.96;

      // Soft youthful jawline taper & rounded chin
      if (y < -0.012) {
        const jawT = Math.min(1.0, (-0.012 - y) / 0.106);
        x *= 1.0 - jawT * 0.28;
        if (z > 0.02) z += jawT * 0.008 * Math.max(0, 1 - Math.abs(x) * 14);
      }

      // Soft zygomatic cheek fullness
      if (y > -0.035 && y < 0.016 && z > 0.04) {
        const cheek = Math.exp(-Math.pow((Math.abs(x) - 0.045) / 0.024, 2)) * Math.exp(-Math.pow((y + 0.010) / 0.024, 2));
        z += cheek * 0.0065;
      }

      // Gentle eye socket recess
      if (y > -0.006 && y < 0.032 && z > 0.055) {
        const socket = Math.exp(-Math.pow((Math.abs(x) - 0.033) / 0.018, 2)) * Math.exp(-Math.pow((y - 0.012) / 0.015, 2));
        z -= socket * 0.011;
      }

      // Subtle brow ridge
      if (y >= 0.024 && y < 0.046 && z > 0.055) {
        const brow = Math.exp(-Math.pow((y - 0.033) / 0.011, 2)) * Math.max(0, 1 - Math.abs(x) * 11);
        z += brow * 0.005;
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
    const shape = new THREE.Shape();
    const tX = side * 0.033;
    const pX = -side * 0.031;
    const wT = side * 0.023;
    const wP = -side * 0.022;
    shape.moveTo(wP, 0.006);
    shape.quadraticCurveTo(0, 0.002, wT, 0.006);
    shape.quadraticCurveTo(side * 0.035, 0.038, tX, 0.082);
    shape.quadraticCurveTo(side * 0.008, 0.088, pX, 0.078);
    shape.quadraticCurveTo(-side * 0.031, 0.042, wP, 0.006);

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
    const camera = new THREE.PerspectiveCamera(37, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 30);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.autoClear = false;
    host.appendChild(renderer.domElement);

    if (THREE.RoomEnvironment) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }

    // Studio key + dual cyan/violet rim lighting matching VaaniSign banner
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.36));
    const keyLight = new THREE.DirectionalLight(0xfff5ea, 1.02);
    keyLight.position.set(1.2, 2.5, 2.7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const cyanRim = new THREE.DirectionalLight(0x38bdf8, 0.85);
    cyanRim.position.set(-2.3, 1.9, -1.3);
    scene.add(cyanRim);

    const violetRim = new THREE.DirectionalLight(0xa78bfa, 0.82);
    violetRim.position.set(2.3, 1.8, -1.4);
    scene.add(violetRim);

    const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.35);
    fillLight.position.set(-1.5, 1.4, 2.0);
    scene.add(fillLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 48),
      new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.9, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(4.0, 18, 0x1e293b, 0x0f172a);
    grid.position.y = 0.002;
    scene.add(grid);

    const camState = {
      theta: 0.0, phi: 1.47, radius: 1.18, target: new THREE.Vector3(0, 1.38, 0.08),
      goalTheta: 0.0, goalPhi: 1.47, goalRadius: 1.18, goalTarget: new THREE.Vector3(0, 1.38, 0.08),
      dragging: false, lastX: 0, lastY: 0,
    };

    function setCameraPreset(name, btnEl) {
      document.querySelectorAll(".cam-btn").forEach((b) => b.classList.remove("active"));
      if (btnEl) btnEl.classList.add("active");
      if (name === "front") {
        camState.goalTheta = 0.0; camState.goalPhi = 1.47; camState.goalRadius = 1.18; camState.goalTarget.set(0, 1.38, 0.08);
      } else if (name === "hands") {
        camState.goalTheta = 0.10; camState.goalPhi = 1.42; camState.goalRadius = 0.74; camState.goalTarget.set(0, 1.26, 0.26);
      } else if (name === "face") {
        camState.goalTheta = 0.0; camState.goalPhi = 1.48; camState.goalRadius = 0.56; camState.goalTarget.set(0, 1.58, 0.12);
      } else if (name === "angle") {
        camState.goalTheta = 0.52; camState.goalPhi = 1.40; camState.goalRadius = 1.26; camState.goalTarget.set(0, 1.38, 0.10);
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
    const sweaterTex = makeSweaterTexture();

    const matSkin = new THREE.MeshPhysicalMaterial({
      map: skinTex.map,
      bumpMap: skinTex.bumpMap,
      bumpScale: 0.0006,
      roughness: 0.48,
      metalness: 0.01,
      clearcoat: 0.06,
      clearcoatRoughness: 0.65,
      sheen: 0.30,
      sheenColor: new THREE.Color(0xffbfa8),
    });
    const matSkinShade = new THREE.MeshPhysicalMaterial({
      color: 0xc98862,
      bumpMap: skinTex.bumpMap,
      bumpScale: 0.0005,
      roughness: 0.52,
      metalness: 0.01,
    });
    const matJointCrease = new THREE.MeshPhysicalMaterial({
      color: 0xb77752,
      roughness: 0.50,
      metalness: 0.04,
    });
    const matNail = new THREE.MeshPhysicalMaterial({
      color: 0xf6dcd0,
      roughness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.20,
    });
    const matSweater = new THREE.MeshPhysicalMaterial({
      map: sweaterTex,
      bumpMap: sweaterTex,
      bumpScale: 0.0018,
      roughness: 0.74,
      metalness: 0.03,
      sheen: 0.48,
      sheenColor: new THREE.Color(0x64748b),
    });
    const matCuff = new THREE.MeshStandardMaterial({ color: 0x202531, roughness: 0.82 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    const matHair = new THREE.MeshPhysicalMaterial({
      color: 0x1b1615,
      roughness: 0.54,
      metalness: 0.04,
      sheen: 0.32,
      sheenColor: new THREE.Color(0x4b3b32),
    });
    const matEyeWhite = new THREE.MeshPhysicalMaterial({ color: 0xfafafa, roughness: 0.12, clearcoat: 0.55 });
    const matIris = new THREE.MeshStandardMaterial({ map: irisTex, roughness: 0.22 });
    const matCornea = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.02, clearcoat: 1.0, clearcoatRoughness: 0.03,
    });
    const matLip = new THREE.MeshPhysicalMaterial({ color: 0xb05d56, roughness: 0.36, clearcoat: 0.20 });
    const matMouthInner = new THREE.MeshStandardMaterial({ color: 0x2b0c0e, roughness: 0.92 });
    const matTeeth = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });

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

    // Sleek Minimalist Charcoal Pullover Torso
    const torsoGroup = new THREE.Group();
    pelvis.add(torsoGroup);

    const torsoLathe = createAnatomicalLathe([
      [0.146, 0.00], [0.138, 0.12], [0.156, 0.25], [0.184, 0.39], [0.186, 0.47], [0.080, 0.515]
    ], 32);
    const torsoMesh = new THREE.Mesh(torsoLathe, matSweater);
    torsoMesh.scale.set(1.12, 1.0, 0.72);
    torsoMesh.castShadow = true;
    torsoGroup.add(torsoMesh);

    const shoulderYoke = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.39, 20), matSweater);
    shoulderYoke.rotation.z = Math.PI / 2;
    shoulderYoke.position.set(0, 0.465, 0.0);
    shoulderYoke.scale.set(1.0, 1.0, 0.88);
    torsoGroup.add(shoulderYoke);

    const crewCollar = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.013, 12, 28), matCuff);
    crewCollar.rotation.x = Math.PI / 2 + 0.16;
    crewCollar.position.set(0, 0.514, 0.012);
    torsoGroup.add(crewCollar);

    // Anatomical Neck
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0, 0.505, 0.008);
    torsoGroup.add(neckGroup);

    const neckMesh = new THREE.Mesh(
      createAnatomicalLathe([[0.066, 0.0], [0.050, 0.04], [0.045, 0.09], [0.047, 0.13]], 24),
      matSkin
    );
    neckMesh.castShadow = true;
    neckGroup.add(neckMesh);

    // Smooth Stylized-Realistic Head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.184, 0.012);
    neckGroup.add(headGroup);

    const headMesh = new THREE.Mesh(createSculptedHeadGeometry(), matSkin);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Clean smooth nose
    const noseBridge = new THREE.Mesh(
      createAnatomicalLathe([[0.012, -0.022], [0.0095, -0.004], [0.0075, 0.018]], 14),
      matSkin
    );
    noseBridge.position.set(0, -0.004, 0.098);
    noseBridge.rotation.x = -0.26;
    headGroup.add(noseBridge);

    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 16, 14), matSkin);
    noseTip.scale.set(1.06, 0.86, 1.04);
    noseTip.position.set(0, -0.022, 0.107);
    headGroup.add(noseTip);

    // Ears
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 14), matSkin);
      ear.scale.set(0.38, 1.02, 0.66);
      ear.position.set(s * 0.094, -0.006, -0.002);
      ear.rotation.y = s * 0.16;
      headGroup.add(ear);
    });

    // Clean fitted hair crop (smooth silhouette matching VaaniSign hero)
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.111, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), matHair);
    hairCap.scale.set(0.905, 1.12, 0.985);
    hairCap.position.set(0, 0.012, -0.006);
    hairCap.rotation.x = -0.20;
    headGroup.add(hairCap);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.106, 26, 20), matHair);
    hairBack.scale.set(0.89, 0.99, 0.88);
    hairBack.position.set(0, 0.014, -0.022);
    headGroup.add(hairBack);

    const hairFrontEdge = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.018, 12, 28, Math.PI * 0.92), matHair);
    hairFrontEdge.rotation.set(Math.PI * 0.56, 0, 0.14);
    hairFrontEdge.position.set(0, 0.076, 0.028);
    headGroup.add(hairFrontEdge);

    // Eyes, Brows & Smooth Lips
    const faceRig = { leftEyelid: null, rightEyelid: null, leftBrow: null, rightBrow: null, upperLip: null, lowerLip: null, mouthCavity: null, teeth: null, irises: [] };

    [-1, 1].forEach((s) => {
      const eyeX = s * 0.034, eyeY = 0.011, eyeZ = 0.081;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 20, 18), matEyeWhite);
      sclera.scale.set(1.06, 0.88, 0.82);
      sclera.position.set(eyeX, eyeY, eyeZ);
      headGroup.add(sclera);

      const irisPivot = new THREE.Group();
      irisPivot.position.set(eyeX, eyeY, eyeZ);
      headGroup.add(irisPivot);

      const irisDisk = new THREE.Mesh(new THREE.CircleGeometry(0.0078, 22), matIris);
      irisDisk.position.z = 0.0132;
      irisPivot.add(irisDisk);

      const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.0159, 18, 16), matCornea);
      cornea.scale.set(1.04, 0.88, 0.86);
      irisPivot.add(cornea);
      faceRig.irises.push(irisPivot);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.0168, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
        matSkinShade
      );
      lid.position.set(eyeX, eyeY + 0.002, eyeZ);
      lid.rotation.x = -Math.PI * 0.44;
      headGroup.add(lid);
      if (s < 0) faceRig.rightEyelid = lid; else faceRig.leftEyelid = lid;

      const browCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.017, -0.002, -0.002),
        new THREE.Vector3(0.0, 0.0032, 0.003),
        new THREE.Vector3(0.017, -0.001, -0.004),
      ]);
      const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 14, 0.0035, 8, false), matHair);
      brow.position.set(eyeX, eyeY + 0.025, eyeZ + 0.012);
      headGroup.add(brow);
      if (s < 0) faceRig.rightBrow = brow; else faceRig.leftBrow = brow;
    });

    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.056, 0.088);
    headGroup.add(mouthGroup);

    faceRig.mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), matMouthInner);
    faceRig.mouthCavity.scale.set(1.15, 0.35, 0.45);
    faceRig.mouthCavity.position.z = -0.002;
    faceRig.mouthCavity.visible = false;
    mouthGroup.add(faceRig.mouthCavity);

    faceRig.teeth = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0035, 0.005), matTeeth);
    faceRig.teeth.position.set(0, 0.0012, 0.001);
    faceRig.teeth.visible = false;
    mouthGroup.add(faceRig.teeth);

    const upperLipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.018, -0.0015, -0.004),
      new THREE.Vector3(-0.006, 0.0022, 0.004),
      new THREE.Vector3(0.0, 0.0008, 0.005),
      new THREE.Vector3(0.006, 0.0022, 0.004),
      new THREE.Vector3(0.018, -0.0015, -0.004),
    ]);
    faceRig.upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 18, 0.0030, 8, false), matLip);
    faceRig.upperLip.position.set(0, 0.0022, 0.002);
    mouthGroup.add(faceRig.upperLip);

    const lowerLipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.016, 0.0008, -0.004),
      new THREE.Vector3(0.0, -0.0022, 0.005),
      new THREE.Vector3(0.016, 0.0008, -0.004),
    ]);
    faceRig.lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 16, 0.0034, 8, false), matLip);
    faceRig.lowerLip.position.set(0, -0.0022, 0.002);
    mouthGroup.add(faceRig.lowerLip);

    // === FULL-SLEEVE ARMS & HIGH-DETAIL ARTICULATED HANDS ===
    const UPPER_ARM_LEN = 0.285;
    const FOREARM_LEN = 0.265;

    function createArticulatedHand(side) {
      const root = new THREE.Group();
      root.rotation.order = "YXZ";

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
      thumbOpp.add(new THREE.Mesh(new THREE.SphereGeometry(0.0102, 12, 12), matJointCrease));
      const tMesh1 = new THREE.Mesh(createAnatomicalLathe([[0.010, 0], [0.0096, tSeg1Len * 0.5], [0.0088, tSeg1Len]], 12), matSkin);
      tMesh1.castShadow = true;
      thumbOpp.add(tMesh1);

      const thumbDistal = new THREE.Group();
      thumbDistal.position.y = tSeg1Len;
      thumbOpp.add(thumbDistal);
      thumbDistal.add(new THREE.Mesh(new THREE.SphereGeometry(0.0088, 12, 12), matJointCrease));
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
        mcp.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 1.04, 12, 12), matJointCrease));
        const m1 = new THREE.Mesh(createAnatomicalLathe([[spec.r, 0], [spec.r * 0.92, spec.len[0] * 0.5], [spec.r * 0.88, spec.len[0]]], 12), matSkin);
        m1.castShadow = true;
        mcp.add(m1);

        const pip = new THREE.Group();
        pip.position.y = spec.len[0];
        mcp.add(pip);
        pip.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.90, 12, 12), matJointCrease));
        const m2 = new THREE.Mesh(createAnatomicalLathe([[spec.r * 0.88, 0], [spec.r * 0.82, spec.len[1] * 0.5], [spec.r * 0.78, spec.len[1]]], 12), matSkin);
        m2.castShadow = true;
        pip.add(m2);

        const dip = new THREE.Group();
        dip.position.y = spec.len[1];
        pip.add(dip);
        dip.add(new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.80, 12, 12), matJointCrease));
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
      const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 16), matSweater);
      avatarRoot.add(shoulderJoint);

      // Long-sleeve pullover arm all the way to tailored wrist cuff
      const upperArmGroup = new THREE.Group();
      const upperSleeve = new THREE.Mesh(
        createAnatomicalLathe([[0.052, 0.0], [0.052, UPPER_ARM_LEN * 0.35], [0.043, UPPER_ARM_LEN]], 20),
        matSweater
      );
      upperSleeve.castShadow = true;
      upperArmGroup.add(upperSleeve);
      avatarRoot.add(upperArmGroup);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 16), matSweater);
      avatarRoot.add(elbowJoint);

      const forearmGroup = new THREE.Group();
      const lowerSleeve = new THREE.Mesh(
        createAnatomicalLathe([[0.042, 0.0], [0.042, FOREARM_LEN * 0.28], [0.033, FOREARM_LEN * 0.85], [0.028, FOREARM_LEN - 0.012]], 20),
        matSweater
      );
      lowerSleeve.castShadow = true;
      forearmGroup.add(lowerSleeve);

      const wristCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.029, 0.024, 18), matCuff);
      wristCuff.position.y = FOREARM_LEN - 0.018;
      forearmGroup.add(wristCuff);
      avatarRoot.add(forearmGroup);

      const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 14), matSkin);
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

      const mouthW = Math.max(0.76, 1.0 + smile * 0.20 - open * 0.12 + widthMod);
      faceRig.upperLip.scale.x = mouthW;
      faceRig.lowerLip.scale.x = mouthW;
      faceRig.upperLip.position.y = 0.0022 + open * 0.005 + smile * 0.0018 - frown * 0.002;
      faceRig.lowerLip.position.y = -0.0022 - open * 0.007 - smile * 0.0018 + frown * 0.002;
      const showInside = open > 0.07;
      faceRig.mouthCavity.visible = showInside;
      faceRig.mouthCavity.scale.set(mouthW * 0.9, 0.35 + open * 1.8, 0.45);
      faceRig.teeth.visible = open > 0.11;

      blinkTimer += 0.016;
      let blinkAmt = 0;
      if (blinkTimer > nextBlinkAt) {
        const p = (blinkTimer - nextBlinkAt) / 0.15;
        if (p < 1.0) blinkAmt = Math.sin(p * Math.PI);
        else { blinkTimer = 0; nextBlinkAt = 2.6 + Math.random() * 3.0; }
      }
      const lidClose = -Math.PI * 0.44 + blinkAmt * 0.88 + bFurrow * 0.10;
      faceRig.leftEyelid.rotation.x = lidClose;
      faceRig.rightEyelid.rotation.x = lidClose;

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

    // Smooth dual-tone spline ribbons matching VaaniSign cyan + violet trails
    function createSmoothTrail(hexColor) {
      const rawCount = 16;
      const curvePts = Array.from({ length: rawCount }, () => new THREE.Vector3(0, 1.0, 0.15));
      const outCount = 48;
      const positions = new Float32Array(outCount * 3);
      const colors = new Float32Array(outCount * 3);
      const c = new THREE.Color(hexColor);
      for (let i = 0; i < outCount; i++) {
        const fade = Math.pow(i / (outCount - 1), 1.4);
        colors[i * 3] = c.r * fade; colors[i * 3 + 1] = c.g * fade; colors[i * 3 + 2] = c.b * fade;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.90 }));
      line.frustumCulled = false;
      scene.add(line);
      return { rawCount, curvePts, outCount, positions, geo, line, initialized: false };
    }
    const rTrailCyan = createSmoothTrail(0x38bdf8);
    const rTrailViolet = createSmoothTrail(0xa78bfa);
    const lTrailViolet = createSmoothTrail(0xa78bfa);

    function updateSmoothTrail(trail, vecPos, visible) {
      trail.line.visible = visible && showMotionTrails;
      if (!trail.initialized) {
        trail.curvePts.forEach((p) => p.copy(vecPos));
        trail.initialized = true;
      } else {
        for (let i = 0; i < trail.rawCount - 1; i++) trail.curvePts[i].copy(trail.curvePts[i + 1]);
        trail.curvePts[trail.rawCount - 1].copy(vecPos);
      }
      if (!trail.line.visible) return;
      const curve = new THREE.CatmullRomCurve3(trail.curvePts);
      const sampled = curve.getPoints(trail.outCount - 1);
      for (let i = 0; i < sampled.length; i++) {
        trail.positions[i * 3] = sampled[i].x;
        trail.positions[i * 3 + 1] = sampled[i].y;
        trail.positions[i * 3 + 2] = sampled[i].z;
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
      if ("AO".includes(ch)) return { open: 0.30 * env * pulse, width: -0.05 * env };
      if ("EI".includes(ch)) return { open: 0.18 * env * pulse, width: 0.14 * env };
      if ("U".includes(ch)) return { open: 0.16 * env * pulse, width: -0.12 * env };
      if ("BMP".includes(ch)) return { open: 0.02, width: -0.04 };
      return { open: 0.14 * env * pulse, width: 0.04 * env };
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

      const rTipWorld = new THREE.Vector3(0, 0.145, 0).applyQuaternion(curRQuat).add(curRPos);
      const rThumbWorld = new THREE.Vector3(-0.045, 0.075, 0.025).applyQuaternion(curRQuat).add(curRPos);
      const lTipWorld = new THREE.Vector3(0, 0.145, 0).applyQuaternion(curLQuat).add(curLPos);
      const signingActive = Boolean(currentStep || liveMirrorActive);
      updateSmoothTrail(rTrailCyan, rTipWorld, signingActive);
      updateSmoothTrail(rTrailViolet, rThumbWorld, signingActive);
      updateSmoothTrail(lTrailViolet, lTipWorld, Boolean((currentStep && targetPose.lHand !== "REST") || (liveMirrorActive && mirrorLPos)));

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
        renderer.setClearColor(0x090e1a, 0.96);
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
