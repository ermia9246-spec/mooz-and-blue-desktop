'use strict';

/**
 * Realistic full-desktop Canvas 2D seasonal weather overlay (100% click-through).
 * Supports: 'winter' (6-pointed crystal snowflakes + frost + bottom snow mist),
 * 'spring' (5-petal cherry blossoms + drifting green leaves + soft breeze),
 * 'summer' (volumetric sunbeams + golden bokeh + drifting motes),
 * 'autumn' (multi-lobed veined maple leaves with 3D tumble + wind gusts),
 * 'off'.
 */

const canvas = document.getElementById('season-canvas');
const ctx = canvas.getContext('2d');

let W = window.innerWidth;
let H = window.innerHeight;
let season = 'off';
let particles = [];
let rafId = null;
let lastTs = 0;
let elapsed = 0;

// ---- Interactive Winter Ground Snowbank & Drag-and-Throw Snowballs ----
const BANK_SLOTS = [0.14, 0.30, 0.48, 0.66, 0.82];
let snowPiles = [];
let draggingBall = null;
let thrownBalls = [];
let burstParticles = [];
let hoveredPileIdx = -1;
let hoverOnBank = false;
let seasonIgnoreMouse = true;
let cachedMoozCenter = null;

// ---- Wipeable Monitor Snow Layer (when Mooz throws snow back at you!) ----
const screenSnowCanvas = document.createElement('canvas');
const screenSnowCtx = screenSnowCanvas.getContext('2d', { willReadFrequently: true });
let incomingBalls = [];
let screenSnowActive = false;
let screenSnowInitialPixels = 1;
let screenSnowRemainingPct = 0;
let lastCoverageCheckTs = 0;
let lastWipePoint = null;
let screenSnowClearTimer = null;
let screenShakeUntil = 0;
let wiperPos = { x: W * 0.5, y: H * 0.5 };
let wiperAngle = -0.22;
let wiperTargetAngle = -0.22;

function ensureScreenSnowSize() {
  if (screenSnowCanvas.width !== W || screenSnowCanvas.height !== H) {
    screenSnowCanvas.width = W;
    screenSnowCanvas.height = H;
  }
}

function startLoopIfNeeded() {
  if (rafId === null) {
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
  }
}

function measureScreenSnowPixels() {
  const step = 20;
  const img = screenSnowCtx.getImageData(0, 0, W, H).data;
  let count = 0;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const idx = (y * W + x) * 4 + 3;
      if (img[idx] > 45) count++;
    }
  }
  return count;
}

