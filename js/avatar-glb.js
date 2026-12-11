/**
 * VaaniSign ISL Studio — Realistic GLB Humanoid Avatar Driver (MPFB / Mixamo + ARKit/Oculus).
 *
 * Loads ./assets/avatar-mpfb.glb (Meshopt + WebP) via Three.js GLTFLoader,
 * calibrates bone bind transforms mathematically from the loaded skeleton,
 * solves 2-bone analytical Arm IK + Hand/Finger retargeting, and drives
 * 66 ARKit + Oculus Viseme facial morph targets for NMMs & lip-sync.
 */
(function (global) {
  "use strict";

  const DEFAULT_GLB_URL = "./assets/avatar-mpfb.glb";

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function createGLBAvatarDriver(THREE, scene, renderer, options) {
    const opts = options || {};
    const glbUrl = opts.url || DEFAULT_GLB_URL;

    let rootGroup = new THREE.Group();
    rootGroup.visible = false;
    scene.add(rootGroup);

    let modelScene = null;
    let loadingPromise = null;
    let isLoaded = false;
    let loadError = null;
    let envRT = null;
    let studioBackdrop = null;

    const bones = {};
    const bindLocalQuat = {};
    const bindWorldQuat = {};
    const bindWorldPos = {};
    const morphTargets = []; // { mesh, dict, influences }

    // Precomputed rig metrics & bone axes
    const rigData = {
      rightArmLen: 0.256,
      rightForeLen: 0.250,
      leftArmLen: 0.256,
      leftForeLen: 0.250,
      bindDirs: {},      // boneName -> world unit dir along bone in bind pose
      bindTwistRefs: {}, // boneName -> world unit ref perpendicular to bone
      fingerAxes: {
        right: { thumb: [], fingers: [] },
        left: { thumb: [], fingers: [] },
      },
      headBaseEuler: new THREE.Euler(0, 0, 0),
      spineBasePosY: 0,
    };

    const _vA = new THREE.Vector3();
    const _vB = new THREE.Vector3();
    const _vC = new THREE.Vector3();
    const _vST = new THREE.Vector3();
    const _vPole = new THREE.Vector3();
    const _vPerp = new THREE.Vector3();
    const _qWorld = new THREE.Quaternion();
    const _qParentWorld = new THREE.Quaternion();
    const _qDelta = new THREE.Quaternion();
    const _qTargetWorld = new THREE.Quaternion();
    const _qLocal = new THREE.Quaternion();
    const _qAux = new THREE.Quaternion();
    const _qAux2 = new THREE.Quaternion();
    const _axisTmp = new THREE.Vector3();
    const _tipR = new THREE.Vector3();
    const _tipL = new THREE.Vector3();

    function setupStudioEnvironment() {
      if (!envRT && typeof THREE.PMREMGenerator === "function" && typeof THREE.RoomEnvironment === "function") {
        try {
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const room = new THREE.RoomEnvironment();
          envRT = pmrem.fromScene(room, 0.04);
          room.dispose();
          pmrem.dispose();
        } catch (err) {
          console.warn("RoomEnvironment skipped:", err);
        }
      }

      if (!studioBackdrop) {
        const bgGeo = new THREE.CylinderGeometry(1.7, 1.7, 2.8, 36, 1, true, Math.PI * 0.65, Math.PI * 0.7);
        const bgMat = new THREE.MeshStandardMaterial({
          color: 0x0b1220,
          roughness: 0.92,
          metalness: 0.05,
          side: THREE.BackSide,
        });
        studioBackdrop = new THREE.Mesh(bgGeo, bgMat);
        studioBackdrop.position.set(0, 1.35, -0.35);
        studioBackdrop.receiveShadow = true;
        rootGroup.add(studioBackdrop);
      }
    }

    function findBone(name) {
      return bones[name] || bones["mixamorig" + name] || null;
    }

    function computeWorldDirection(boneA, boneB, fallback) {
      if (!boneA || !boneB) return fallback.clone().normalize();
      const pa = new THREE.Vector3();
      const pb = new THREE.Vector3();
      boneA.getWorldPosition(pa);
      boneB.getWorldPosition(pb);
      const d = pb.sub(pa);
      return d.lengthSq() > 1e-8 ? d.normalize() : fallback.clone().normalize();
    }

    function calibrateSkeleton() {
      modelScene.updateMatrixWorld(true);

      const boneNames = Object.keys(bones);
      boneNames.forEach((name) => {
        const b = bones[name];
        bindLocalQuat[name] = b.quaternion.clone();
        const wp = new THREE.Vector3();
        const wq = new THREE.Quaternion();
        b.getWorldPosition(wp);
        b.getWorldQuaternion(wq);
        bindWorldPos[name] = wp;
        bindWorldQuat[name] = wq;
      });

      const rArm = findBone("RightArm");
      const rFore = findBone("RightForeArm");
      const rHand = findBone("RightHand");
      const lArm = findBone("LeftArm");
      const lFore = findBone("LeftForeArm");
      const lHand = findBone("LeftHand");

      if (rArm && rFore && rHand) {
        const pArm = bindWorldPos[rArm.name];
        const pFore = bindWorldPos[rFore.name];
        const pHand = bindWorldPos[rHand.name];
        rigData.rightArmLen = Math.max(0.18, pArm.distanceTo(pFore));
        rigData.rightForeLen = Math.max(0.18, pFore.distanceTo(pHand));
        rigData.bindDirs[rArm.name] = computeWorldDirection(rArm, rFore, new THREE.Vector3(-0.67, -0.74, 0));
        rigData.bindDirs[rFore.name] = computeWorldDirection(rFore, rHand, new THREE.Vector3(-0.5, -0.5, 0.7));
      }

      if (lArm && lFore && lHand) {
        const pArm = bindWorldPos[lArm.name];
        const pFore = bindWorldPos[lFore.name];
        const pHand = bindWorldPos[lHand.name];
        rigData.leftArmLen = Math.max(0.18, pArm.distanceTo(pFore));
        rigData.leftForeLen = Math.max(0.18, pFore.distanceTo(pHand));
        rigData.bindDirs[lArm.name] = computeWorldDirection(lArm, lFore, new THREE.Vector3(0.67, -0.74, 0));
        rigData.bindDirs[lFore.name] = computeWorldDirection(lFore, lHand, new THREE.Vector3(0.5, -0.5, 0.7));
      }

      // Compute local curl & spread axes in each finger/thumb bone's bind frame
      // In MPFB hands: Hand local +X is lateral, +Y is along fingers, +Z is palm-out.
      const fingerNames = ["Index", "Middle", "Ring", "Pinky"];
      ["Right", "Left"].forEach((sidePrefix) => {
        const key = sidePrefix.toLowerCase();
        const handBone = findBone(`${sidePrefix}Hand`);
        if (!handBone) return;
        const hq = bindWorldQuat[handBone.name];
        const handWorldX = new THREE.Vector3(1, 0, 0).applyQuaternion(hq).normalize();
        const handWorldY = new THREE.Vector3(0, 1, 0).applyQuaternion(hq).normalize();
        const handWorldZ = new THREE.Vector3(0, 0, 1).applyQuaternion(hq).normalize();

        rigData.fingerAxes[key].fingers = fingerNames.map((fn) => {
          const segs = [1, 2, 3].map((idx) => {
            const fb = findBone(`${sidePrefix}Hand${fn}${idx}`);
            if (!fb) return null;
            const invFq = bindWorldQuat[fb.name].clone().invert();
            // Positive curl rotates finger (+Y) toward palm (+Z) -> around +Hand.X
            const localCurlAxis = handWorldX.clone().applyQuaternion(invFq).normalize();
            // Spread in palm plane -> around +Hand.Z
            const localSpreadAxis = handWorldZ.clone().applyQuaternion(invFq).normalize();
            return { bone: fb, bindQ: bindLocalQuat[fb.name].clone(), curlAxis: localCurlAxis, spreadAxis: localSpreadAxis };
          });
          return segs;
        });

        rigData.fingerAxes[key].thumb = [1, 2, 3].map((idx) => {
          const tb = findBone(`${sidePrefix}HandThumb${idx}`);
          if (!tb) return null;
          const invTq = bindWorldQuat[tb.name].clone().invert();
          return {
            bone: tb,
            bindQ: bindLocalQuat[tb.name].clone(),
            localHandX: handWorldX.clone().applyQuaternion(invTq).normalize(),
            localHandY: handWorldY.clone().applyQuaternion(invTq).normalize(),
            localHandZ: handWorldZ.clone().applyQuaternion(invTq).normalize(),
          };
        });
      });

      const spine = findBone("Spine");
      if (spine) rigData.spineBasePosY = spine.position.y;
    }

    function applyRealisticMaterials(root) {
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((mat) => {
          if (!mat) return;
          const n = (obj.name + " " + (mat.name || "")).toLowerCase();
          if (n.includes("eyelash") || n.includes("eyebrow") || n.includes("ponytail") || n.includes("hair")) {
            mat.side = THREE.DoubleSide;
            if (mat.transparent || n.includes("eyelash") || n.includes("hair") || n.includes("ponytail")) {
              mat.alphaTest = 0.28;
              mat.depthWrite = true;
            }
            mat.roughness = Math.max(0.55, mat.roughness || 0.7);
            mat.metalness = 0.0;
          } else if (n.includes("eye") || n.includes("cornea") || n.includes("high-poly")) {
            mat.roughness = 0.14;
            mat.metalness = 0.0;
            mat.envMapIntensity = 1.25;
          } else if (n.includes("base") || n.includes("skin") || n.includes("body")) {
            mat.roughness = 0.56;
            mat.metalness = 0.0;
            mat.envMapIntensity = 0.78;
          } else if (n.includes("suit") || n.includes("cloth") || n.includes("casual")) {
            mat.roughness = 0.84;
            mat.metalness = 0.0;
            mat.envMapIntensity = 0.55;
          } else {
            mat.metalness = Math.min(0.15, mat.metalness || 0);
          }
          mat.needsUpdate = true;
        });

        if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
          morphTargets.push({
            mesh: obj,
            dict: obj.morphTargetDictionary,
            influences: obj.morphTargetInfluences,
          });
        }
        if (obj.isSkinnedMesh && obj.skeleton) {
          obj.skeleton.bones.forEach((b) => {
            bones[b.name] = b;
          });
        }
      });
    }

    function load(onProgress) {
      if (isLoaded) return Promise.resolve(true);
      if (loadingPromise) return loadingPromise;

      loadingPromise = new Promise((resolve, reject) => {
        if (typeof THREE.GLTFLoader !== "function") {
          const err = new Error("Three.js GLTFLoader not loaded");
          loadError = err;
          reject(err);
          return;
        }

        setupStudioEnvironment();
        const loader = new THREE.GLTFLoader();
        const meshoptReady = (typeof global.MeshoptDecoder !== "undefined")
          ? Promise.resolve(global.MeshoptDecoder.ready).then(() => loader.setMeshoptDecoder(global.MeshoptDecoder))
          : Promise.resolve();

        meshoptReady.then(() => loader.load(
          glbUrl,
          (gltf) => {
            modelScene = gltf.scene;
            modelScene.position.set(0, 0, 0);
            modelScene.rotation.set(0, 0, 0);
            rootGroup.add(modelScene);

            applyRealisticMaterials(modelScene);
            // Collect any remaining named nodes in hierarchy just in case
            modelScene.traverse((n) => {
              if (n.isBone && n.name && !bones[n.name]) bones[n.name] = n;
            });

            calibrateSkeleton();
            isLoaded = true;
            resolve(true);
          },
          (xhr) => {
            if (typeof onProgress === "function" && xhr && xhr.total > 0) {
              onProgress(Math.min(1, xhr.loaded / xhr.total));
            }
          },
          (err) => {
            loadError = err || new Error("Failed to load GLB avatar");
            loadingPromise = null;
            reject(loadError);
          }
        ));
      });

      return loadingPromise;
    }

    function setMorph(name, value) {
      const v = clamp(value, 0, 1);
      for (let i = 0; i < morphTargets.length; i++) {
        const entry = morphTargets[i];
        const idx = entry.dict[name];
        if (idx !== undefined) {
          entry.influences[idx] = v;
        }
      }
    }

    function aimBoneToDirection(bone, bindDirWorld, targetDirWorld, poleHintWorld, twistGain) {
      if (!bone || !bone.parent) return;
      const bq = bindWorldQuat[bone.name];
      if (!bq) return;

      _qDelta.setFromUnitVectors(bindDirWorld, targetDirWorld);
      _qTargetWorld.multiplyQuaternions(_qDelta, bq);

      if (poleHintWorld) {
        // Stabilize elbow/forearm roll gently toward anatomical pole
        const curZ = _vA.set(0, 0, 1).applyQuaternion(_qTargetWorld);
        const projZ = _vB.copy(curZ).addScaledVector(targetDirWorld, -curZ.dot(targetDirWorld));
        const projHint = _vC.copy(poleHintWorld).addScaledVector(targetDirWorld, -poleHintWorld.dot(targetDirWorld));
        if (projZ.lengthSq() > 1e-4 && projHint.lengthSq() > 1e-4) {
          projZ.normalize();
          projHint.normalize();
          _qAux.setFromUnitVectors(projZ, projHint);
          _qAux2.identity().slerp(_qAux, twistGain || 0.35);
          _qTargetWorld.premultiply(_qAux2);
        }
      }

      bone.parent.getWorldQuaternion(_qParentWorld);
      _qLocal.copy(_qParentWorld).invert().multiply(_qTargetWorld);
      bone.quaternion.copy(_qLocal);
    }

    function solveGLBArm(sideKey, sideSign, wristTargetVec, wristWorldQuat) {
      const prefix = sideKey === "right" ? "Right" : "Left";
      const shoulderBone = findBone(`${prefix}Shoulder`);
      const armBone = findBone(`${prefix}Arm`);
      const foreBone = findBone(`${prefix}ForeArm`);
      const handBone = findBone(`${prefix}Hand`);
      if (!armBone || !foreBone || !handBone) return null;

      // Subtle clavicle lift when hand rises above shoulder height
      if (shoulderBone && bindLocalQuat[shoulderBone.name]) {
        const lift = clamp((wristTargetVec.y - 1.34) * 0.45, -0.08, 0.28);
        const fwd = clamp((wristTargetVec.z - 0.16) * 0.35, -0.05, 0.18);
        _qAux.setFromEuler(new THREE.Euler(fwd, 0, sideSign * lift));
        shoulderBone.quaternion.copy(bindLocalQuat[shoulderBone.name]).multiply(_qAux);
      }

      armBone.parent.updateMatrixWorld(true);
      const shoulderPos = _vA;
      armBone.getWorldPosition(shoulderPos);

      const L1 = sideKey === "right" ? rigData.rightArmLen : rigData.leftArmLen;
      const L2 = sideKey === "right" ? rigData.rightForeLen : rigData.leftForeLen;

      _vST.subVectors(wristTargetVec, shoulderPos);
      const d = clamp(_vST.length(), 0.08, L1 + L2 - 0.008);
      const dir = _vST.clone().normalize();

      // Anatomical elbow pole vector (outward, downward, slightly back)
      _vPole.set(sideSign * 0.44, -0.50, -0.24).normalize();
      _vPerp.copy(_vPole).addScaledVector(dir, -_vPole.dot(dir));
      if (_vPerp.lengthSq() < 1e-4) _vPerp.set(sideSign, -1, 0);
      _vPerp.normalize();

      const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      const elbowPos = shoulderPos.clone().addScaledVector(dir, L1 * cosA).addScaledVector(_vPerp, L1 * sinA);
      const clampedWrist = shoulderPos.clone().addScaledVector(dir, d);

      const upperDir = elbowPos.clone().sub(shoulderPos).normalize();
      const foreDir = clampedWrist.clone().sub(elbowPos).normalize();

      // Hint forearm palm-side alignment softly with target wrist orientation
      const wristPalmWorld = new THREE.Vector3(0, 0, 1).applyQuaternion(wristWorldQuat);

      aimBoneToDirection(armBone, rigData.bindDirs[armBone.name], upperDir, _vPerp, 0.42);
      armBone.updateMatrixWorld(true);

      aimBoneToDirection(foreBone, rigData.bindDirs[foreBone.name], foreDir, wristPalmWorld, 0.48);
      foreBone.updateMatrixWorld(true);

      // Set Hand world quaternion directly: MPFB RightHand & LeftHand bind-pose local +Y = fingers, +Z = palm!
      handBone.parent.getWorldQuaternion(_qParentWorld);
      _qLocal.copy(_qParentWorld).invert().multiply(wristWorldQuat);
      handBone.quaternion.copy(_qLocal);

      return handBone;
    }

    function applyGLBFingerPose(sideKey, sideSign, thumbState, fingerState, spread) {
      const fAxes = rigData.fingerAxes[sideKey];
      if (!fAxes) return;

      // 4 fingers: [index, middle, ring, pinky]
      const spreadOffsets = [1.0, 0.28, -0.35, -1.05];
      fAxes.fingers.forEach((segs, idx) => {
        const curls = (fingerState && fingerState[idx]) || [0.2, 0.3, 0.2];
        const mcpC = curls[0] || 0;
        const pipC = curls[1] || 0;
        const dipC = curls[2] || 0;
        const angles = [mcpC * 1.48, pipC * 1.68, dipC * 1.22];

        segs.forEach((seg, j) => {
          if (!seg) return;
          seg.bone.quaternion.copy(seg.bindQ);
          _qAux.setFromAxisAngle(seg.curlAxis, angles[j]);
          seg.bone.quaternion.multiply(_qAux);
          if (j === 0 && spread) {
            // sideSign = -1 (Right) -> index spreads outward (-X), pinky spreads inward (+X)
            const spAngle = -sideSign * spread * spreadOffsets[idx] * (1.0 - mcpC * 0.65);
            _qAux.setFromAxisAngle(seg.spreadAxis, spAngle);
            seg.bone.quaternion.multiply(_qAux);
          }
        });
      });

      // Thumb [abduct, opp, bend]
      const [abduct, opp, bend] = thumbState || [0.3, 0.35, 0.22];
      // s = +1 for Right (+Hand.X is thumb/index side), -1 for Left (-Hand.X is thumb/index side)
      const s = sideKey === "right" ? 1 : -1;
      const tSegs = fAxes.thumb;
      if (tSegs[0]) {
        const seg = tSegs[0];
        seg.bone.quaternion.copy(seg.bindQ);
        // Abduct in palm plane around Hand.Z (abduct=1 opens outward, abduct=0 brings near index)
        _qAux.setFromAxisAngle(seg.localHandZ, s * (0.28 - abduct * 0.68));
        seg.bone.quaternion.multiply(_qAux);
        // Oppose across palm around Hand.Y
        _qAux.setFromAxisAngle(seg.localHandY, -s * opp * 0.85);
        seg.bone.quaternion.multiply(_qAux);
        // Slight forward tilt into palm (+Hand.X)
        _qAux.setFromAxisAngle(seg.localHandX, opp * 0.26);
        seg.bone.quaternion.multiply(_qAux);
      }
      if (tSegs[1]) {
        const seg = tSegs[1];
        seg.bone.quaternion.copy(seg.bindQ);
        _qAux.setFromAxisAngle(seg.localHandY, -s * (bend * 0.65 + opp * 0.28));
        seg.bone.quaternion.multiply(_qAux);
      }
      if (tSegs[2]) {
        const seg = tSegs[2];
        seg.bone.quaternion.copy(seg.bindQ);
        _qAux.setFromAxisAngle(seg.localHandY, -s * bend * 0.92);
        seg.bone.quaternion.multiply(_qAux);
      }
    }

    function applyGLBExpression(expr, tNow, mouthing, blinkAmt) {
      const bRaise = expr.browRaise || 0;
      const bFurrow = expr.browFurrow || 0;
      const smile = expr.smile || 0;
      const frown = expr.frown || 0;
      const open = clamp((expr.mouthOpen || 0) + (mouthing ? mouthing.open : 0), 0, 0.78);
      const widthMod = mouthing ? mouthing.width : 0;

      // Subtle natural micro-blink baseline + full blink
      const blink = clamp(0.06 + blinkAmt * 0.94 + bFurrow * 0.08, 0, 1);
      setMorph("eyeBlinkLeft", blink);
      setMorph("eyeBlinkRight", blink);
      setMorph("eyeSquintLeft", clamp(smile * 0.35 + bFurrow * 0.22, 0, 0.6));
      setMorph("eyeSquintRight", clamp(smile * 0.35 + bFurrow * 0.22, 0, 0.6));

      // Subtle eye gaze micro-movement
      const gazeX = Math.sin(tNow * 0.7) * 0.06;
      setMorph("eyeLookInLeft", Math.max(0, gazeX));
      setMorph("eyeLookOutRight", Math.max(0, gazeX));
      setMorph("eyeLookOutLeft", Math.max(0, -gazeX));
      setMorph("eyeLookInRight", Math.max(0, -gazeX));

      // Eyebrows
      setMorph("browInnerUp", bRaise * 0.75);
      setMorph("browOuterUpLeft", bRaise * 0.65);
      setMorph("browOuterUpRight", bRaise * 0.65);
      setMorph("browDownLeft", bFurrow * 0.80);
      setMorph("browDownRight", bFurrow * 0.80);

      // Mouth & Smile/Frown
      const smileAmt = clamp(0.08 + smile * 0.78 - frown * 0.08, 0, 0.88);
      setMorph("mouthSmileLeft", smileAmt);
      setMorph("mouthSmileRight", smileAmt);
      setMorph("mouthFrownLeft", frown * 0.72);
      setMorph("mouthFrownRight", frown * 0.72);

      // Lip-sync / jaw mouthing
      setMorph("jawOpen", open * 0.65);
      setMorph("viseme_aa", clamp(open * 0.75, 0, 0.8));
      setMorph("viseme_E", clamp(Math.max(0, widthMod) * 2.2, 0, 0.75));
      setMorph("viseme_O", clamp(Math.max(0, -widthMod) * 2.5, 0, 0.75));
      setMorph("mouthFunnel", clamp(Math.max(0, -widthMod) * 1.4, 0, 0.5));

      // Head & Neck NMMs
      const head = findBone("Head");
      const neck = findBone("Neck");
      const nodWave = (expr.headNod || 0) * Math.sin(tNow * 6.0) * 0.14;
      const shakeWave = (expr.headShake || 0) * Math.sin(tNow * 7.5) * 0.22;
      const tilt = (expr.headTilt || 0) * 0.16;

      if (neck && bindLocalQuat[neck.name]) {
        _qAux.setFromEuler(new THREE.Euler(nodWave * 0.35 + tilt * 0.3, shakeWave * 0.35, tilt * 0.35));
        neck.quaternion.copy(bindLocalQuat[neck.name]).multiply(_qAux);
      }
      if (head && bindLocalQuat[head.name]) {
        _qAux.setFromEuler(new THREE.Euler(0.02 + nodWave * 0.75 + tilt * 0.7, shakeWave * 0.75, tilt * 0.65));
        head.quaternion.copy(bindLocalQuat[head.name]).multiply(_qAux);
      }
    }

    function update(state) {
      if (!isLoaded || !modelScene || !rootGroup.visible) return null;

      const {
        curRPos, curLPos, curRQuat, curLQuat,
        rHandRig, lHandRig,
        currentExpr, mouthing, blinkAmt, idleTime, torsoRotX,
      } = state;

      // Subtle breathing & bow on Spine / Spine2
      const spine = findBone("Spine");
      const spine2 = findBone("Spine2");
      if (spine && bindLocalQuat[spine.name]) {
        spine.position.y = rigData.spineBasePosY + Math.sin(idleTime * 2.0) * 0.003;
        _qAux.setFromEuler(new THREE.Euler((torsoRotX || 0) * 0.7, 0, 0));
        spine.quaternion.copy(bindLocalQuat[spine.name]).multiply(_qAux);
      }
      if (spine2 && bindLocalQuat[spine2.name]) {
        const breath = Math.sin(idleTime * 2.0) * 0.014;
        _qAux.setFromEuler(new THREE.Euler(breath + (torsoRotX || 0) * 0.4, 0, 0));
        spine2.quaternion.copy(bindLocalQuat[spine2.name]).multiply(_qAux);
      }

      // Face NMMs & Lip-sync
      applyGLBExpression(currentExpr, idleTime, mouthing, blinkAmt);

      // Update Arm IK + Wrist orientation
      solveGLBArm("right", -1, curRPos, curRQuat);
      solveGLBArm("left", 1, curLPos, curLQuat);

      // Finger articulation
      applyGLBFingerPose("right", -1, rHandRig.thumbState, rHandRig.fingerState, rHandRig.spread);
      applyGLBFingerPose("left", 1, lHandRig.thumbState, lHandRig.fingerState, lHandRig.spread);

      modelScene.updateMatrixWorld(true);

      const rMidTip = findBone("RightHandMiddle3") || findBone("RightHand");
      const lMidTip = findBone("LeftHandMiddle3") || findBone("LeftHand");
      if (rMidTip) rMidTip.getWorldPosition(_tipR); else _tipR.copy(curRPos);
      if (lMidTip) lMidTip.getWorldPosition(_tipL); else _tipL.copy(curLPos);

      return { rTipWorld: _tipR, lTipWorld: _tipL };
    }

    function setVisible(visible) {
      rootGroup.visible = Boolean(visible);
      if (visible && envRT) {
        scene.environment = envRT.texture;
      } else if (!visible && scene.environment === (envRT && envRT.texture)) {
        scene.environment = null;
      }
    }

    return {
      load,
      update,
      setVisible,
      isReady: () => isLoaded,
      getError: () => loadError,
    };
  }

  global.createGLBAvatarDriver = createGLBAvatarDriver;
})(window);
