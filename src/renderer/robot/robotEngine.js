import * as THREE from '../../../node_modules/three/build/three.module.js';

/**
 * Helper to create a rounded rectangle extruded geometry centered on X/Y/Z.
 */
function createRoundedBoxGeometry(width, height, depth, radius = 0.12, bevel = 0.04, smoothness = 8) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2 - 0.01, height / 2 - 0.01);

  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: Math.max(3, Math.floor(smoothness / 2)),
    curveSegments: smoothness,
  });
  geo.center();
  return geo;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, size) {
  ctx.beginPath();
  const topY = cy - size * 0.28;
  ctx.moveTo(cx, cy + size * 0.5);
  ctx.bezierCurveTo(cx - size * 0.9, cy + size * 0.02, cx - size * 0.85, topY - size * 0.45, cx, topY);
  ctx.bezierCurveTo(cx + size * 0.85, topY - size * 0.45, cx + size * 0.9, cy + size * 0.02, cx, cy + size * 0.5);
  ctx.closePath();
}

/**
 * 3D Mooz-inspired procedural robot engine built with Three.js.
 * Matches the reference image: dark-grey rounded head, silver bezel ring,
 * glossy black face display with glowing cyan rounded-square eyes,
 * purple headphones with cyan accents & headband, blocky dark legs/feet with purple trim.
 */