function splatSnowOnScreen() {
  ensureScreenSnowSize();
  const sc = screenSnowCtx;
  sc.clearRect(0, 0, W, H);

  // Soft translucent frosty haze so the monitor really feels covered in snow
  const haze = sc.createRadialGradient(W * 0.5, H * 0.5, W * 0.08, W * 0.5, H * 0.5, W * 0.65);
  haze.addColorStop(0, 'rgba(240, 249, 255, 0.72)');
  haze.addColorStop(0.55, 'rgba(218, 240, 255, 0.62)');
  haze.addColorStop(1, 'rgba(185, 224, 250, 0.58)');
  sc.fillStyle = haze;
  sc.fillRect(0, 0, W, H);

  // Big fluffy center splat + layered icy snow blobs across the monitor
  const blobs = [];
  for (let i = 0; i < 42; i++) {
    const isCenter = i < 10;
    blobs.push({
      x: isCenter ? W * (0.3 + Math.random() * 0.4) : Math.random() * W,
      y: isCenter ? H * (0.25 + Math.random() * 0.5) : Math.random() * H,
      r: isCenter ? 75 + Math.random() * 90 : 45 + Math.random() * 85,
      a: 0.78 + Math.random() * 0.2,
    });
  }
  for (const b of blobs) {
    const g = sc.createRadialGradient(b.x - b.r * 0.2, b.y - b.r * 0.2, b.r * 0.1, b.x, b.y, b.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${b.a})`);
    g.addColorStop(0.65, `rgba(232, 246, 255, ${b.a * 0.92})`);
    g.addColorStop(1, 'rgba(190, 228, 252, 0)');
    sc.fillStyle = g;
    sc.beginPath();
    sc.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    sc.fill();
  }

  // Scattered crisp ice sparkles / flakes stuck on the glass
  for (let i = 0; i < 85; i++) {
    sc.fillStyle = `rgba(255, 255, 255, ${0.55 + Math.random() * 0.45})`;
    sc.beginPath();
    sc.arc(Math.random() * W, Math.random() * H, 2 + Math.random() * 5, 0, Math.PI * 2);
    sc.fill();
  }

  screenSnowInitialPixels = Math.max(1, measureScreenSnowPixels());
  screenSnowRemainingPct = 100;
  screenSnowActive = true;
  lastWipePoint = null;
  wiperPos = { x: W * 0.5, y: H * 0.5 };
  wiperAngle = -0.22;
  wiperTargetAngle = -0.22;
  screenShakeUntil = performance.now() + 260;
  setInteractive(true);
  document.body.style.cursor = 'none';
  spawnGroundBurst(W * 0.5, H * 0.5);

  if (screenSnowClearTimer) clearTimeout(screenSnowClearTimer);
  // Safety auto-clear after 60s so user can never get locked out if they walk away
  screenSnowClearTimer = setTimeout(() => clearScreenSnow(false), 60000);
  startLoopIfNeeded();
}

function clearScreenSnow(byUser = true) {
  if (!screenSnowActive) return;
  screenSnowActive = false;
  screenSnowRemainingPct = 0;
  lastWipePoint = null;
  if (screenSnowClearTimer) {
    clearTimeout(screenSnowClearTimer);
    screenSnowClearTimer = null;
  }
  screenSnowCtx.clearRect(0, 0, W, H);
  document.body.style.cursor = 'default';
  setInteractive(false);
  if (byUser) {
    window.emoAPI?.notifyScreenCleared?.();
  }
}

function wipeSnowAt(x, y) {
  if (!screenSnowActive) return;
  const sc = screenSnowCtx;
  sc.save();
  sc.globalCompositeOperation = 'destination-out';

  // Wide rotated squeegee rubber blade erase pass (matches the visible wiper!)
  const eraseBlade = (px, py) => {
    sc.save();
    sc.translate(px, py);
    sc.rotate(wiperAngle);
    const bladeW = 148;
    const bladeH = 44;
    sc.fillStyle = 'rgba(0, 0, 0, 0.96)';
    sc.beginPath();
    sc.roundRect ? sc.roundRect(-bladeW / 2, -bladeH / 2, bladeW, bladeH, 20) : sc.rect(-bladeW / 2, -bladeH / 2, bladeW, bladeH);
    sc.fill();
    // Soft feathered outer edge so the glass looks cleanly wiped
    const g = sc.createRadialGradient(0, 0, bladeH * 0.4, 0, 0, bladeW * 0.58);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.95)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sc.fillStyle = g;
    sc.beginPath();
    sc.arc(0, 0, bladeW * 0.58, 0, Math.PI * 2);
    sc.fill();
    sc.restore();
  };

  if (lastWipePoint) {
    const dx = x - lastWipePoint.x;
    const dy = y - lastWipePoint.y;
    const dist = Math.hypot(dx, dy);
    // Tilt the squeegee gently with horizontal drag direction
    if (Math.abs(dx) > 1.5) {
      wiperTargetAngle = Math.max(-0.55, Math.min(0.55, dx * 0.015));
    }
    const steps = Math.max(1, Math.min(12, Math.floor(dist / 14)));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      eraseBlade(lastWipePoint.x + dx * u, lastWipePoint.y + dy * u);
    }
  } else {
    eraseBlade(x, y);
  }
  sc.restore();
  lastWipePoint = { x, y };
  wiperPos.x = x;
  wiperPos.y = y;

  // Snow crumbs spraying off both edges of the wiper blade
  if (burstParticles.length < 52 && Math.random() < 0.72) {
    const side = Math.random() < 0.5 ? -1 : 1;
    burstParticles.push({
      x: x + Math.cos(wiperAngle) * side * 66,
      y: y + Math.sin(wiperAngle) * side * 66,
      vx: side * (45 + Math.random() * 85),
      vy: 35 + Math.random() * 105,
      r: 2.5 + Math.random() * 3.8,
      life: 0,
      maxLife: 0.42 + Math.random() * 0.25,
      icy: Math.random() < 0.45,
    });
  }

  const now = performance.now();
  if (now - lastCoverageCheckTs > 180) {
    lastCoverageCheckTs = now;
    const rem = measureScreenSnowPixels();
    screenSnowRemainingPct = Math.max(0, Math.min(100, Math.round((rem / screenSnowInitialPixels) * 100)));
    if (screenSnowRemainingPct <= 14) {
      clearScreenSnow(true);
    }
  }
}

function drawSnowWiper() {
  if (!screenSnowActive) return;
  wiperAngle += (wiperTargetAngle - wiperAngle) * 0.22;
  ctx.save();
  ctx.translate(wiperPos.x, wiperPos.y);
  ctx.rotate(wiperAngle);

  // Soft drop shadow on the frosty glass
  ctx.shadowColor = 'rgba(10, 30, 55, 0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;

  // 1. Sleek ergonomic yellow-and-black handle (matching Mooz!)
  const handleGrad = ctx.createLinearGradient(-14, 16, 14, 16);
  handleGrad.addColorStop(0, '#e6a800');
  handleGrad.addColorStop(0.5, '#ffd633');
  handleGrad.addColorStop(1, '#c78b00');
  ctx.fillStyle = handleGrad;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-14, 14, 28, 76, 12) : ctx.rect(-14, 14, 28, 76);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  // Dark rubber grip stripes on handle
  ctx.fillStyle = '#26303d';
  for (let sy = 36; sy <= 68; sy += 12) {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-12, sy, 24, 5, 2) : ctx.rect(-12, sy, 24, 5);
    ctx.fill();
  }

  // 2. Metallic support bracket holding the blade
  ctx.fillStyle = '#cfd8e3';
  ctx.strokeStyle = '#485666';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-22, 22);
  ctx.lineTo(-56, -2);
  ctx.lineTo(56, -2);
  ctx.lineTo(22, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. Wide dark-graphite squeegee body
  ctx.fillStyle = '#1f2933';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-78, -14, 156, 18, 6) : ctx.rect(-78, -14, 156, 18);
  ctx.fill();

  // 4. Crisp icy-blue silicone rubber wiper edge
  ctx.fillStyle = '#4fc3f7';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-78, -21, 156, 9, 4) : ctx.rect(-78, -21, 156, 9);
  ctx.fill();

  // Tiny snow rim resting on top edge of the blade
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(-28, -22, 24, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(26, -22, 20, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawScreenSnowOverlay() {
  if (!screenSnowActive) return;
  ctx.save();
  if (performance.now() < screenShakeUntil) {
    ctx.translate((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
  }
  ctx.drawImage(screenSnowCanvas, 0, 0);
  ctx.restore();

  // Clean subtle top pill telling user to wipe with the snow wiper (or Esc)
  const label = `❄️ Wipe the snow with the wiper! (${screenSnowRemainingPct}% left — Esc to clear)`;
  ctx.save();
  ctx.font = 'bold 16px Segoe UI, sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 36;
  const bh = 40;
  const bx = (W - bw) / 2;
  const by = 22;
  ctx.fillStyle = 'rgba(18, 34, 58, 0.84)';
  ctx.strokeStyle = 'rgba(145, 215, 255, 0.82)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 20) : ctx.rect(bx, by, bw, bh);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f2f9ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W / 2, by + bh / 2);
  ctx.restore();

  drawSnowWiper();
}

async function triggerIncomingSnowballFromMooz() {
  const from = await refreshMoozCenter();
  incomingBalls.push({
    startX: from.x,
    startY: from.y,
    targetX: W * 0.5,
    targetY: H * 0.5,
    t: 0,
    duration: 0.46,
    trail: [],
  });
  startLoopIfNeeded();
}

function setInteractive(on) {
  const nextIgnore = !on;
  if (nextIgnore === seasonIgnoreMouse) return;
  seasonIgnoreMouse = nextIgnore;
  window.emoAPI?.setSeasonIgnoreMouse?.(nextIgnore);
}

function getBankSurfaceY(x) {
  // Gentle realistic snowdrift hills sitting cleanly right ABOVE the Windows taskbar
  const t = x / Math.max(1, W);
  return (
    H -
    54 -
    Math.sin(t * Math.PI * 3.0 + 0.6) * 7 -
    Math.sin(t * Math.PI * 7.0 + 1.9) * 3 -
    Math.cos(t * Math.PI * 2.0) * 2
  );
}

// ---- Seasonal Ground Props: Spring Butterfly, Autumn Leaf Pile, Summer Beach Ball ----
let springButterfly = { x: W * 0.45, y: H * 0.35, vx: 62, vy: 18, wing: 0 };
let summerBall = { x: W * 0.22, y: H - 78, vx: 0, vy: 0, rot: 0, r: 24, flying: false, t: 0, startX: 0, startY: 0, targetX: 0, targetY: 0 };
let autumnPileX = [0.16, 0.34, 0.54, 0.72];

function drawSpringButterfly(dt) {
  const b = springButterfly;
  b.wing += dt * 14;
  b.x += b.vx * dt;
  b.y += (b.vy + Math.sin(elapsed * 2.6) * 28) * dt;
  if (b.x < 40 || b.x > W - 40) b.vx *= -1;
  if (b.y < 60 || b.y > H - 140) b.vy *= -1;

  const flap = Math.max(0.25, Math.abs(Math.sin(b.wing)));
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(b.vx >= 0 ? 1 : -1, 1);
  // Wings
  ctx.fillStyle = '#ff80ab';
  ctx.beginPath();
  ctx.ellipse(-6, -6, 14 * flap, 10, -0.4, 0, Math.PI * 2);
  ctx.ellipse(-5, 6, 10 * flap, 7, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff59d';
  ctx.beginPath();
  ctx.ellipse(-6, -6, 6 * flap, 4, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Body
  ctx.fillStyle = '#3e2723';
  ctx.beginPath();
  ctx.ellipse(0, 0, 3, 10, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSummerBeachBall(dt) {
  const sb = summerBall;
  if (sb.flying) {
    sb.t += dt / 0.52;
    if (sb.t >= 1) {
      sb.flying = false;
      sb.x = W * (0.18 + Math.random() * 0.45);
      sb.y = H - 78;
      spawnGroundBurst(sb.targetX, sb.targetY);
      window.emoAPI?.notifySeasonEvent?.({ type: 'beach-ball', emotion: 'happy' });
    } else {
      const u = sb.t;
      sb.x = sb.startX + (sb.targetX - sb.startX) * u;
      sb.y = sb.startY + (sb.targetY - sb.startY) * u - Math.sin(u * Math.PI) * 140;
      sb.rot += dt * 10;
    }
  } else {
    sb.y = H - 74 + Math.sin(elapsed * 2.2) * 3;
    sb.rot += dt * 0.35;
  }

  ctx.save();
  ctx.translate(sb.x, sb.y);
  ctx.rotate(sb.rot);
  const cols = ['#ff5252', '#ffffff', '#ffeb3b', '#29b6f6', '#ffffff', '#69f0ae'];
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, sb.r, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
    ctx.closePath();
    ctx.fillStyle = cols[i];
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, sb.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAutumnLeafPiles() {
  for (const frac of autumnPileX) {
    const px = W * frac;
    const py = H - 56;
    for (let i = -3; i <= 3; i++) {
      const pal = AUTUMN_PALETTES[Math.abs(i * 2 + Math.round(frac * 10)) % AUTUMN_PALETTES.length];
      ctx.save();
      ctx.translate(px + i * 16, py + Math.abs(i) * 2.2);
      ctx.rotate(i * 0.35);
      ctx.fillStyle = pal[0];
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function initSnowPiles() {
  snowPiles = BANK_SLOTS.map((frac, idx) => {
    const x = Math.round(W * frac);
    const y = getBankSurfaceY(x) - 6;
    return {
      idx,
      frac,
      x,
      y,
      r: 17 + (idx % 2) * 2,
      scale: 1,
      respawnAt: 0,
    };
  });
}

function updateSnowPilePositions() {
  for (const p of snowPiles) {
    p.x = Math.round(W * p.frac);
    p.y = getBankSurfaceY(p.x) - 6;
  }
}

async function refreshMoozCenter() {
  try {
    const b = await window.emoAPI?.getRobotBounds?.();
    if (b) {
      cachedMoozCenter = {
        x: b.x + b.width * 0.5,
        y: b.y + b.height * 0.54,
      };
      return cachedMoozCenter;
    }
  } catch {
    // ignore
  }
  return cachedMoozCenter || { x: W * 0.85, y: H * 0.72 };
}

function findHoveredPile(x, y) {
  for (let i = 0; i < snowPiles.length; i++) {
    const p = snowPiles[i];
    if (p.respawnAt > 0) continue;
    const dx = x - p.x;
    const dy = y - p.y;
    const hitR = p.r + 14;
    if (dx * dx + dy * dy <= hitR * hitR) return i;
  }
  return -1;
}

function isInsideSnowbank(x, y) {
  return y >= getBankSurfaceY(x) - 10 && y <= H;
}

function spawnGroundBurst(x, y) {
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 90 + Math.random() * 220;
    burstParticles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 70,
      r: 3 + Math.random() * 4.5,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.35,
      icy: i % 3 === 0,
    });
  }
}

function drawFluffySnowball(x, y, r, glow = false) {
  ctx.save();
  if (glow) {
    ctx.shadowColor = 'rgba(105, 195, 255, 0.95)';
    ctx.shadowBlur = 18;
  } else {
    ctx.shadowColor = 'rgba(60, 125, 185, 0.45)';
    ctx.shadowBlur = 8;
  }
  const grad = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.12, x, y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.68, '#e3f4ff');
  grad.addColorStop(1, '#9cccef');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = glow ? 'rgba(90, 185, 255, 0.95)' : 'rgba(120, 180, 225, 0.65)';
  ctx.lineWidth = glow ? 2.2 : 1.3;
  ctx.stroke();
  // Crisp highlight dot
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.32, y - r * 0.35, r * 0.24, r * 0.14, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSnowbankAndBalls() {
  // 1. Back soft snowbank ridge
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 24) {
    ctx.lineTo(x, getBankSurfaceY(x) - 5 + Math.sin(x * 0.012) * 3);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  const backGrad = ctx.createLinearGradient(0, H - 46, 0, H);
  backGrad.addColorStop(0, 'rgba(210, 236, 255, 0.72)');
  backGrad.addColorStop(1, 'rgba(165, 210, 245, 0.88)');
  ctx.fillStyle = backGrad;
  ctx.fill();
  ctx.restore();

  // 2. Front crisp snowdrift
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 18) {
    ctx.lineTo(x, getBankSurfaceY(x));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  const frontGrad = ctx.createLinearGradient(0, H - 36, 0, H);
  frontGrad.addColorStop(0, 'rgba(252, 254, 255, 0.94)');
  frontGrad.addColorStop(0.65, 'rgba(225, 243, 255, 0.96)');
  frontGrad.addColorStop(1, 'rgba(182, 222, 248, 0.98)');
  ctx.fillStyle = frontGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 185, 232, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // 3. Ready-to-grab fluffy snowballs resting on the snowbank
  const now = performance.now();
  for (let i = 0; i < snowPiles.length; i++) {
    const p = snowPiles[i];
    if (p.respawnAt > 0) {
      if (now >= p.respawnAt) {
        p.respawnAt = 0;
        p.scale = 0.25;
      } else {
        continue;
      }
    }
    if (p.scale < 1) {
      p.scale = Math.min(1, p.scale + 0.08);
    }
    const isHover = i === hoveredPileIdx && !draggingBall;
    const drawR = p.r * p.scale * (isHover ? 1.15 : 1.0);
    // Subtle ground shadow under snowball
    ctx.save();
    ctx.fillStyle = 'rgba(85, 140, 190, 0.32)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + p.r * 0.72, drawR * 0.85, drawR * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawFluffySnowball(p.x, p.y - (isHover ? 4 : 0), drawR, isHover);
  }

  // 4. Dotted aim guide + held snowball when dragging
  if (draggingBall) {
    if (cachedMoozCenter) {
      ctx.save();
      ctx.strokeStyle = 'rgba(115, 205, 255, 0.65)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 8]);
      ctx.beginPath();
      ctx.moveTo(draggingBall.x, draggingBall.y);
      const midX = (draggingBall.x + cachedMoozCenter.x) / 2;
      const midY = Math.min(draggingBall.y, cachedMoozCenter.y) - 70;
      ctx.quadraticCurveTo(midX, midY, cachedMoozCenter.x, cachedMoozCenter.y);
      ctx.stroke();
      ctx.restore();
    }
    drawFluffySnowball(draggingBall.x, draggingBall.y, 21, true);
  }
}

function launchSnowball(startX, startY, targetX, targetY) {
  const dist = Math.hypot(targetX - startX, targetY - startY);
  const duration = Math.max(0.28, Math.min(0.68, dist / 1400));
  thrownBalls.push({
    startX,
    startY,
    targetX,
    targetY,
    t: 0,
    duration,
    arc: Math.min(180, Math.max(60, dist * 0.18)),
    trail: [],
  });
}

function handlePointerMove(e) {
  if (screenSnowActive) {
    setInteractive(true);
    document.body.style.cursor = 'none';
    wipeSnowAt(e.clientX, e.clientY);
    return;
  }
  const x = e.clientX;
  const y = e.clientY;
  if (season === 'winter') {
    if (draggingBall) {
      const now = performance.now();
      const dt = Math.max(0.016, (now - draggingBall.lastTs) / 1000);
      draggingBall.vx = (x - draggingBall.lastX) / dt;
      draggingBall.vy = (y - draggingBall.lastY) / dt;
      draggingBall.lastX = x;
      draggingBall.lastY = y;
      draggingBall.lastTs = now;
      draggingBall.x = x;
      draggingBall.y = y;
      setInteractive(true);
      document.body.style.cursor = 'grabbing';
      return;
    }
    hoveredPileIdx = findHoveredPile(x, y);
    hoverOnBank = hoveredPileIdx === -1 && isInsideSnowbank(x, y);
    const nextOver = hoveredPileIdx !== -1 || hoverOnBank;
    setInteractive(nextOver);
    document.body.style.cursor = nextOver ? 'grab' : 'default';
    return;
  }
  if (season === 'spring') {
    const hitB = Math.hypot(x - springButterfly.x, y - springButterfly.y) < 34;
    setInteractive(hitB);
    document.body.style.cursor = hitB ? 'pointer' : 'default';
    return;
  }
  if (season === 'summer') {
    const hitBall = !summerBall.flying && Math.hypot(x - summerBall.x, y - summerBall.y) < summerBall.r + 16;
    setInteractive(hitBall);
    document.body.style.cursor = hitBall ? 'pointer' : 'default';
    return;
  }
  if (season === 'autumn') {
    const hitPile = autumnPileX.some((f) => Math.abs(x - W * f) < 64 && y >= H - 84 && y <= H - 36);
    setInteractive(hitPile);
    document.body.style.cursor = hitPile ? 'pointer' : 'default';
    return;
  }
  setInteractive(false);
}

async function handlePointerDown(e) {
  if (e.button !== 0) return;
  const x = e.clientX;
  const y = e.clientY;
  if (season === 'spring' && Math.hypot(x - springButterfly.x, y - springButterfly.y) < 34) {
    spawnGroundBurst(springButterfly.x, springButterfly.y);
    springButterfly.x = Math.random() * (W - 120) + 60;
    springButterfly.y = Math.random() * (H * 0.5) + 60;
    window.emoAPI?.notifySeasonEvent?.({ type: 'flower-crown', emotion: 'love' });
    return;
  }
  if (season === 'summer' && !summerBall.flying && Math.hypot(x - summerBall.x, y - summerBall.y) < summerBall.r + 16) {
    const target = await refreshMoozCenter();
    summerBall.flying = true;
    summerBall.t = 0;
    summerBall.startX = summerBall.x;
    summerBall.startY = summerBall.y;
    summerBall.targetX = target.x;
    summerBall.targetY = target.y;
    return;
  }
  if (season === 'autumn') {
    const hitPile = autumnPileX.some((f) => Math.abs(x - W * f) < 64 && y >= H - 84 && y <= H - 36);
    if (hitPile) {
      const target = await refreshMoozCenter();
      spawnGroundBurst(target.x, target.y);
      window.emoAPI?.notifySeasonEvent?.({ type: 'leaf-toss', emotion: 'surprised' });
      return;
    }
  }
  if (season !== 'winter') return;
  const pileIdx = findHoveredPile(x, y);
  const onBank = pileIdx === -1 && isInsideSnowbank(x, y);
  if (pileIdx === -1 && !onBank) return;

  e.preventDefault();
  if (pileIdx !== -1) {
    snowPiles[pileIdx].respawnAt = performance.now() + 1800;
  }
  draggingBall = {
    x,
    y,
    startX: x,
    startY: y,
    lastX: x,
    lastY: y,
    lastTs: performance.now(),
    vx: 0,
    vy: 0,
    fromSlot: pileIdx,
  };
  hoveredPileIdx = -1;
  setInteractive(true);
  document.body.style.cursor = 'grabbing';
  refreshMoozCenter();
}

async function handlePointerUp(e) {
  if (!draggingBall) return;
  const ball = draggingBall;
  draggingBall = null;
  document.body.style.cursor = 'default';
  setInteractive(false);

  const moved = Math.hypot(e.clientX - ball.startX, e.clientY - ball.startY);
  const target = await refreshMoozCenter();
  // Quick click (<14px) OR drag-and-release anywhere launches straight at Mooz for effortless fun!
  launchSnowball(ball.x, ball.y, target.x, target.y);
  if (moved < 14 && ball.fromSlot !== -1) {
    snowPiles[ball.fromSlot].respawnAt = performance.now() + 1500;
  }
}

window.addEventListener('mousemove', handlePointerMove, true);
window.addEventListener('mousedown', handlePointerDown, true);
window.addEventListener('mouseup', handlePointerUp, true);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && screenSnowActive) {
    clearScreenSnow(true);
  }
});

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = W;
  canvas.height = H;
  if (snowPiles.length) updateSnowPilePositions();
}
window.addEventListener('resize', resize);
resize();

const AUTUMN_PALETTES = [
  ['#ff6d00', '#bf360c'],
  ['#ff8f00', '#d84315'],
  ['#e53935', '#8e0000'],
  ['#ffb300', '#e65100'],
  ['#c62828', '#6a1b0f'],
];
const SPRING_PETALS = ['#ff85b3', '#ffb3d1', '#ffcfe2', '#f48fb1'];

function makeParticle(kind, randomY = false) {
  const depth = 0.55 + Math.random() * 0.85; // parallax depth
  const x = Math.random() * W;
  const y = randomY ? Math.random() * H : -30 - Math.random() * 120;

  if (kind === 'winter') {
    return {
      x,
      y,
      r: (4 + Math.random() * 6.5) * depth,
      vy: (32 + Math.random() * 48) * depth,
      vx: (-12 + Math.random() * 24) * depth,
      rot: Math.random() * Math.PI * 2,
      vrot: -0.9 + Math.random() * 1.8,
      wobble: Math.random() * Math.PI * 2,
      depth,
      isCrystal: Math.random() < 0.62,
      alpha: Math.min(0.95, 0.52 + depth * 0.3),
    };
  }
  if (kind === 'spring') {
    const isLeaf = Math.random() < 0.22;
    return {
      x,
      y,
      r: (isLeaf ? 9 + Math.random() * 7 : 7 + Math.random() * 7) * depth,
      vy: (26 + Math.random() * 34) * depth,
      vx: (22 + Math.random() * 30) * depth,
      rot: Math.random() * Math.PI * 2,
      vrot: -1.6 + Math.random() * 3.2,
      flip: Math.random() * Math.PI * 2,
      vflip: 1.5 + Math.random() * 2.5,
      wobble: Math.random() * Math.PI * 2,
      isLeaf,
      color: isLeaf ? '#66bb6a' : SPRING_PETALS[Math.floor(Math.random() * SPRING_PETALS.length)],
      alpha: 0.78 + Math.random() * 0.2,
    };
  }
  if (kind === 'autumn') {
    const pal = AUTUMN_PALETTES[Math.floor(Math.random() * AUTUMN_PALETTES.length)];
    return {
      x,
      y,
      r: (11 + Math.random() * 11) * depth,
      vy: (38 + Math.random() * 44) * depth,
      vx: (-10 + Math.random() * 48) * depth,
      rot: Math.random() * Math.PI * 2,
      vrot: -2.0 + Math.random() * 4.0,
      flip: Math.random() * Math.PI * 2,
      vflip: 1.4 + Math.random() * 2.2,
      wobble: Math.random() * Math.PI * 2,
      c1: pal[0],
      c2: pal[1],
      alpha: 0.85 + Math.random() * 0.14,
    };
  }
  // summer: golden bokeh & sunlit floating pollen motes
  const isBokeh = Math.random() < 0.28;
  return {
    x,
    y: randomY ? Math.random() * H : H + 20,
    r: isBokeh ? 14 + Math.random() * 24 : 2.2 + Math.random() * 4.2,
    vy: isBokeh ? -8 - Math.random() * 10 : -14 - Math.random() * 20,
    vx: -8 + Math.random() * 16,
    wobble: Math.random() * Math.PI * 2,
    isBokeh,
    alpha: isBokeh ? 0.1 + Math.random() * 0.12 : 0.35 + Math.random() * 0.5,
  };
}

function initParticles(kind) {
  particles = [];
  if (kind === 'off') return;
  const count = kind === 'winter' ? 92 : kind === 'autumn' ? 40 : kind === 'spring' ? 48 : 38;
  for (let i = 0; i < count; i++) {
    particles.push(makeParticle(kind, true));
  }
}

function drawSnowflakeCrystal(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.globalAlpha = p.alpha;
  // Crisp sky-blue outline so flakes stand out even on bright white windows
  ctx.strokeStyle = 'rgba(110, 175, 225, 0.72)';
  ctx.lineWidth = Math.max(2.0, p.r * 0.28);
  ctx.lineCap = 'round';
  const r = p.r;
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.1, p.r * 0.14);
    }
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(-r * 0.28, -r * 0.78);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(r * 0.28, -r * 0.78);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawWinterBackdrop() {
  // Subtle icy corner frost vignettes
  for (const [cx, cy] of [
    [0, 0],
    [W, 0],
  ]) {
    const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, Math.min(W, H) * 0.36);
    g.addColorStop(0, 'rgba(150, 215, 255, 0.32)');
    g.addColorStop(0.55, 'rgba(195, 235, 255, 0.12)');
    g.addColorStop(1, 'rgba(195, 235, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // Soft cool snow-bank mist along very bottom edge
  const mist = ctx.createLinearGradient(0, H - 56, 0, H);
  mist.addColorStop(0, 'rgba(210, 238, 255, 0)');
  mist.addColorStop(1, 'rgba(210, 238, 255, 0.35)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, H - 56, W, 56);
}

function drawSummerBackdrop() {
  const sx = W * 0.92;
  const sy = H * 0.06;
  const sun = ctx.createRadialGradient(sx, sy, 14, sx, sy, Math.min(W, H) * 0.45);
  sun.addColorStop(0, 'rgba(255, 236, 130, 0.42)');
  sun.addColorStop(0.35, 'rgba(255, 200, 50, 0.16)');
  sun.addColorStop(1, 'rgba(255, 200, 50, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);

  // Volumetric angled sunbeams
  ctx.save();
  ctx.translate(sx, sy);
  for (let i = 0; i < 4; i++) {
    const angle = 2.15 + i * 0.19 + Math.sin(elapsed * 0.4 + i) * 0.03;
    ctx.save();
    ctx.rotate(angle);
    const beam = ctx.createLinearGradient(0, 0, H * 1.15, 0);
    beam.addColorStop(0, 'rgba(255, 238, 150, 0.14)');
    beam.addColorStop(1, 'rgba(255, 238, 150, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(H * 1.15, -110);
    ctx.lineTo(H * 1.15, 110);
    ctx.lineTo(0, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawSpringBlossom(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(1, Math.max(0.28, Math.abs(Math.cos(p.flip))));
  ctx.globalAlpha = p.alpha;
  ctx.fillStyle = p.color;

  if (p.isLeaf) {
    ctx.beginPath();
    ctx.moveTo(0, -p.r);
    ctx.quadraticCurveTo(p.r * 0.72, -p.r * 0.1, 0, p.r);
    ctx.quadraticCurveTo(-p.r * 0.72, -p.r * 0.1, 0, -p.r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(27, 94, 32, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -p.r * 0.7);
    ctx.lineTo(0, p.r * 0.8);
    ctx.stroke();
  } else {
    // 5-petal cherry blossom silhouette
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.ellipse(0, -p.r * 0.52, p.r * 0.34, p.r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff59d';
    ctx.beginPath();
    ctx.arc(0, 0, p.r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMapleLeaf(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(p.flip))));
  ctx.globalAlpha = p.alpha;

  const r = p.r;
  const grad = ctx.createLinearGradient(0, -r, 0, r);
  grad.addColorStop(0, p.c1);
  grad.addColorStop(1, p.c2);
  ctx.fillStyle = grad;

  // Classic 5-point maple leaf outline
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.28, -r * 0.42);
  ctx.lineTo(r * 0.85, -r * 0.55);
  ctx.lineTo(r * 0.52, -r * 0.05);
  ctx.lineTo(r * 0.92, r * 0.25);
  ctx.lineTo(r * 0.32, r * 0.35);
  ctx.lineTo(r * 0.18, r * 0.85);
  ctx.lineTo(0, r * 0.62);
  ctx.lineTo(-r * 0.18, r * 0.85);
  ctx.lineTo(-r * 0.32, r * 0.35);
  ctx.lineTo(-r * 0.92, r * 0.25);
  ctx.lineTo(-r * 0.52, -r * 0.05);
  ctx.lineTo(-r * 0.85, -r * 0.55);
  ctx.lineTo(-r * 0.28, -r * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(70, 20, 0, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.65);
  ctx.lineTo(0, -r * 0.72);
  ctx.moveTo(0, 0.05 * r);
  ctx.lineTo(r * 0.58, -r * 0.32);
  ctx.moveTo(0, 0.05 * r);
  ctx.lineTo(-r * 0.58, -r * 0.32);
  ctx.stroke();
  ctx.restore();
}

function frame(ts) {
  const hasActiveFx =
    draggingBall || thrownBalls.length > 0 || incomingBalls.length > 0 || burstParticles.length > 0 || screenSnowActive;
  if (season === 'off' && !hasActiveFx) {
    ctx.clearRect(0, 0, W, H);
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(frame);

  // Eco 25 FPS for ambient weather; smooth 60 FPS while grabbing/throwing/wiping snow
  const minInterval = hasActiveFx ? 16 : 40;
  if (ts - lastTs < minInterval) return;
  const dt = lastTs > 0 ? Math.min(0.1, (ts - lastTs) / 1000) : 0.04;
  lastTs = ts;
  elapsed += dt;

  ctx.clearRect(0, 0, W, H);

  if (season === 'winter') {
    drawWinterBackdrop();
    drawSnowbankAndBalls();
  } else if (season === 'spring') {
    drawSpringButterfly(dt);
  } else if (season === 'summer') {
    drawSummerBackdrop();
    drawSummerBeachBall(dt);
  } else if (season === 'autumn') {
    drawAutumnLeafPiles();
  }

  const windGust = season === 'autumn' ? Math.sin(elapsed * 0.7) * 32 : 0;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.wobble += dt * 1.9;
    p.x += (p.vx + windGust + Math.sin(p.wobble) * 20) * dt;
    p.y += p.vy * dt;
    if (p.vrot) p.rot += p.vrot * dt;
    if (p.vflip) p.flip += p.vflip * dt;

    if (season === 'winter') {
      if (p.isCrystal) {
        drawSnowflakeCrystal(p);
      } else {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(115, 180, 230, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (season === 'spring') {
      drawSpringBlossom(p);
    } else if (season === 'autumn') {
      drawMapleLeaf(p);
    } else if (season === 'summer') {
      ctx.save();
      ctx.globalAlpha = p.alpha * (0.65 + 0.35 * Math.sin(p.wobble * 1.4));
      if (p.isBokeh) {
        const b = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r);
        b.addColorStop(0, 'rgba(255, 240, 150, 0.65)');
        b.addColorStop(1, 'rgba(255, 200, 60, 0)');
        ctx.fillStyle = b;
      } else {
        ctx.fillStyle = '#ffe57f';
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (season === 'summer') {
      if (p.y < -40 || p.x < -50 || p.x > W + 50) particles[i] = makeParticle(season, false);
    } else if (p.y > H + 40 || p.x < -50 || p.x > W + 50) {
      particles[i] = makeParticle(season, false);
    }
  }

  // Update flying snowballs thrown from the ground snowbank across the full desktop
  for (let i = thrownBalls.length - 1; i >= 0; i--) {
    const b = thrownBalls[i];
    b.t += dt / b.duration;
    if (b.t >= 1) {
      thrownBalls.splice(i, 1);
      spawnGroundBurst(b.targetX, b.targetY);
      window.emoAPI?.notifySnowballHit?.();
      continue;
    }
    const u = b.t;
    const bx = b.startX + (b.targetX - b.startX) * u;
    const by = b.startY + (b.targetY - b.startY) * u - Math.sin(u * Math.PI) * b.arc;
    b.trail.push({ x: bx, y: by });
    if (b.trail.length > 7) b.trail.shift();

    for (let tIdx = 0; tIdx < b.trail.length; tIdx++) {
      const tr = b.trail[tIdx];
      const frac = (tIdx + 1) / b.trail.length;
      ctx.save();
      ctx.globalAlpha = frac * 0.42;
      ctx.fillStyle = '#dff3ff';
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, 12 * frac, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawFluffySnowball(bx, by, 21 - u * 5, true);
  }

  // Bursting snow particles at impact
  for (let i = burstParticles.length - 1; i >= 0; i--) {
    const bp = burstParticles[i];
    bp.life += dt;
    if (bp.life >= bp.maxLife) {
      burstParticles.splice(i, 1);
      continue;
    }
    bp.vy += 420 * dt;
    bp.x += bp.vx * dt;
    bp.y += bp.vy * dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - bp.life / bp.maxLife);
    ctx.fillStyle = bp.icy ? '#b8e8ff' : '#ffffff';
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Wipeable snow stuck on the monitor glass
  drawScreenSnowOverlay();

  // Giant perspective snowball flying straight from Mooz at your monitor!
  for (let i = incomingBalls.length - 1; i >= 0; i--) {
    const b = incomingBalls[i];
    b.t += dt / b.duration;
    if (b.t >= 1) {
      incomingBalls.splice(i, 1);
      splatSnowOnScreen();
      continue;
    }
    const u = b.t;
    const ease = u * u * (3 - 2 * u);
    const bx = b.startX + (b.targetX - b.startX) * ease;
    const by = b.startY + (b.targetY - b.startY) * ease - Math.sin(u * Math.PI) * 90;
    const br = 18 + Math.pow(u, 1.8) * 145;
    b.trail.push({ x: bx, y: by, r: br * 0.65 });
    if (b.trail.length > 6) b.trail.shift();
    for (let tIdx = 0; tIdx < b.trail.length; tIdx++) {
      const tr = b.trail[tIdx];
      const frac = (tIdx + 1) / b.trail.length;
      ctx.save();
      ctx.globalAlpha = frac * 0.35;
      ctx.fillStyle = '#dff3ff';
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.r * frac, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawFluffySnowball(bx, by, br, true);
  }
}

function setSeason(next) {
  const valid = ['off', 'winter', 'spring', 'summer', 'autumn'];
  season = valid.includes(next) ? next : 'off';
  initParticles(season);
  draggingBall = null;
  thrownBalls = [];
  burstParticles = [];
  hoveredPileIdx = -1;
  hoverOnBank = false;
  setInteractive(false);
  document.body.style.cursor = 'default';
  if (season === 'winter') {
    initSnowPiles();
    refreshMoozCenter();
  } else {
    snowPiles = [];
  }
  if (season === 'off') {
    ctx.clearRect(0, 0, W, H);
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  } else if (rafId === null) {
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
  }
}

if (window.emoAPI?.onSeasonChange) {
  window.emoAPI.onSeasonChange(({ season: s }) => setSeason(s));
}
if (window.emoAPI?.onMoozThrowAtScreen) {
  window.emoAPI.onMoozThrowAtScreen(() => triggerIncomingSnowballFromMooz());
}
if (window.emoAPI?.getSettings) {
  window.emoAPI.getSettings().then((pub) => {
    const s = pub?.general?.season;
    if (s && s !== 'auto') setSeason(s);
  }).catch(() => {});
}