export class RobotEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.webglOk = false;
    this.meshCount = 0;
    this.disposed = false;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camera.position.set(0, 0.25, 5.2);
    this.camera.lookAt(0, 0.05, 0);

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setPixelRatio(1);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.95;
      this.webglOk = true;
    } catch (err) {
      console.error('WebGL initialization failed:', err);
      this.renderer = null;
      return;
    }

    // Lighting tailored for dark glossy chassis + metallic silver bezel + purple headphones
    const ambient = new THREE.AmbientLight(0xfff4dc, 0.75);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
    keyLight.position.set(3.2, 4.5, 5.0);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88ccff, 0.85);
    rimLight.position.set(-4.0, 2.5, -2.0);
    this.scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x52e0ff, 0.6, 8);
    fillLight.position.set(0, -1.2, 3.0);
    this.scene.add(fillLight);

    // Root & articulated joints
    this.root = new THREE.Group();
    this.root.position.set(0, -0.35, 0);
    this.scene.add(this.root);

    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.62, 0);
    this.bodyGroup.add(this.headGroup);

    this.leftLegPivot = new THREE.Group();
    this.leftLegPivot.position.set(-0.34, 0.0, 0);
    this.bodyGroup.add(this.leftLegPivot);

    this.rightLegPivot = new THREE.Group();
    this.rightLegPivot.position.set(0.34, 0.0, 0);
    this.bodyGroup.add(this.rightLegPivot);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hitMeshes = [];
    this.headHitMeshes = [];
    this.brotherMeshes = [];

    // Dynamic CanvasTexture for Mooz's face screen
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 420;
    this.faceCtx = this.faceCanvas.getContext('2d');
    this.faceTexture = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTexture.colorSpace = THREE.SRGBColorSpace;
    this.faceTexture.minFilter = THREE.LinearFilter;
    this.faceTexture.magFilter = THREE.LinearFilter;
    this._lastFaceKey = '';
    this.displayMode = 'eyes'; // 'eyes' | 'image' | 'tictactoe' | 'snake' | 'pong' | 'simon' | 'rps'
    this.displayImage = null;
    this.displayCaption = '';
    this.displayVersion = 0;
    this.tttState = null;
    this.gameState = null;
    this.pomodoroHud = null;
    this.snowSplatUntil = 0;
    this.activeAccessory = 'none';

    this._buildMaterials();
    this._buildHead();
    this._buildHeadphones();
    this._buildLegs();
    this._buildShadowBlob();
    this._buildBoard();
    this._buildSickGear();
    this._buildAccessories();
    this._buildLittleBrother();
    this._buildFloatingIndicator();

    this.drawFace({ emotionConfig: null, lookX: 0, lookY: 0, blink: 0, isSleeping: false, talkLevel: 0 });
    this.resize(canvas.clientWidth || 320, canvas.clientHeight || 420);
  }

  _buildMaterials() {
    this.matShell = new THREE.MeshStandardMaterial({
      color: 0xffb300,
      roughness: 0.38,
      metalness: 0.12,
    });
    this.matDarkTrim = new THREE.MeshStandardMaterial({
      color: 0x4a3a1a,
      roughness: 0.5,
      metalness: 0.2,
    });
    this.matBezel = new THREE.MeshStandardMaterial({
      color: 0x7a5420, roughness: 0.3,
      metalness: 0.45,
    });
    this.matScreen = new THREE.MeshStandardMaterial({
      map: this.faceTexture,
      emissiveMap: this.faceTexture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.95,
      roughness: 0.14,
      metalness: 0.12,
    });
    this.matPurple = new THREE.MeshStandardMaterial({
      color: 0xe0a800,
      roughness: 0.36,
      metalness: 0.28,
    });
    this.matPurpleDark = new THREE.MeshStandardMaterial({
      color: 0x8a5a1c,
      roughness: 0.45,
      metalness: 0.22,
    });
    this.matCyanAccent = new THREE.MeshStandardMaterial({
      color: 0x8bc34a, emissive: 0x5a9e1f,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.3,
    });
  }

  _registerMesh(mesh, isHead = false, isBrother = false) {
    this.meshCount++;
    this.hitMeshes.push(mesh);
    if (isHead) this.headHitMeshes.push(mesh);
    if (isBrother) this.brotherMeshes.push(mesh);
    return mesh;
  }

  _buildHead() {
    // Outer dark-grey rounded head shell
    const headShellGeo = createRoundedBoxGeometry(1.52, 1.32, 0.96, 0.36, 0.08, 12);
    const headShell = new THREE.Mesh(headShellGeo, this.matShell);
    this.headGroup.add(this._registerMesh(headShell, true));

    // Inner recessed silver bezel ring
    const bezelGeo = createRoundedBoxGeometry(1.32, 1.12, 0.14, 0.29, 0.035, 12);
    const bezel = new THREE.Mesh(bezelGeo, this.matBezel);
    bezel.position.set(0, 0.0, 0.445);
    this.headGroup.add(this._registerMesh(bezel, true));

    // Glossy black screen plane with dynamic eye CanvasTexture
    const screenShape = new THREE.Shape();
    const sw = 1.18;
    const sh = 0.98;
    const sr = 0.23;
    const sx = -sw / 2;
    const sy = -sh / 2;
    screenShape.moveTo(sx + sr, sy);
    screenShape.lineTo(sx + sw - sr, sy);
    screenShape.quadraticCurveTo(sx + sw, sy, sx + sw, sy + sr);
    screenShape.lineTo(sx + sw, sy + sh - sr);
    screenShape.quadraticCurveTo(sx + sw, sy + sh, sx + sw - sr, sy + sh);
    screenShape.lineTo(sx + sr, sy + sh);
    screenShape.quadraticCurveTo(sx, sy + sh, sx, sy + sh - sr);
    screenShape.lineTo(sx, sy + sr);
    screenShape.quadraticCurveTo(sx, sy, sx + sr, sy);

    const screenGeo = new THREE.ShapeGeometry(screenShape, 10);
    // Normalize UVs cleanly to [0, 1]
    const posAttr = screenGeo.attributes.position;
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      uvs[i * 2] = (posAttr.getX(i) + sw / 2) / sw;
      uvs[i * 2 + 1] = (posAttr.getY(i) + sh / 2) / sh;
    }
    screenGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const screenMesh = new THREE.Mesh(screenGeo, this.matScreen);
    screenMesh.position.set(0, 0.0, 0.525);
    this.headGroup.add(this._registerMesh(screenMesh, true));

    // Subtle tiny front camera lens above eyes
    const camOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 16), this.matDarkTrim);
    camOuter.rotation.x = Math.PI / 2;
    camOuter.position.set(0, 0.43, 0.52);
    this.headGroup.add(this._registerMesh(camOuter, true));

    const camGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.034, 14),
      new THREE.MeshStandardMaterial({ color: 0x1d4058, roughness: 0.1, metalness: 0.9 })
    );
    camGlass.rotation.x = Math.PI / 2;
    camGlass.position.set(0, 0.43, 0.522);
    this.headGroup.add(this._registerMesh(camGlass, true));
    this.meshCount++;

    // Small chin microphone slot
    const micSlot = new THREE.Mesh(createRoundedBoxGeometry(0.22, 0.04, 0.04, 0.015, 0.006, 6), this.matDarkTrim);
    micSlot.position.set(0, -0.585, 0.46);
    this.headGroup.add(this._registerMesh(micSlot, true));
  }

  _buildHeadphones() {
    // Sleek purple & glowing cyan over-ear headphones matching the reference photo
    const matHpPurple = new THREE.MeshStandardMaterial({
      color: 0xffc400,
      roughness: 0.34,
      metalness: 0.25,
    });
    const matHpPurpleDark = new THREE.MeshStandardMaterial({
      color: 0x7a5418,
      roughness: 0.5,
      metalness: 0.18,
    });
    this.matHpMain = matHpPurple;
    this.matHpDark = matHpPurpleDark;
    const matHpCyan = new THREE.MeshStandardMaterial({
      color: 0x35e0ff,
      emissive: 0x00b8ff,
      emissiveIntensity: 0.75,
      roughness: 0.22,
      metalness: 0.2,
    });
    this.matHpCyan = matHpCyan;

    // Smooth arching headband over the top of the head
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.84, 0.08, 0),
      new THREE.Vector3(-0.80, 0.50, 0),
      new THREE.Vector3(-0.46, 0.90, 0),
      new THREE.Vector3(0.0, 0.99, 0),
      new THREE.Vector3(0.46, 0.90, 0),
      new THREE.Vector3(0.80, 0.50, 0),
      new THREE.Vector3(0.84, 0.08, 0),
    ]);
    const bandGeo = new THREE.TubeGeometry(archCurve, 44, 0.052, 14, false);
    const band = new THREE.Mesh(bandGeo, matHpPurple);
    band.scale.set(1, 1, 1.55); // sleek flat-wide headband profile
    this.headGroup.add(this._registerMesh(band, true));

    // Inner dark padded cushion strip underneath the headband arch
    const padCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 0.85, 0),
      new THREE.Vector3(0.0, 0.94, 0),
      new THREE.Vector3(0.42, 0.85, 0),
    ]);
    const padGeo = new THREE.TubeGeometry(padCurve, 22, 0.036, 10, false);
    const pad = new THREE.Mesh(padGeo, matHpPurpleDark);
    pad.scale.set(1, 1, 1.35);
    this.headGroup.add(this._registerMesh(pad, true));

    // Cyan accent sleeves on both upper shoulders of the headband (matching photo)
    for (const side of [-1, 1]) {
      const accentCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.56, 0.82, 0),
        new THREE.Vector3(side * 0.44, 0.90, 0),
        new THREE.Vector3(side * 0.34, 0.94, 0),
      ]);
      const accentGeo = new THREE.TubeGeometry(accentCurve, 12, 0.056, 12, false);
      const accent = new THREE.Mesh(accentGeo, matHpCyan);
      accent.scale.set(1, 1, 1.58);
      this.headGroup.add(this._registerMesh(accent, true));
    }

    // Left & right oval over-ear cups with glowing cyan trim ring
    for (const side of [-1, 1]) {
      const cupGroup = new THREE.Group();
      cupGroup.position.set(side * 0.83, 0.02, 0);

      // Soft dark cushion hugging the head
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.30, 0.11, 24), matHpPurpleDark);
      cushion.rotation.z = Math.PI / 2;
      cushion.scale.set(1.26, 1, 1.02);
      cushion.position.x = -side * 0.04;
      cupGroup.add(this._registerMesh(cushion, true));

      // Sculpted purple outer earcup shell
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.30, 0.14, 24), matHpPurple);
      shell.rotation.z = Math.PI / 2;
      shell.scale.set(1.24, 1, 1.0);
      shell.position.x = side * 0.04;
      cupGroup.add(this._registerMesh(shell, true));

      // Glowing cyan ring accent around the outer earcup
      const cyanRing = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.026, 12, 32), matHpCyan);
      cyanRing.rotation.y = Math.PI / 2;
      cyanRing.scale.set(0.98, 1.22, 1.0);
      cyanRing.position.x = side * 0.065;
      cupGroup.add(this._registerMesh(cyanRing, true));

      // Outer rounded cap
      const outerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.23, 0.07, 22), matHpPurple);
      outerCap.rotation.z = Math.PI / 2;
      outerCap.scale.set(1.22, 1, 0.98);
      outerCap.position.x = side * 0.105;
      cupGroup.add(this._registerMesh(outerCap, true));

      // Vertical glowing cyan slit accent on outer shell
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.04), matHpCyan);
      slit.position.set(side * 0.135, 0.0, 0.02);
      cupGroup.add(this._registerMesh(slit, true));

      this.headGroup.add(cupGroup);
    }
  }

  _buildLegs() {
    for (const pivot of [this.leftLegPivot, this.rightLegPivot]) {
      // Upper vertical leg strut
      const leg = new THREE.Mesh(createRoundedBoxGeometry(0.28, 0.68, 0.44, 0.08, 0.025, 8), this.matShell);
      leg.position.set(0, -0.32, 0.02);
      pivot.add(this._registerMesh(leg, false));

      // Subtle purple indicator line on front lower leg
      const indicator = new THREE.Mesh(createRoundedBoxGeometry(0.04, 0.10, 0.04, 0.01, 0.005, 4), this.matPurple);
      indicator.position.set(0, -0.50, 0.235);
      pivot.add(this._registerMesh(indicator, false));

      // Blocky rounded foot
      const foot = new THREE.Mesh(createRoundedBoxGeometry(0.62, 0.24, 0.78, 0.08, 0.025, 8), this.matDarkTrim);
      foot.position.set(0, -0.66, 0.14);
      pivot.add(this._registerMesh(foot, false));

      // Foot upper bumper block
      const ankle = new THREE.Mesh(createRoundedBoxGeometry(0.54, 0.22, 0.50, 0.07, 0.02, 8), this.matShell);
      ankle.position.set(0, -0.52, -0.02);
      pivot.add(this._registerMesh(ankle, false));

      // Purple sole trim (matching Mooz image)
      const sole = new THREE.Mesh(createRoundedBoxGeometry(0.65, 0.075, 0.81, 0.05, 0.015, 8), this.matPurple);
      sole.position.set(0, -0.77, 0.14);
      pivot.add(this._registerMesh(sole, false));
    }
  }

  _buildShadowBlob() {
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const ctx = shadowCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(shadowCanvas);
    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.9),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.set(0, -0.84, 0.1);
    this.root.add(this.shadowMesh);
  }

  _buildBoard() {
    // Original hover charging board: rounded slab with glowing green edge strip
    this.boardGroup = new THREE.Group();
    this.boardX = 3.2;
    this.boardTargetX = 3.2;
    const slab = new THREE.Mesh(createRoundedBoxGeometry(1.7, 0.1, 1.0, 0.04, 0.02, 8), this.matDarkTrim);
    this.boardGroup.add(slab);
    const strip = new THREE.Mesh(createRoundedBoxGeometry(1.5, 0.03, 0.04, 0.01, 0.005, 4), this.matCyanAccent);
    strip.position.set(0, 0.0, 0.5);
    this.boardGroup.add(strip);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.2),
      new THREE.MeshBasicMaterial({ color: 0xfff176, transparent: true, opacity: 0.16, depthWrite: false })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.08;
    this.boardGroup.add(glow);
    this.boardGroup.position.set(this.boardX, -0.88, 0.1);
    this.boardGroup.visible = false;
    this.root.add(this.boardGroup);
    this.meshCount += 3;
  }

  /** Slide the board in (true) or out (false). */
  setBoard(on) {
    this.boardTargetX = on ? 0 : 3.2;
    if (on) this.boardGroup.visible = true;
  }

  /** Returns 0..1 how far the board has arrived. */
  updateBoard(dt) {
    const k = Math.min(1, dt * 3.2);
    this.boardX += (this.boardTargetX - this.boardX) * k;
    this.boardGroup.position.x = this.boardX;
    this.boardGroup.position.y = -0.88 + Math.sin(performance.now() / 420) * 0.015 * (this.boardTargetX === 0 ? 1 : 0);
    if (this.boardTargetX > 3 && this.boardX > 3.0) this.boardGroup.visible = false;
    return Math.max(0, Math.min(1, 1 - Math.abs(this.boardX) / 3.2));
  }

  _buildSickGear() {
    // 1. Cozy fever ice-pack bag sitting on top of Mooz's head
    this.icePackGroup = new THREE.Group();
    const matIceBlue = new THREE.MeshStandardMaterial({ color: 0x4fc3f7, roughness: 0.35, metalness: 0.1 });
    const matIceWhite = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.4, metalness: 0.05 });
    const matRedCross = new THREE.MeshStandardMaterial({ color: 0xe53935, roughness: 0.35, metalness: 0.1 });

    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 0.18, 18), matIceBlue);
    bag.scale.set(1.05, 1.0, 0.85);
    bag.position.set(0, 0.09, 0.06);
    this.icePackGroup.add(bag);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.04, 10, 20), matIceWhite);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.03, 0.06);
    rim.scale.set(1.05, 0.85, 1.0);
    this.icePackGroup.add(rim);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), matIceWhite);
    cap.position.set(0, 0.20, 0.06);
    this.icePackGroup.add(cap);

    // Cute medical cross badge on front of ice pack
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.03), matRedCross);
    crossH.position.set(0, 0.10, 0.35);
    this.icePackGroup.add(crossH);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.03), matRedCross);
    crossV.position.set(0, 0.10, 0.35);
    this.icePackGroup.add(crossV);

    this.icePackGroup.position.set(0.0, 0.65, 0.10);
    this.icePackGroup.scale.set(0.84, 0.84, 0.84);
    this.icePackGroup.rotation.z = -0.09;
    this.icePackGroup.visible = false;
    this.headGroup.add(this.icePackGroup);

    // 2. Cozy striped blue-and-white patient scarf wrapped under Mooz's chin
    this.scarfGroup = new THREE.Group();
    const matScarfBlue = new THREE.MeshStandardMaterial({ color: 0x90caf9, roughness: 0.85, metalness: 0.0 });
    const matScarfWhite = new THREE.MeshStandardMaterial({ color: 0xf5f9ff, roughness: 0.85, metalness: 0.0 });

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.11, 12, 24), matScarfBlue);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1.06, 0.72, 1.0);
    collar.position.set(0, 0.0, 0.04);
    this.scarfGroup.add(collar);

    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.045, 10, 24), matScarfWhite);
    stripe.rotation.x = Math.PI / 2;
    stripe.scale.set(1.06, 0.72, 1.0);
    stripe.position.set(0, 0.0, 0.04);
    this.scarfGroup.add(stripe);

    const tail = new THREE.Mesh(createRoundedBoxGeometry(0.24, 0.50, 0.09, 0.05, 0.02, 6), matScarfBlue);
    tail.position.set(0.32, -0.26, 0.52);
    tail.rotation.z = 0.16;
    this.scarfGroup.add(tail);

    const tailStripe = new THREE.Mesh(createRoundedBoxGeometry(0.25, 0.08, 0.10, 0.02, 0.01, 4), matScarfWhite);
    tailStripe.position.set(0.35, -0.40, 0.52);
    tailStripe.rotation.z = 0.16;
    this.scarfGroup.add(tailStripe);

    this.scarfGroup.visible = false;
    this.bodyGroup.add(this.scarfGroup);
    this.meshCount += 9;
  }

  setSickGear(visible) {
    const show = Boolean(visible);
    if (this.icePackGroup) this.icePackGroup.visible = show;
    if (this.scarfGroup) this.scarfGroup.visible = show;
    if (this.bIcePackGroup) this.bIcePackGroup.visible = show;
    if (this.bScarfGroup) this.bScarfGroup.visible = show;
  }

  _buildAccessories() {
    this.accessories = {};

    // 1. Cool Summer Sunglasses
    const sg = new THREE.Group();
    const matLens = new THREE.MeshStandardMaterial({ color: 0x0b1020, roughness: 0.08, metalness: 0.85 });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.25, metalness: 0.7 });
    const matGloss = new THREE.MeshBasicMaterial({ color: 0x55d8ff, transparent: true, opacity: 0.22 });
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(createRoundedBoxGeometry(0.46, 0.28, 0.05, 0.06, 0.015, 6), matFrame);
      frame.position.set(side * 0.26, 0.04, 0.56);
      sg.add(frame);
      const lens = new THREE.Mesh(createRoundedBoxGeometry(0.39, 0.21, 0.055, 0.04, 0.01, 6), matLens);
      lens.position.set(side * 0.26, 0.04, 0.565);
      sg.add(lens);
      const sheen = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.19), matGloss);
      sheen.position.set(side * 0.26 - 0.08, 0.04, 0.598);
      sheen.rotation.z = -0.35;
      sg.add(sheen);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.045), matFrame);
    bridge.position.set(0, 0.09, 0.565);
    sg.add(bridge);
    sg.visible = false;
    this.headGroup.add(sg);
    this.accessories.sunglasses = sg;

    // 2. Spring Flower Crown
    const fc = new THREE.Group();
    const matStem = new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.6 });
    const vine = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.036, 10, 28), matStem);
    vine.rotation.x = Math.PI / 2;
    vine.scale.set(1.06, 0.75, 1);
    vine.position.set(0, 0.58, 0.14);
    fc.add(vine);
    const flowerCols = [0xff80ab, 0xffe082, 0xffffff, 0xf48fb1, 0xffab91];
    for (let i = 0; i < 5; i++) {
      const ang = -0.82 + i * 0.41;
      const fx = Math.sin(ang) * 0.56;
      const fz = Math.cos(ang) * 0.44 + 0.08;
      const blossom = new THREE.Group();
      const matPetal = new THREE.MeshStandardMaterial({ color: flowerCols[i], roughness: 0.45 });
      for (let p = 0; p < 5; p++) {
        const pa = (p * Math.PI * 2) / 5;
        const pet = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), matPetal);
        pet.scale.set(1, 0.55, 1);
        pet.position.set(Math.cos(pa) * 0.06, Math.sin(pa) * 0.06, 0);
        blossom.add(pet);
      }
      const center = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xffd54f, roughness: 0.35 })
      );
      blossom.add(center);
      blossom.position.set(fx, 0.60, fz);
      blossom.rotation.y = ang;
      fc.add(blossom);
    }
    fc.visible = false;
    this.headGroup.add(fc);
    this.accessories.flowerCrown = fc;

    // 3. Festive Party Hat
    const ph = new THREE.Group();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.58, 18),
      new THREE.MeshStandardMaterial({ color: 0xff4081, roughness: 0.4 })
    );
    cone.position.y = 0.28;
    ph.add(cone);
    const brim = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.04, 10, 22),
      new THREE.MeshStandardMaterial({ color: 0xffeb3b, roughness: 0.35 })
    );
    brim.rotation.x = Math.PI / 2;
    ph.add(brim);
    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x29e6ff, emissive: 0x00b0ff, emissiveIntensity: 0.4 })
    );
    pom.position.y = 0.59;
    ph.add(pom);
    ph.position.set(0.18, 0.66, 0.08);
    ph.rotation.z = -0.22;
    ph.visible = false;
    this.headGroup.add(ph);
    this.accessories.partyHat = ph;

    // 4. Cozy Winter Beanie
    const wb = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0x1e88e5, roughness: 0.85 })
    );
    dome.scale.set(1.12, 0.62, 0.82);
    dome.position.set(0, 0.56, 0.04);
    wb.add(dome);
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.09, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0xf0f7ff, roughness: 0.9 })
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.12, 0.82, 1);
    cuff.position.set(0, 0.57, 0.04);
    wb.add(cuff);
    const wbPom = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf5faff, roughness: 0.9 })
    );
    wbPom.position.set(0, 0.94, 0.02);
    wb.add(wbPom);
    wb.visible = false;
    this.headGroup.add(wb);
    this.accessories.winterBeanie = wb;
    this.meshCount += 18;
  }

  setAccessory(name = 'none') {
    this.activeAccessory = this.accessories && this.accessories[name] ? name : 'none';
    if (this.accessories) {
      for (const [key, grp] of Object.entries(this.accessories)) {
        grp.visible = key === this.activeAccessory;
      }
    }
    if (this.bAccessories) {
      for (const [key, grp] of Object.entries(this.bAccessories)) {
        grp.visible = key === this.activeAccessory;
      }
    }
  }

  setHeadphoneColor(colorKey = 'yellow') {
    const map = {
      yellow: [0xffc400, 0x7a5418, 0x35e0ff, 0x00b8ff],
      purple: [0x5646a8, 0x362c6e, 0x35e0ff, 0x00b8ff],
      cyan: [0x00b8d4, 0x006064, 0xffe082, 0xffc107],
      red: [0xe53935, 0x7f1816, 0xffeb3b, 0xffc107],
      green: [0x43a047, 0x1b5e20, 0xb9f6ca, 0x00e676],
      pink: [0xec407a, 0x880e4f, 0x80deea, 0x00e5ff],
    };
    const [main, dark, acc, em] = map[colorKey] || map.yellow;
    if (this.matHpMain) this.matHpMain.color.setHex(main);
    if (this.matHpDark) this.matHpDark.color.setHex(dark);
    if (this.matHpCyan) {
      this.matHpCyan.color.setHex(acc);
      this.matHpCyan.emissive.setHex(em);
    }
  }

  setFaceGameState(mode, state) {
    this.displayMode = mode;
    this.gameState = state;
    this.displayVersion++;
    this._lastFaceKey = '';
  }

  setPomodoroHud(hud) {
    this.pomodoroHud = hud;
    this._lastFaceKey = '';
  }

  _buildLittleBrother() {
    // Blue: Mooz's mischievous little blue brother with full parity!
    this.brotherVisible = true;
    this.brotherBaseX = -1.18;
    this.brotherBaseZ = 0.28;
    this.brotherPrank = null;

    this.brotherGroup = new THREE.Group();
    this.brotherGroup.position.set(this.brotherBaseX, -0.52, this.brotherBaseZ);
    this.brotherGroup.scale.set(0.46, 0.46, 0.46);
    this.brotherGroup.rotation.y = 0.28;

    this.brotherBody = new THREE.Group();
    this.brotherGroup.add(this.brotherBody);

    this.brotherHead = new THREE.Group();
    this.brotherHead.position.set(0, 0.62, 0);
    this.brotherBody.add(this.brotherHead);

    const matBlueShell = new THREE.MeshStandardMaterial({ color: 0x1e88e5, roughness: 0.36, metalness: 0.14 });
    const matBlueDark = new THREE.MeshStandardMaterial({ color: 0x0d3b66, roughness: 0.48, metalness: 0.22 });
    const matBlueHp = new THREE.MeshStandardMaterial({ color: 0x1565c0, roughness: 0.32, metalness: 0.28 });
    const matBlueCyan = new THREE.MeshStandardMaterial({
      color: 0x7ce8ff,
      emissive: 0x29c5ff,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    this.matBlueHp = matBlueHp;
    this.matBlueCyan = matBlueCyan;

    // Dynamic full-expression face canvas for Blue
    this.bFaceCanvas = document.createElement('canvas');
    this.bFaceCanvas.width = 256;
    this.bFaceCanvas.height = 210;
    this.bFaceCtx = this.bFaceCanvas.getContext('2d');
    this.bFaceTex = new THREE.CanvasTexture(this.bFaceCanvas);
    this.bFaceTex.colorSpace = THREE.SRGBColorSpace;
    this._bLastFaceKey = '';
    this._drawBrotherFace({ emotionConfig: null, lookX: 0, lookY: 0, blink: 0, isSleeping: false, talkLevel: 0, isSick: false });

    // Head shell + dark blue bezel + OLED face screen
    const headShell = new THREE.Mesh(createRoundedBoxGeometry(1.52, 1.32, 0.96, 0.38, 0.08, 10), matBlueShell);
    this.brotherHead.add(this._registerMesh(headShell, false, true));

    const bezel = new THREE.Mesh(createRoundedBoxGeometry(1.30, 1.10, 0.14, 0.30, 0.035, 10), matBlueDark);
    bezel.position.set(0, 0, 0.445);
    this.brotherHead.add(this._registerMesh(bezel, false, true));

    const screenGeo = new THREE.PlaneGeometry(1.12, 0.92);
    const screenMat = new THREE.MeshStandardMaterial({
      map: this.bFaceTex,
      emissiveMap: this.bFaceTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.95,
      roughness: 0.14,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0, 0.525);
    this.brotherHead.add(this._registerMesh(screenMesh, false, true));

    // Matching blue over-ear headphones with glowing ice-cyan accents
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.84, 0.08, 0),
      new THREE.Vector3(-0.80, 0.50, 0),
      new THREE.Vector3(-0.46, 0.90, 0),
      new THREE.Vector3(0.0, 0.99, 0),
      new THREE.Vector3(0.46, 0.90, 0),
      new THREE.Vector3(0.80, 0.50, 0),
      new THREE.Vector3(0.84, 0.08, 0),
    ]);
    const band = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 32, 0.056, 12, false), matBlueHp);
    band.scale.set(1, 1, 1.5);
    this.brotherHead.add(this._registerMesh(band, false, true));

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.16, 20), matBlueHp);
      cup.rotation.z = Math.PI / 2;
      cup.scale.set(1.22, 1, 1);
      cup.position.set(side * 0.85, 0.02, 0);
      this.brotherHead.add(this._registerMesh(cup, false, true));

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.026, 10, 24), matBlueCyan);
      ring.rotation.y = Math.PI / 2;
      ring.scale.set(0.96, 1.2, 1);
      ring.position.set(side * 0.91, 0.02, 0);
      this.brotherHead.add(this._registerMesh(ring, false, true));
    }

    // Little stubby blue legs & navy boots
    this.brotherLeftLeg = new THREE.Group();
    this.brotherLeftLeg.position.set(-0.32, 0, 0);
    this.brotherRightLeg = new THREE.Group();
    this.brotherRightLeg.position.set(0.32, 0, 0);
    this.brotherBody.add(this.brotherLeftLeg);
    this.brotherBody.add(this.brotherRightLeg);

    for (const legPivot of [this.brotherLeftLeg, this.brotherRightLeg]) {
      const leg = new THREE.Mesh(createRoundedBoxGeometry(0.28, 0.56, 0.42, 0.08, 0.02, 6), matBlueShell);
      leg.position.set(0, -0.26, 0.02);
      legPivot.add(this._registerMesh(leg, false, true));
      const boot = new THREE.Mesh(createRoundedBoxGeometry(0.58, 0.24, 0.72, 0.08, 0.02, 6), matBlueDark);
      boot.position.set(0, -0.56, 0.12);
      legPivot.add(this._registerMesh(boot, false, true));
      const sole = new THREE.Mesh(createRoundedBoxGeometry(0.61, 0.07, 0.75, 0.04, 0.01, 6), matBlueHp);
      sole.position.set(0, -0.68, 0.12);
      legPivot.add(this._registerMesh(sole, false, true));
    }

    // Mini sick gear for Blue (mirrors Mooz's fever ice-pack & scarf)
    this.bIcePackGroup = new THREE.Group();
    const matBIce = new THREE.MeshStandardMaterial({ color: 0x81d4fa, roughness: 0.35 });
    const matBIceW = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.4 });
    const matBRed = new THREE.MeshStandardMaterial({ color: 0xe53935, roughness: 0.35 });
    const bBag = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 0.18, 14), matBIce);
    bBag.scale.set(1.05, 1.0, 0.85);
    bBag.position.set(0, 0.09, 0.06);
    this.bIcePackGroup.add(bBag);
    const bCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.03), matBRed);
    bCrossH.position.set(0, 0.10, 0.35);
    this.bIcePackGroup.add(bCrossH);
    const bCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.03), matBRed);
    bCrossV.position.set(0, 0.10, 0.35);
    this.bIcePackGroup.add(bCrossV);
    const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), matBIceW);
    bCap.position.set(0, 0.20, 0.06);
    this.bIcePackGroup.add(bCap);
    this.bIcePackGroup.position.set(0.0, 0.65, 0.10);
    this.bIcePackGroup.scale.set(0.82, 0.82, 0.82);
    this.bIcePackGroup.rotation.z = -0.1;
    this.bIcePackGroup.visible = false;
    this.brotherHead.add(this.bIcePackGroup);

    this.bScarfGroup = new THREE.Group();
    const bCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.11, 10, 20),
      new THREE.MeshStandardMaterial({ color: 0xe3f2fd, roughness: 0.85 })
    );
    bCollar.rotation.x = Math.PI / 2;
    bCollar.scale.set(1.05, 0.72, 1);
    this.bScarfGroup.add(bCollar);
    const bTail = new THREE.Mesh(
      createRoundedBoxGeometry(0.22, 0.46, 0.08, 0.04, 0.015, 5),
      new THREE.MeshStandardMaterial({ color: 0xbbdefb, roughness: 0.85 })
    );
    bTail.position.set(-0.30, -0.24, 0.50);
    bTail.rotation.z = -0.16;
    this.bScarfGroup.add(bTail);
    this.bScarfGroup.visible = false;
    this.brotherBody.add(this.bScarfGroup);

    // Clone Mooz's wardrobe accessories neatly onto Blue's head so both wear outfits together!
    this.bAccessories = {};
    if (this.accessories) {
      for (const [key, grp] of Object.entries(this.accessories)) {
        const clone = grp.clone(true);
        clone.visible = key === this.activeAccessory;
        this.brotherHead.add(clone);
        this.bAccessories[key] = clone;
      }
    }

    this.scene.add(this.brotherGroup);
    this.meshCount += 20;
  }

  _drawBrotherFace({ emotionConfig = null, lookX = 0, lookY = 0, blink = 0, isSleeping = false, talkLevel = 0, isSick = false } = {}) {
    const shape = emotionConfig?.shape || 'roundRect';
    const qLookX = Math.round(lookX * 40);
    const qLookY = Math.round(lookY * 40);
    const qBlink = Math.round(blink * 10);
    const qTalk = Math.round(talkLevel * 8);
    const key = `${shape}|${qLookX}|${qLookY}|${qBlink}|${isSleeping ? 1 : 0}|${qTalk}|${isSick ? 1 : 0}`;
    if (key === this._bLastFaceKey) return;
    this._bLastFaceKey = key;

    const ctx = this.bFaceCtx;
    const W = this.bFaceCanvas.width;
    const H = this.bFaceCanvas.height;
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2 + lookX * 22;
    const cy = H * 0.50 - lookY * 14;
    const eyeGap = 44;
    const baseW = 54 * (emotionConfig?.scaleX || 1);
    const blinkFactor = Math.max(0.08, 1 - blink);
    const baseH = 52 * (emotionConfig?.scaleY || 1) * blinkFactor;

    ctx.save();
    ctx.strokeStyle = '#7ce8ff';
    ctx.fillStyle = '#7ce8ff';
    ctx.shadowColor = '#29c5ff';
    ctx.shadowBlur = isSleeping ? 8 : 16;

    for (const side of [-1, 1]) {
      const ex = cx + side * eyeGap;
      const ey = cy;
      ctx.save();
      ctx.translate(ex, ey);

      if (isSleeping || shape === 'sleepy' || blink > 0.85) {
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -4, 21, Math.PI * 0.18, Math.PI * 0.82);
        ctx.stroke();
      } else if (shape === 'happyArc') {
        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 11, 22, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else if (shape === 'heart') {
        drawHeart(ctx, 0, 2, 34);
        ctx.fill();
      } else if (shape === 'star') {
        ctx.beginPath();
        for (let p = 0; p < 10; p++) {
          const r = p % 2 === 0 ? 27 : 12;
          const a = (p * Math.PI) / 5 - Math.PI / 2;
          if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else if (shape === 'wink') {
        if (side === -1) {
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 10, 21, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        } else {
          drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, baseW / 2);
          ctx.fill();
        }
      } else if (shape === 'dizzy') {
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-18, -17); ctx.lineTo(18, 17);
        ctx.moveTo(18, -17); ctx.lineTo(-18, 17);
        ctx.stroke();
      } else if (shape === 'cool') {
        drawRoundedRectPath(ctx, -baseW * 0.56, -10, baseW * 1.12, 20, 8);
        ctx.fill();
      } else if (shape === 'confused') {
        if (side === -1) {
          drawRoundedRectPath(ctx, -baseW * 0.45, -7, baseW * 0.9, 14, 6);
          ctx.fill();
        } else {
          drawRoundedRectPath(ctx, -baseW * 0.55, -baseH * 0.62, baseW * 1.1, baseH * 1.24, baseW / 2);
          ctx.fill();
        }
      } else if (shape === 'shy') {
        drawRoundedRectPath(ctx, -baseW * 0.42, -baseH * 0.34 + 5, baseW * 0.84, baseH * 0.68, baseW * 0.34);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 118, 168, 0.72)';
        ctx.shadowColor = '#ff4d94';
        ctx.beginPath();
        ctx.ellipse(side * 5, 34, 15, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7ce8ff';
        ctx.shadowColor = '#29c5ff';
      } else if (shape === 'laughing') {
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-22, 12); ctx.lineTo(0, -13); ctx.lineTo(22, 12);
        ctx.stroke();
      } else if (shape === 'scared') {
        drawRoundedRectPath(ctx, -baseW * 0.54, -baseH * 0.56, baseW * 1.08, baseH * 1.12, baseW * 0.48);
        ctx.fill();
        ctx.fillStyle = '#070a14';
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7ce8ff';
        ctx.shadowColor = '#29c5ff';
      } else if (shape === 'proud') {
        ctx.rotate(side * -0.14);
        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 9, 20, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else if (shape === 'thinking') {
        drawRoundedRectPath(ctx, -baseW * 0.44 + 4, -baseH * 0.44 - 8, baseW * 0.88, baseH * 0.88, baseW * 0.4);
        ctx.fill();
        if (side === 1) {
          ctx.beginPath();
          ctx.arc(28, -36, 4, 0, Math.PI * 2);
          ctx.arc(40, -46, 5.5, 0, Math.PI * 2);
          ctx.arc(52, -57, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (shape === 'angry') {
        ctx.rotate(side * (emotionConfig?.tilt || 0.25));
        drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, 12);
        ctx.fill();
      } else if (shape === 'sad') {
        ctx.rotate(side * (emotionConfig?.tilt || -0.18));
        drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, 14);
        ctx.fill();
      } else if (shape === 'curious') {
        const s = side === 1 ? 1.16 : 0.86;
        drawRoundedRectPath(ctx, -(baseW * s) / 2, -(baseH * s) / 2, baseW * s, baseH * s, 16);
        ctx.fill();
      } else {
        drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, baseW / 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (talkLevel > 0.06 && !isSleeping) {
      const mw = 14 + talkLevel * 28;
      const mh = 5 + talkLevel * 9;
      drawRoundedRectPath(ctx, cx - mw / 2, cy + 44 - mh / 2, mw, mh, mh / 2);
      ctx.fill();
    }

    if (isSick && !isSleeping) {
      ctx.translate(W / 2 + 24, H - 46);
      ctx.rotate(-0.35);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#eef4ff';
      drawRoundedRectPath(ctx, -20, -5, 40, 10, 5);
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      drawRoundedRectPath(ctx, -16, -2.5, 26, 5, 2.5);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-16, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    this.bFaceTex.needsUpdate = true;
  }

  setBrotherVisible(visible) {
    this.brotherVisible = Boolean(visible);
    if (this.brotherGroup) this.brotherGroup.visible = this.brotherVisible;
    this.resize(this.canvas.clientWidth || 320, this.canvas.clientHeight || 420);
  }

  triggerBrotherPrank(type = 'giggle', durationSec = 2.4) {
    if (!this.brotherVisible) return;
    this.brotherPrank = { type, t: 0, duration: Math.max(1.2, durationSec) };
  }

  updateBrother(timeSec, dt = 0.033, moozState = 'idle', faceParams = {}) {
    if (!this.brotherGroup || !this.brotherVisible) return;

    const isEnergetic =
      moozState === 'dance' || moozState === 'jump' || moozState === 'wave' || moozState === 'chase';
    const isSleep = moozState === 'sleep';
    const isSick = Boolean(faceParams.isSick) || moozState === 'sick';
    const isSpin = moozState === 'spin';

    let x = this.brotherBaseX;
    let y = -0.52 + (isEnergetic ? Math.abs(Math.sin(timeSec * 8.5)) * 0.24 : Math.sin(timeSec * 2.4) * 0.03);
    let z = this.brotherBaseZ;
    let rotY = 0.28 + (isEnergetic ? Math.sin(timeSec * 4) * 0.25 : 0);
    let headZ = isEnergetic ? Math.sin(timeSec * 6.5) * 0.2 : Math.sin(timeSec * 1.6) * 0.06;
    let legSwing = isEnergetic || moozState === 'walk' ? Math.sin(timeSec * 8.5) * 0.4 : 0;
    let prankEmotion = null;

    if (isSpin) {
      rotY += timeSec * 7.5;
    } else if (isSleep) {
      y = -0.54 + Math.sin(timeSec * 1.2) * 0.015;
      headZ = 0.14;
    } else if (isSick) {
      x += Math.sin(timeSec * 22) * 0.015;
      headZ = Math.sin(timeSec * 14) * 0.05 - 0.08;
    }

    // Playful kid-like mischief animations
    if (this.brotherPrank) {
      this.brotherPrank.t += Math.min(0.1, dt);
      const u = Math.min(1, this.brotherPrank.t / this.brotherPrank.duration);
      const arc = Math.sin(u * Math.PI);
      const tp = this.brotherPrank.type;
      if (tp === 'bump') {
        x = this.brotherBaseX + arc * 0.48;
        y += Math.abs(Math.sin(u * Math.PI * 3)) * 0.16;
        prankEmotion = { shape: 'wink', scaleX: 1, scaleY: 1 };
      } else if (tp === 'spotlight') {
        x = this.brotherBaseX + arc * 0.85;
        z = this.brotherBaseZ + arc * 0.68;
        y += Math.abs(Math.sin(u * Math.PI * 4)) * 0.18;
        rotY = 0.05;
        prankEmotion = { shape: 'laughing', scaleX: 1.08, scaleY: 1 };
      } else if (tp === 'hide') {
        x = this.brotherBaseX + arc * 0.98;
        z = this.brotherBaseZ - arc * 1.02;
        headZ = Math.sin(u * Math.PI * 4) * 0.25;
        prankEmotion = { shape: 'wink', scaleX: 1, scaleY: 1 };
      } else if (tp === 'spin') {
        rotY = 0.28 + u * Math.PI * 4;
        y += arc * 0.22;
        prankEmotion = { shape: 'dizzy', scaleX: 1, scaleY: 1 };
      } else {
        // giggle
        y += Math.abs(Math.sin(u * Math.PI * 6)) * 0.24;
        headZ = Math.sin(u * Math.PI * 8) * 0.28;
        legSwing = Math.sin(u * Math.PI * 8) * 0.5;
        prankEmotion = { shape: 'laughing', scaleX: 1.08, scaleY: 1 };
      }
      if (u >= 1) this.brotherPrank = null;
    }

    this.brotherGroup.position.set(x, y, z);
    this.brotherGroup.rotation.y = rotY;
    this.brotherHead.rotation.z = headZ;
    this.brotherHead.rotation.y = (faceParams.lookX || 0) * 0.24;
    this.brotherHead.rotation.x = -(faceParams.lookY || 0) * 0.16;
    if (this.brotherLeftLeg && this.brotherRightLeg) {
      this.brotherLeftLeg.rotation.x = legSwing;
      this.brotherRightLeg.rotation.x = -legSwing;
    }
    if (this.matBlueCyan) {
      this.matBlueCyan.emissiveIntensity = faceParams.musicMode
        ? 0.55 + Math.abs(Math.sin(timeSec * 8)) * 0.9
        : isSick
          ? 0.5
          : 0.85;
    }

    const blinkCycle = timeSec % 4.2;
    const bBlink = blinkCycle > 4.02 ? 1 : faceParams.blink || 0;
    this._drawBrotherFace({
      emotionConfig: prankEmotion || faceParams.emotionConfig || null,
      lookX: faceParams.lookX || 0,
      lookY: faceParams.lookY || 0,
      blink: bBlink,
      isSleeping: isSleep,
      talkLevel: faceParams.talkLevel || 0,
      isSick,
    });
  }

  _buildFloatingIndicator() {
    // Small glowing cyan dot above headband that gently pulses when listening/speaking
    this.statusOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x53f3ff, transparent: true, opacity: 0 })
    );
    this.statusOrb.position.set(0, 1.72, 0.15);
    this.root.add(this.statusOrb);
  }

  setStatusOrb(visible, color = 0x53f3ff) {
    if (!this.statusOrb) return;
    this.statusOrb.material.opacity = visible ? 0.95 : 0;
    this.statusOrb.material.color.setHex(color);
  }

  /**
   * Show any image (data URL) directly on Mooz's face screen.
   */
  setFaceImage(dataUrl, caption = '') {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.displayImage = img;
        this.displayCaption = String(caption || '').slice(0, 48);
        this.displayMode = 'image';
        this.displayVersion++;
        this._lastFaceKey = '';
        resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = dataUrl;
    });
  }

  /**
   * Render a live Tic-Tac-Toe board directly on Mooz's face screen.
   */
  setTicTacToeBoard(tttSnapshot) {
    this.tttState = tttSnapshot;
    this.displayMode = 'tictactoe';
    this.displayVersion++;
    this._lastFaceKey = '';
  }

  /** Return Mooz's face screen back to normal animated blue eyes. */
  clearFaceDisplay() {
    this.displayMode = 'eyes';
    this.displayImage = null;
    this.displayCaption = '';
    this.tttState = null;
    this.snowSplatUntil = 0;
    this.displayVersion++;
    this._lastFaceKey = '';
  }

  /** Briefly show a cute snow splat smudge on Mooz's face screen after a snowball hit. */
  setSnowSplat(durationMs = 2800) {
    this.snowSplatUntil = performance.now() + Math.max(400, Number(durationMs) || 2800);
    this._lastFaceKey = '';
  }

  /**
   * Redraw the face screen CanvasTexture only when parameters visibly change.
   */
  drawFace({ emotionConfig, lookX = 0, lookY = 0, blink = 0, isSleeping = false, talkLevel = 0, charge = -1, isSick = false }) {
    const cfg = emotionConfig || {
      color: '#fff176',
      glow: '#ffd600',
      shape: 'roundRect',
      scaleX: 1,
      scaleY: 1,
      tilt: 0,
    };

    const qLookX = Math.round(lookX * 100);
    const qLookY = Math.round(lookY * 100);
    const qBlink = Math.round(blink * 20);
    const qTalk = Math.round(talkLevel * 10);
    const qCharge = charge < 0 ? -1 : Math.round(charge * 20);
    const hasSnowSplat = this.snowSplatUntil > performance.now();
    const pomKey = this.pomodoroHud ? `${this.pomodoroHud.phase}:${this.pomodoroHud.label}` : '';
    const key = `${this.displayMode}|${this.displayVersion}|${cfg.shape}|${cfg.color}|${qLookX}|${qLookY}|${qBlink}|${isSleeping ? 1 : 0}|${qTalk}|${qCharge}|${isSick ? 1 : 0}|${hasSnowSplat ? 1 : 0}|${pomKey}`;
    if (key === this._lastFaceKey) return;
    this._lastFaceKey = key;

    const ctx = this.faceCtx;
    const W = this.faceCanvas.width;
    const H = this.faceCanvas.height;

    // Deep glossy black background
    const bg = ctx.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H / 2, W * 0.65);
    bg.addColorStop(0, '#131620');
    bg.addColorStop(1, '#07080d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ---- MODE 1: Show any image / photo directly on Mooz's face screen ----
    if (this.displayMode === 'image' && this.displayImage) {
      const img = this.displayImage;
      const pad = 16;
      const maxW = W - pad * 2;
      const maxH = H - pad * 2 - (this.displayCaption ? 36 : 0);
      const scale = Math.min(maxW / img.width, maxH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (W - dw) / 2;
      const dy = pad + (maxH - dh) / 2;

      ctx.save();
      drawRoundedRectPath(ctx, dx, dy, dw, dh, 22);
      ctx.clip();
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      // Subtle glowing border
      ctx.save();
      ctx.strokeStyle = 'rgba(41, 182, 255, 0.55)';
      ctx.lineWidth = 4;
      drawRoundedRectPath(ctx, dx, dy, dw, dh, 22);
      ctx.stroke();
      ctx.restore();

      if (this.displayCaption) {
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
        drawRoundedRectPath(ctx, 28, H - 46, W - 56, 34, 12);
        ctx.fill();
        ctx.fillStyle = '#e8f4ff';
        ctx.font = 'bold 20px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.displayCaption, W / 2, H - 29);
        ctx.restore();
      }
      this.faceTexture.needsUpdate = true;
      return;
    }

    // ---- MODE 2: Live Tic-Tac-Toe directly on Mooz's face screen ----
    if (this.displayMode === 'tictactoe' && this.tttState) {
      const { board, winLine, status } = this.tttState;
      const gridSize = 310;
      const gx = (W - gridSize) / 2;
      const gy = 26;
      const cell = gridSize / 3;

      ctx.save();
      ctx.strokeStyle = 'rgba(41, 182, 255, 0.65)';
      ctx.shadowColor = '#0084ff';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(gx + i * cell, gy);
        ctx.lineTo(gx + i * cell, gy + gridSize);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(gx, gy + i * cell);
        ctx.lineTo(gx + gridSize, gy + i * cell);
        ctx.stroke();
      }
      ctx.restore();

      for (let i = 0; i < 9; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const cx = gx + col * cell + cell / 2;
        const cy = gy + row * cell + cell / 2;
        const mark = board[i];
        const isWinCell = winLine && winLine.includes(i);

        ctx.save();
        if (mark === 'X') {
          ctx.strokeStyle = isWinCell ? '#4dff88' : '#29b6ff';
          ctx.shadowColor = isWinCell ? '#00ff66' : '#0084ff';
          ctx.shadowBlur = 18;
          ctx.lineWidth = 13;
          ctx.lineCap = 'round';
          const r = 28;
          ctx.beginPath();
          ctx.moveTo(cx - r, cy - r);
          ctx.lineTo(cx + r, cy + r);
          ctx.moveTo(cx + r, cy - r);
          ctx.lineTo(cx - r, cy + r);
          ctx.stroke();
        } else if (mark === 'O') {
          ctx.strokeStyle = isWinCell ? '#4dff88' : '#ffd600';
          ctx.shadowColor = isWinCell ? '#00ff66' : '#ffb300';
          ctx.shadowBlur = 18;
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.arc(cx, cy, 30, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(160, 200, 255, 0.36)';
          ctx.font = 'bold 28px Segoe UI, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), cx, cy);
        }
        ctx.restore();
      }

      if (status) {
        ctx.save();
        ctx.fillStyle = '#e8f4ff';
        ctx.font = 'bold 22px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(status, W / 2, H - 36);
        ctx.restore();
      }
      this.faceTexture.needsUpdate = true;
      return;
    }

    // ---- MODE 3: Snake mini-game on Mooz's face screen ----
    if (this.displayMode === 'snake' && this.gameState) {
      const { cols, rows, snake, food, score, status } = this.gameState;
      const gx = 36;
      const gy = 26;
      const gw = W - 72;
      const gh = H - 92;
      const cw = gw / cols;
      const ch = gh / rows;
      ctx.strokeStyle = 'rgba(41, 182, 255, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(gx, gy, gw, gh);
      ctx.fillStyle = '#ffd600';
      ctx.shadowColor = '#ffb300';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(gx + (food.x + 0.5) * cw, gy + (food.y + 0.5) * ch, Math.min(cw, ch) * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      snake.forEach((seg, idx) => {
        ctx.fillStyle = idx === 0 ? '#55f0ff' : '#29b6ff';
        drawRoundedRectPath(ctx, gx + seg.x * cw + 2, gy + seg.y * ch + 2, cw - 4, ch - 4, 6);
        ctx.fill();
      });
      ctx.fillStyle = '#e8f4ff';
      ctx.font = 'bold 22px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(status || `Score: ${score}  (Arrow Keys)`, W / 2, H - 34);
      this.faceTexture.needsUpdate = true;
      return;
    }

    // ---- MODE 4: Pong mini-game on Mooz's face screen ----
    if (this.displayMode === 'pong' && this.gameState) {
      const { pY, aiY, bX, bY, pScore, aiScore, status } = this.gameState;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.setLineDash([12, 12]);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(W / 2, 22);
      ctx.lineTo(W / 2, H - 64);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#29b6ff';
      drawRoundedRectPath(ctx, 28, pY * (H - 80) + 12, 16, 84, 8);
      ctx.fill();
      ctx.fillStyle = '#ffd600';
      drawRoundedRectPath(ctx, W - 44, aiY * (H - 80) + 12, 16, 84, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#29b6ff';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(28 + bX * (W - 56), 24 + bY * (H - 104), 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e8f4ff';
      ctx.font = 'bold 24px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(status || `You ${pScore}  -  ${aiScore} Mooz`, W / 2, H - 32);
      this.faceTexture.needsUpdate = true;
      return;
    }

    // ---- MODE 5: Simon Says (Memory Lights) on Mooz's face screen ----
    if (this.displayMode === 'simon' && this.gameState) {
      const { activePad, round, status } = this.gameState;
      const pads = [
        { id: 1, x: 70, y: 38, w: 170, h: 145, base: '#b71c1c', lit: '#ff5252', label: '1' },
        { id: 2, x: 272, y: 38, w: 170, h: 145, base: '#1b5e20', lit: '#69f0ae', label: '2' },
        { id: 3, x: 70, y: 204, w: 170, h: 145, base: '#0d47a1', lit: '#40c4ff', label: '3' },
        { id: 4, x: 272, y: 204, w: 170, h: 145, base: '#f57f17', lit: '#ffee58', label: '4' },
      ];
      for (const pad of pads) {
        const isLit = activePad === pad.id;
        ctx.save();
        ctx.fillStyle = isLit ? pad.lit : pad.base;
        if (isLit) {
          ctx.shadowColor = pad.lit;
          ctx.shadowBlur = 30;
        }
        drawRoundedRectPath(ctx, pad.x, pad.y, pad.w, pad.h, 24);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = isLit ? '#111' : 'rgba(255,255,255,0.75)';
        ctx.font = 'bold 42px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pad.label, pad.x + pad.w / 2, pad.y + pad.h / 2);
        ctx.restore();
      }
      ctx.fillStyle = '#e8f4ff';
      ctx.font = 'bold 21px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(status || `Round ${round} — Keys 1-4`, W / 2, H - 30);
      this.faceTexture.needsUpdate = true;
      return;
    }

    // ---- MODE 6: Visual Rock-Paper-Scissors card ----
    if (this.displayMode === 'rps' && this.gameState) {
      const { userIcon, botIcon, label } = this.gameState;
      ctx.font = '88px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(userIcon, W * 0.28, H * 0.44);
      ctx.fillText(botIcon, W * 0.72, H * 0.44);
      ctx.fillStyle = '#29b6ff';
      ctx.font = 'bold 28px Segoe UI, sans-serif';
      ctx.fillText('VS', W * 0.5, H * 0.44);
      ctx.fillStyle = '#e8f4ff';
      ctx.font = 'bold 23px Segoe UI, sans-serif';
      ctx.fillText(label || '', W / 2, H - 56);
      this.faceTexture.needsUpdate = true;
      return;
    }

    // Subtle glass reflection streak
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.13, W * 0.36, H * 0.09, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const cx = W / 2 + lookX * 52;
    const cy = H * 0.50 - lookY * 32;
    const eyeGap = 86;
    const baseW = 122 * (cfg.scaleX || 1);
    const blinkFactor = Math.max(0.06, 1 - blink);
    const baseH = 98 * (cfg.scaleY || 1) * blinkFactor;

    ctx.save();
    ctx.shadowColor = cfg.glow;
    ctx.shadowBlur = isSleeping ? 12 : 28;
    ctx.fillStyle = cfg.color;
    ctx.strokeStyle = cfg.color;

    ctx.fillStyle = '#29b6ff';
    ctx.strokeStyle = '#29b6ff';
    ctx.shadowColor = '#0084ff';
    ctx.shadowBlur = isSleeping ? 12 : 28;

    for (const side of [-1, 1]) {
      const ex = cx + side * eyeGap;
      const ey = cy;

      ctx.save();
      ctx.translate(ex, ey);

      if (isSleeping || cfg.shape === 'sleepy' || blink > 0.86) {
        // Gentle closed sleeping arc / blink line
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -10, 44, Math.PI * 0.18, Math.PI * 0.82);
        ctx.stroke();
      } else if (cfg.shape === 'happyArc') {
        // Happy inverted arc / smiling eye
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 22, 46, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else if (cfg.shape === 'heart') {
        drawHeart(ctx, 0, 2, 74);
        ctx.fill();
      } else if (cfg.shape === 'angry') {
        ctx.rotate(side * (cfg.tilt || 0.25));
        drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, 24);
        ctx.fill();
      } else if (cfg.shape === 'sad') {
        ctx.rotate(side * (cfg.tilt || -0.18));
        drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, 28);
        ctx.fill();
      } else if (cfg.shape === 'curious') {
        const s = side === 1 ? 1.16 : 0.86;
        const w = baseW * s;
        const h = baseH * s;
        drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 30);
        ctx.fill();
      } else if (cfg.shape === 'star') {
        // Excited glowing 5-point star eyes
        ctx.beginPath();
        for (let p = 0; p < 10; p++) {
          const r = p % 2 === 0 ? 54 : 23;
          const a = (p * Math.PI) / 5 - Math.PI / 2;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else if (cfg.shape === 'wink') {
        if (side === -1) {
          ctx.lineWidth = 20;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 20, 44, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        } else {
          drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, baseW / 2);
          ctx.fill();
        }
      } else if (cfg.shape === 'dizzy') {
        // Bold X dizzy eyes
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-36, -34);
        ctx.lineTo(36, 34);
        ctx.moveTo(36, -34);
        ctx.lineTo(-36, 34);
        ctx.stroke();
      } else if (cfg.shape === 'cool') {
        // Sleek flat visor eyes
        drawRoundedRectPath(ctx, -baseW * 0.56, -20, baseW * 1.12, 40, 14);
        ctx.fill();
      } else if (cfg.shape === 'confused') {
        if (side === -1) {
          drawRoundedRectPath(ctx, -baseW * 0.45, -14, baseW * 0.9, 28, 12);
          ctx.fill();
        } else {
          drawRoundedRectPath(ctx, -baseW * 0.55, -baseH * 0.62, baseW * 1.1, baseH * 1.24, baseW / 2);
          ctx.fill();
        }
      } else if (cfg.shape === 'shy') {
        drawRoundedRectPath(ctx, -baseW * 0.42, -baseH * 0.36 + 10, baseW * 0.84, baseH * 0.72, baseW * 0.36);
        ctx.fill();
        // Cute soft pink blush oval under each eye
        ctx.fillStyle = 'rgba(255, 118, 168, 0.72)';
        ctx.shadowColor = '#ff4d94';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.ellipse(side * 10, 68, 30, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#29b6ff';
        ctx.shadowColor = '#0084ff';
      } else if (cfg.shape === 'laughing') {
        // Big happy ^ ^ chevron eyes
        ctx.lineWidth = 20;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-44, 24);
        ctx.lineTo(0, -26);
        ctx.lineTo(44, 24);
        ctx.stroke();
      } else if (cfg.shape === 'scared') {
        drawRoundedRectPath(ctx, -baseW * 0.56, -baseH * 0.58, baseW * 1.12, baseH * 1.16, baseW * 0.52);
        ctx.fill();
        ctx.fillStyle = '#07080d';
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#29b6ff';
        ctx.shadowColor = '#0084ff';
        ctx.shadowBlur = 28;
      } else if (cfg.shape === 'proud') {
        ctx.rotate(side * -0.14);
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 18, 42, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else if (cfg.shape === 'thinking') {
        drawRoundedRectPath(ctx, -baseW * 0.44 + 10, -baseH * 0.44 - 16, baseW * 0.88, baseH * 0.88, baseW * 0.4);
        ctx.fill();
        if (side === 1) {
          // 3 tiny glowing thought dots in upper corner
          ctx.beginPath();
          ctx.arc(58, -76, 8, 0, Math.PI * 2);
          ctx.arc(82, -96, 11, 0, Math.PI * 2);
          ctx.arc(108, -118, 14, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Iconic Mooz glowing blue rounded eyes
        drawRoundedRectPath(ctx, -baseW / 2, -baseH / 2, baseW, baseH, baseW / 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // Small glowing equalizer mouth bar when speaking
    if (talkLevel > 0.05 && !isSleeping) {
      ctx.fillStyle = '#29b6ff';
      ctx.shadowColor = '#0084ff';
      ctx.shadowBlur = 18;
      const mw = 28 + talkLevel * 54;
      const mh = 8 + talkLevel * 18;
      drawRoundedRectPath(ctx, cx - mw / 2, cy + 92 - mh / 2, mw, mh, mh / 2);
      ctx.fill();
    }

    ctx.restore();

    // Battery bar while charging
    if (charge >= 0) {
      ctx.save();
      ctx.strokeStyle = cfg.color;
      ctx.fillStyle = cfg.color;
      ctx.lineWidth = 6;
      ctx.strokeRect(W / 2 - 60, H - 78, 112, 38);
      ctx.fillRect(W / 2 + 52, H - 68, 8, 18);
      ctx.fillRect(W / 2 - 54, H - 72, Math.max(4, 100 * charge), 26);
      ctx.restore();
    }

    // Update headphone cyan accent glow subtly to match emotion
    if (this.matCyanAccent) {
      this.matCyanAccent.emissive.set(isSick ? '#6ea8ff' : cfg.glow);
    }
    if (this.matHpCyan) {
      this.matHpCyan.emissive.set(isSick ? '#6ea8ff' : '#00b8ff');
    }

    // Sick indicator overlay: thermometer & sweat drop on Mooz's face screen
    if (isSick && !isSleeping) {
      ctx.save();
      // Cute sweat drop on upper-right forehead
      ctx.fillStyle = '#8ad4ff';
      ctx.shadowColor = '#29b6ff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(W - 88, 66);
      ctx.quadraticCurveTo(W - 66, 102, W - 88, 118);
      ctx.quadraticCurveTo(W - 110, 102, W - 88, 66);
      ctx.fill();

      // Cute tilted thermometer near mouth
      ctx.translate(W / 2 + 46, H - 96);
      ctx.rotate(-0.35);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#eef4ff';
      drawRoundedRectPath(ctx, -44, -10, 88, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      drawRoundedRectPath(ctx, -36, -5, 58, 10, 5);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-36, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Brief snow splat smudge overlay after getting hit by a snowball
    if (hasSnowSplat) {
      ctx.save();
      ctx.fillStyle = 'rgba(240, 249, 255, 0.88)';
      ctx.shadowColor = 'rgba(155, 220, 255, 0.85)';
      ctx.shadowBlur = 14;
      const splats = [
        [W * 0.56, H * 0.42, 46, 36],
        [W * 0.49, H * 0.50, 28, 22],
        [W * 0.65, H * 0.36, 20, 16],
        [W * 0.63, H * 0.55, 18, 22],
        [W * 0.44, H * 0.38, 12, 11],
        [W * 0.72, H * 0.47, 11, 10],
      ];
      for (const [sx, sy, rx, ry] of splats) {
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(205, 236, 255, 0.55)';
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(W * 0.55, H * 0.41, 24, 15, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Optional Pomodoro timer badge overlaid neatly near bottom of screen
    if (this.pomodoroHud && this.pomodoroHud.label) {
      ctx.save();
      ctx.fillStyle = this.pomodoroHud.phase === 'break' ? 'rgba(22, 92, 52, 0.85)' : 'rgba(18, 42, 78, 0.85)';
      drawRoundedRectPath(ctx, W / 2 - 96, H - 64, 192, 42, 16);
      ctx.fill();
      ctx.strokeStyle = this.pomodoroHud.phase === 'break' ? '#69f0ae' : '#40c4ff';
      ctx.lineWidth = 2.5;
      drawRoundedRectPath(ctx, W / 2 - 96, H - 64, 192, 42, 16);
      ctx.stroke();
      ctx.fillStyle = '#f2f9ff';
      ctx.font = 'bold 22px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon = this.pomodoroHud.phase === 'break' ? '☕' : '⏱️';
      ctx.fillText(`${icon} ${this.pomodoroHud.label}`, W / 2, H - 43);
      ctx.restore();
    }

    this.faceTexture.needsUpdate = true;
  }

  /**
   * Hit test screen coordinates (CSS pixels relative to canvas) against robot meshes.
   * Returns { hit: boolean, isHead: boolean }.
   */
  hitTest(cssX, cssY) {
    if (!this.webglOk || !this.canvas) return { hit: false, isHead: false, isBrother: false };
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { hit: false, isHead: false, isBrother: false };

    this.pointer.x = ((cssX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((cssY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (!hits.length) return { hit: false, isHead: false, isBrother: false };
    const obj = hits[0].object;
    return {
      hit: true,
      isHead: this.headHitMeshes.includes(obj),
      isBrother: this.brotherMeshes.includes(obj),
    };
  }

  resize(width, height) {
    if (!this.renderer || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    // Frame both Mooz and his little blue brother Nima neatly inside the window
    if (this.brotherVisible) {
      this.camera.position.set(-0.32, 0.35, 6.45);
      this.camera.lookAt(-0.32, 0.14, 0);
    } else {
      this.camera.position.set(0, 0.35, 5.9);
      this.camera.lookAt(0, 0.22, 0);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render() {
    if (!this.renderer || this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    if (this.faceTexture) this.faceTexture.dispose();
    if (this.bFaceTex) this.bFaceTex.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}

