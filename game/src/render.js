// Pseudo-3D renderer: the road is projected segment by segment, then
// karts, crates and roadside dressing are drawn back-to-front as scaled
// vector sprites. Everything is canvas shapes — no image assets.

import { SEG_LEN, ROAD_W, TOTAL_LAPS } from "./track.js";
import { ITEMS } from "./items.js";
import { ordinal } from "./karts.js";

export const VIEW = {
  width: 1280,
  height: 720,
  cameraHeight: 1180,
  cameraDepth: 0.84,
  drawDistance: 170,
  fogDensity: 5,
};
VIEW.playerZ = VIEW.cameraHeight * VIEW.cameraDepth;

const PALETTE = {
  skyTop: "#2a1450", skyMid: "#7b2d63", skyLow: "#ff8a4c", sun: "#ffd98a",
  farHill: "#4a2560", nearHill: "#2e6b4f", volcano: "#3d2050",
  grassA: "#2f9e5f", grassB: "#278a52",
  sandA: "#e8b06a", sandB: "#dda258",
  roadA: "#4b4f5e", roadB: "#454956",
  rumbleA: "#f4f1ea", rumbleB: "#d93b3b",
  lane: "#ffe9b0", fog: "#e88a5a",
};

function polygon(g, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4);
  g.closePath(); g.fill();
}

function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = VIEW.cameraDepth / Math.max(1, p.camera.z);
  p.screen.x = Math.round(VIEW.width / 2 +
    p.screen.scale * p.camera.x * VIEW.width / 2);
  p.screen.y = Math.round(VIEW.height / 2 -
    p.screen.scale * p.camera.y * VIEW.height / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * VIEW.width / 2);
}

function drawSky(g, skyOffset, hillOffset, time) {
  const { width: W, height: H } = VIEW;
  const grad = g.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.55, PALETTE.skyMid);
  grad.addColorStop(1, PALETTE.skyLow);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Low sun with a halo, drifting slowly against the steering.
  const sunX = W * 0.72 - (skyOffset % W) * 0.12;
  const halo = g.createRadialGradient(sunX, 238, 10, sunX, 238, 210);
  halo.addColorStop(0, "rgba(255,217,138,0.95)");
  halo.addColorStop(0.25, "rgba(255,160,80,0.55)");
  halo.addColorStop(1, "rgba(255,140,70,0)");
  g.fillStyle = halo;
  g.fillRect(sunX - 220, 10, 440, 460);
  g.fillStyle = PALETTE.sun;
  g.beginPath(); g.arc(sunX, 238, 54, 0, Math.PI * 2); g.fill();

  // Stars fading in at the top, clouds as soft ellipses.
  g.fillStyle = "rgba(255,244,214,0.8)";
  for (let i = 0; i < 46; i++) {
    const sx = ((i * 173.3 - skyOffset * 0.25) % W + W) % W;
    const sy = (i * 47.7) % 150;
    g.globalAlpha = 0.25 + 0.55 * (1 - sy / 160);
    g.fillRect(sx, sy, 2.4, 2.4);
  }
  g.globalAlpha = 1;
  g.fillStyle = "rgba(255,190,150,0.5)";
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 311 - skyOffset * 0.5 - time * 4) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 66 + (i % 3) * 44;
    g.beginPath();
    g.ellipse(cx, cy, 92, 17, 0, 0, Math.PI * 2);
    g.ellipse(cx + 52, cy + 7, 64, 13, 0, 0, Math.PI * 2);
    g.fill();
  }

  // The volcano, snow-free and smoking, left of the sun.
  const vx = W * 0.30 - (skyOffset % W) * 0.18;
  g.fillStyle = PALETTE.volcano;
  g.beginPath();
  g.moveTo(vx - 330, 372); g.lineTo(vx - 62, 168); g.lineTo(vx - 30, 150);
  g.lineTo(vx + 34, 150); g.lineTo(vx + 70, 172); g.lineTo(vx + 330, 372);
  g.closePath(); g.fill();
  g.fillStyle = "#ff7a3d";
  g.beginPath(); g.ellipse(vx + 2, 152, 34, 7, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(255,122,61,0.9)";
  g.lineWidth = 7; g.lineCap = "round";
  g.beginPath(); g.moveTo(vx - 10, 156); g.quadraticCurveTo(vx - 44, 216, vx - 96, 300); g.stroke();
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(vx + 14, 156); g.quadraticCurveTo(vx + 40, 208, vx + 84, 282); g.stroke();
  g.strokeStyle = "rgba(255,190,90,0.8)";
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(vx - 10, 156); g.quadraticCurveTo(vx - 44, 216, vx - 96, 300); g.stroke();
  g.fillStyle = "rgba(240,220,235,0.55)";
  for (let i = 0; i < 4; i++) {
    const puff = (time * 14 + i * 26) % 104;
    g.beginPath();
    g.ellipse(vx + 6 + puff * 0.55, 138 - puff, 17 + puff * 0.34, 10 + puff * 0.16, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Two parallax hill bands.
  for (const [offset, base, amp, color] of [
    [hillOffset * 0.5, 378, 58, PALETTE.farHill],
    [hillOffset, 402, 42, PALETTE.nearHill],
  ]) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 32) {
      const y = base - Math.abs(Math.sin((x + offset) * 0.006)) * amp
        - Math.sin((x + offset) * 0.017) * 12;
      g.lineTo(x, y);
    }
    g.lineTo(W, H);
    g.closePath(); g.fill();
  }
}

function drawSegment(g, seg) {
  const { width: W } = VIEW;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const alt = seg.color === 0;
  // Ground bands alternate grass green and volcanic sand by section.
  const sandy = Math.floor(seg.index / 90) % 2 === 1;
  g.fillStyle = sandy ? (alt ? PALETTE.sandA : PALETTE.sandB)
                      : (alt ? PALETTE.grassA : PALETTE.grassB);
  g.fillRect(0, p2.y, W, p1.y - p2.y);

  const r1 = p1.w / 7, r2 = p2.w / 7;
  polygon(g, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y,
             p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y,
             alt ? PALETTE.rumbleA : PALETTE.rumbleB);
  polygon(g, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y,
             p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y,
             alt ? PALETTE.rumbleB : PALETTE.rumbleA);
  polygon(g, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y,
             p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
             seg.startLine ? "#333" : (alt ? PALETTE.roadA : PALETTE.roadB));

  if (seg.startLine) {
    // Checkered start/finish line across the tarmac.
    const cells = 10;
    for (let i = 0; i < cells; i++) {
      const fx1 = -1 + (2 * i) / cells, fx2 = -1 + (2 * (i + 1)) / cells;
      polygon(g,
        p1.x + p1.w * fx1, p1.y, p1.x + p1.w * fx2, p1.y,
        p2.x + p2.w * fx2, p2.y, p2.x + p2.w * fx1, p2.y,
        (i + seg.index) % 2 ? "#f8f8f8" : "#1c1c22");
    }
  } else if (alt) {
    // Lane dashes at the third-points.
    for (const fx of [-1 / 3, 1 / 3]) {
      const lw1 = p1.w / 48, lw2 = p2.w / 48;
      polygon(g, p1.x + p1.w * fx - lw1, p1.y, p1.x + p1.w * fx + lw1, p1.y,
                 p2.x + p2.w * fx + lw2, p2.y, p2.x + p2.w * fx - lw2, p2.y,
                 PALETTE.lane);
    }
  }
  if (seg.fog > 0) {
    g.globalAlpha = seg.fog;
    g.fillStyle = PALETTE.fog;
    g.fillRect(0, p2.y, W, p1.y - p2.y);
    g.globalAlpha = 1;
  }
}

// A kart from behind: fat rear tyres, wing, exhausts, driver helmet.
export function drawKart(g, cx, baseY, w, racer, opts = {}) {
  const h = w * 0.62;
  const tilt = opts.tilt || 0;
  const bounce = opts.bounce || 0;
  g.save();
  g.translate(cx, baseY + bounce);
  g.rotate(tilt);
  if (opts.spinAngle) g.rotate(opts.spinAngle);

  // Shadow
  g.fillStyle = "rgba(20,8,30,0.38)";
  g.beginPath(); g.ellipse(0, -h * 0.03, w * 0.52, h * 0.10, 0, 0, Math.PI * 2); g.fill();

  // Boost flames
  if (opts.boosting) {
    for (const fx of [-0.20, 0.20]) {
      const flick = 0.75 + Math.random() * 0.6;
      const grad = g.createLinearGradient(0, -h * 0.22, 0, -h * 0.22 + h * 0.55 * flick);
      grad.addColorStop(0, "#fff3b0"); grad.addColorStop(0.45, "#ff9f1c");
      grad.addColorStop(1, "rgba(217,59,59,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(w * fx - w * 0.07, -h * 0.24);
      g.lineTo(w * fx + w * 0.07, -h * 0.24);
      g.lineTo(w * fx, -h * 0.24 + h * 0.58 * flick);
      g.closePath(); g.fill();
    }
  }

  // Rear tyres with hubcaps
  for (const side of [-1, 1]) {
    const tx = side * w * 0.40;
    g.fillStyle = "#17171d";
    roundRect(g, tx - w * 0.115, -h * 0.46, w * 0.23, h * 0.46, w * 0.07); g.fill();
    g.fillStyle = "#2c2c36";
    roundRect(g, tx - w * 0.115, -h * 0.46, w * 0.23, h * 0.16, w * 0.07); g.fill();
    g.fillStyle = "#cfd6e4";
    g.beginPath(); g.arc(tx, -h * 0.20, w * 0.055, 0, Math.PI * 2); g.fill();
    g.fillStyle = racer.trim;
    g.beginPath(); g.arc(tx, -h * 0.20, w * 0.028, 0, Math.PI * 2); g.fill();
  }
  // Front tyres peeking out
  for (const side of [-1, 1]) {
    g.fillStyle = "#1d1d24";
    roundRect(g, side * w * 0.34 - w * 0.07, -h * 0.52, w * 0.14, h * 0.30, w * 0.05); g.fill();
  }

  // Chassis and seat back
  g.fillStyle = racer.trim;
  roundRect(g, -w * 0.36, -h * 0.52, w * 0.72, h * 0.34, w * 0.10); g.fill();
  g.fillStyle = racer.body;
  roundRect(g, -w * 0.33, -h * 0.60, w * 0.66, h * 0.34, w * 0.10); g.fill();
  g.fillStyle = "rgba(255,255,255,0.35)";
  roundRect(g, -w * 0.33, -h * 0.60, w * 0.66, h * 0.10, w * 0.05); g.fill();

  // Rear wing on struts
  g.fillStyle = "#22222b";
  g.fillRect(-w * 0.20, -h * 0.86, w * 0.05, h * 0.30);
  g.fillRect(w * 0.15, -h * 0.86, w * 0.05, h * 0.30);
  g.fillStyle = racer.trim;
  roundRect(g, -w * 0.46, -h * 0.98, w * 0.92, h * 0.15, w * 0.05); g.fill();
  g.fillStyle = racer.body;
  roundRect(g, -w * 0.46, -h * 0.98, w * 0.92, h * 0.06, w * 0.03); g.fill();
  if (w > 90) {
    g.fillStyle = "#fff7e8";
    g.font = `900 ${Math.round(h * 0.11)}px "Trebuchet MS", sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(racer.name, 0, -h * 0.905);
  }

  // Driver: suit shoulders, helmet with stripe and visor glint
  g.fillStyle = racer.trim;
  roundRect(g, -w * 0.17, -h * 0.78, w * 0.34, h * 0.26, w * 0.09); g.fill();
  g.fillStyle = racer.helmet;
  g.beginPath(); g.arc(0, -h * 0.86, w * 0.155, 0, Math.PI * 2); g.fill();
  g.fillStyle = racer.body;
  g.beginPath();
  g.arc(0, -h * 0.86, w * 0.155, Math.PI * 1.15, Math.PI * 1.85);
  g.lineTo(0, -h * 0.86); g.closePath(); g.fill();
  g.fillStyle = "rgba(30,30,50,0.75)";
  roundRect(g, -w * 0.13, -h * 0.90, w * 0.26, h * 0.07, w * 0.03); g.fill();

  // Exhaust pipes
  for (const fx of [-0.20, 0.20]) {
    g.fillStyle = "#9aa3b5";
    g.beginPath(); g.arc(w * fx, -h * 0.26, w * 0.045, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#33333f";
    g.beginPath(); g.arc(w * fx, -h * 0.26, w * 0.028, 0, Math.PI * 2); g.fill();
  }

  // Bubble shield
  if (opts.shield) {
    g.strokeStyle = "rgba(150,230,255,0.9)";
    g.lineWidth = Math.max(2, w * 0.02);
    g.fillStyle = "rgba(150,230,255,0.16)";
    g.beginPath(); g.arc(0, -h * 0.52, w * 0.56, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.8)";
    g.beginPath(); g.arc(0, -h * 0.52, w * 0.56, Math.PI * 1.15, Math.PI * 1.5); g.stroke();
  }
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawSprite(g, kind, cx, baseY, w, time) {
  const h = w;
  if (kind === "lantern") {
    g.strokeStyle = "#3a2418"; g.lineWidth = Math.max(2, w * 0.045);
    g.beginPath(); g.moveTo(cx, baseY); g.lineTo(cx, baseY - h * 0.92); g.stroke();
    const sway = Math.sin(time * 2 + cx * 0.01) * w * 0.03;
    const glow = g.createRadialGradient(cx + sway, baseY - h * 0.86, 2, cx + sway, baseY - h * 0.86, w * 0.42);
    glow.addColorStop(0, "rgba(255,200,90,0.85)");
    glow.addColorStop(1, "rgba(255,160,60,0)");
    g.fillStyle = glow;
    g.fillRect(cx + sway - w * 0.42, baseY - h * 1.28, w * 0.84, w * 0.84);
    g.fillStyle = "#ffb340";
    g.beginPath(); g.ellipse(cx + sway, baseY - h * 0.86, w * 0.13, w * 0.17, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#c2431f";
    g.fillRect(cx + sway - w * 0.09, baseY - h * 1.05, w * 0.18, h * 0.045);
    g.fillRect(cx + sway - w * 0.09, baseY - h * 0.71, w * 0.18, h * 0.045);
  } else if (kind === "palm") {
    g.strokeStyle = "#6b4423"; g.lineWidth = Math.max(3, w * 0.07); g.lineCap = "round";
    g.beginPath();
    g.moveTo(cx, baseY);
    g.quadraticCurveTo(cx + w * 0.10, baseY - h * 0.6, cx + w * 0.24, baseY - h * 0.98);
    g.stroke();
    g.strokeStyle = "#1e7d46"; g.lineWidth = Math.max(2, w * 0.05);
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.08 + i * 0.17);
      g.beginPath();
      g.moveTo(cx + w * 0.24, baseY - h * 0.98);
      g.quadraticCurveTo(
        cx + w * 0.24 + Math.cos(a) * w * 0.42, baseY - h * 0.98 - Math.sin(a) * h * 0.30,
        cx + w * 0.24 + Math.cos(a) * w * 0.62, baseY - h * 0.98 - Math.sin(a) * h * 0.12 + h * 0.16);
      g.stroke();
    }
  } else if (kind === "rock") {
    g.fillStyle = "#5a4a66";
    g.beginPath();
    g.moveTo(cx - w * 0.42, baseY); g.lineTo(cx - w * 0.26, baseY - h * 0.52);
    g.lineTo(cx + w * 0.05, baseY - h * 0.74); g.lineTo(cx + w * 0.40, baseY - h * 0.34);
    g.lineTo(cx + w * 0.46, baseY); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,190,150,0.35)";
    g.beginPath();
    g.moveTo(cx - w * 0.26, baseY - h * 0.52); g.lineTo(cx + w * 0.05, baseY - h * 0.74);
    g.lineTo(cx + w * 0.12, baseY - h * 0.30); g.lineTo(cx - w * 0.10, baseY - h * 0.22);
    g.closePath(); g.fill();
  } else if (kind === "sign") {
    g.fillStyle = "#3a2418";
    g.fillRect(cx - w * 0.03, baseY - h * 0.62, w * 0.06, h * 0.62);
    g.fillStyle = "#7b2d63";
    roundRect(g, cx - w * 0.52, baseY - h * 1.02, w * 1.04, h * 0.44, w * 0.06); g.fill();
    g.strokeStyle = "#ffd98a"; g.lineWidth = Math.max(2, w * 0.03); g.stroke();
    if (w > 70) {
      g.fillStyle = "#fff3d6";
      g.font = `900 ${Math.round(h * 0.17)}px "Trebuchet MS", sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("EMBERFALL", cx, baseY - h * 0.88);
      g.font = `800 ${Math.round(h * 0.13)}px "Trebuchet MS", sans-serif`;
      g.fillStyle = "#ffd98a";
      g.fillText("LANTERN GP", cx, baseY - h * 0.70);
    }
  } else if (kind === "gate") {
    // Vermilion gate straddling the road (offset 0, width = road width).
    g.fillStyle = "#c93a22";
    const postW = w * 0.055, topY = baseY - h * 0.62;
    g.fillRect(cx - w * 0.56, topY, postW, h * 0.62);
    g.fillRect(cx + w * 0.56 - postW, topY, postW, h * 0.62);
    roundRect(g, cx - w * 0.68, topY - h * 0.10, w * 1.36, h * 0.085, h * 0.03); g.fill();
    g.fillRect(cx - w * 0.58, topY + h * 0.10, w * 1.16, h * 0.055);
    g.fillRect(cx - postW / 2, topY - h * 0.02, postW, h * 0.16);
  }
}

function drawCrate(g, cx, baseY, w, time) {
  const bob = Math.sin(time * 3.2 + cx * 0.02) * w * 0.08;
  const y = baseY - w * 0.55 + bob;
  const glow = g.createRadialGradient(cx, y, 2, cx, y, w * 0.85);
  glow.addColorStop(0, "rgba(120,230,255,0.55)");
  glow.addColorStop(1, "rgba(120,230,255,0)");
  g.fillStyle = glow;
  g.fillRect(cx - w * 0.85, y - w * 0.85, w * 1.7, w * 1.7);
  const grad = g.createLinearGradient(cx, y - w / 2, cx, y + w / 2);
  grad.addColorStop(0, "#7be7ff"); grad.addColorStop(0.5, "#2ea8ff"); grad.addColorStop(1, "#7b2d9e");
  g.fillStyle = grad;
  roundRect(g, cx - w / 2, y - w / 2, w, w, w * 0.16); g.fill();
  g.strokeStyle = "#ffffff"; g.lineWidth = Math.max(2, w * 0.05); g.stroke();
  g.fillStyle = "#ffffff";
  g.font = `900 ${Math.round(w * 0.72)}px "Trebuchet MS", sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("?", cx, y + w * 0.04);
}

function drawBoostPad(g, seg, pad) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const cx1 = p1.x + p1.w * pad.x, cx2 = p2.x + p2.w * pad.x;
  const w1 = p1.w * 0.30, w2 = p2.w * 0.30;
  polygon(g, cx1 - w1, p1.y, cx1 + w1, p1.y, cx2 + w2, p2.y, cx2 - w2, p2.y, "#ff9f1c");
  polygon(g, cx1 - w1 * 0.55, p1.y, cx1 + w1 * 0.55, p1.y,
             cx2 + w2 * 0.55, p2.y, cx2 - w2 * 0.55, p2.y, "#ffd166");
}

function drawMine(g, cx, baseY, w, time) {
  const pulse = 0.85 + Math.sin(time * 6 + cx) * 0.15;
  g.fillStyle = "#ff5d8f";
  g.beginPath(); g.ellipse(cx, baseY - w * 0.16, w * 0.42 * pulse, w * 0.24, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#ffd166";
  g.beginPath(); g.arc(cx, baseY - w * 0.30, w * 0.13, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#7b1e4d";
  g.font = `900 ${Math.round(w * 0.34)}px "Trebuchet MS", sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  if (w > 34) g.fillText("!", cx, baseY - w * 0.16);
}

// Main scene draw. S carries the whole race state from main.js.
export function drawScene(g, S) {
  const { width: W, height: H } = VIEW;
  const track = S.track;
  const segments = track.segments;
  const base = S.baseSegment;
  const basePercent = S.basePercent;
  const playerSeg = S.playerSegment;
  const playerPercent = S.playerPercent;
  const playerY = playerSeg.p1.world.y +
    (playerSeg.p2.world.y - playerSeg.p1.world.y) * playerPercent;

  drawSky(g, S.skyOffset, S.hillOffset, S.time);

  let maxY = H;
  let x = 0;
  let dx = -(base.curve * basePercent);
  for (let n = 0; n < VIEW.drawDistance; n++) {
    const seg = segments[(base.index + n) % segments.length];
    seg.looped = seg.index < base.index;
    seg.fog = Math.pow(n / VIEW.drawDistance, 2) * 0.72;
    seg.clip = maxY;
    project(seg.p1, S.playerX * ROAD_W - x, VIEW.cameraHeight + playerY,
      S.camZ - (seg.looped ? track.trackLength : 0));
    project(seg.p2, S.playerX * ROAD_W - x - dx, VIEW.cameraHeight + playerY,
      S.camZ - (seg.looped ? track.trackLength : 0));
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= VIEW.cameraDepth ||
        seg.p2.screen.y >= seg.p1.screen.y ||
        seg.p2.screen.y >= maxY) continue;
    drawSegment(g, seg);
    for (const pad of seg.pads) drawBoostPad(g, seg, pad);
    maxY = seg.p1.screen.y;
  }

  // Sprites, crates, mines and rival karts, far to near.
  for (let n = VIEW.drawDistance - 1; n > 0; n--) {
    const seg = segments[(base.index + n) % segments.length];
    const scale = seg.p1.screen.scale;
    if (!scale || seg.p1.camera.z <= VIEW.cameraDepth) continue;
    const destY = seg.p1.screen.y;
    for (const spr of seg.sprites) {
      const destX = seg.p1.screen.x + scale * spr.offset * ROAD_W * W / 2;
      const destW = spr.kind === "gate"
        ? scale * ROAD_W * W * 0.62
        : scale * ROAD_W * W * 0.16;
      if (destY > seg.clip + destW) continue;
      drawSprite(g, spr.kind, destX, destY, destW, S.time);
    }
    for (const crate of seg.crates) {
      if (crate.taken > S.time) continue;
      const destX = seg.p1.screen.x + scale * crate.x * ROAD_W * W / 2;
      drawCrate(g, destX, destY, Math.max(6, scale * ROAD_W * W * 0.075), S.time);
    }
    for (const mine of seg.mines) {
      const destX = seg.p1.screen.x + scale * mine.x * ROAD_W * W / 2;
      drawMine(g, destX, destY, Math.max(5, scale * ROAD_W * W * 0.06), S.time);
    }
    for (const r of S.racers) {
      if (r.isPlayer || r.segment !== seg) continue;
      const pct = (r.z % SEG_LEN) / SEG_LEN;
      const destX = seg.p1.screen.x + scale * r.x * ROAD_W * W / 2;
      const destY2 = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
      const kartW = Math.max(8, scale * ROAD_W * W * 0.19);
      if (destY2 > seg.clip + kartW) continue;
      drawKart(g, destX, destY2, kartW, r, {
        tilt: -seg.curve * 0.012,
        boosting: r.boost > 0,
        shield: r.shield > 0,
        spinAngle: r.spin > 0 ? (1.2 - r.spin) * Math.PI * 2 : 0,
        bounce: Math.sin(S.time * 22 + r.wobble) * kartW * 0.012,
      });
    }
  }

  // Seeker sparks in flight.
  for (const s of S.seekers) {
    const rel = s.progress - S.player.progress;
    if (rel < -400 || rel > 16000) continue;
    const scale = VIEW.cameraDepth / Math.max(220, rel + VIEW.playerZ);
    const sx = W / 2 + scale * (s.x - S.playerX) * ROAD_W * W / 2;
    const sy = H * 0.62 - scale * 900 * H / 2;
    const r = Math.max(5, scale * ROAD_W * W * 0.05);
    const glow = g.createRadialGradient(sx, sy, 1, sx, sy, r * 2.6);
    glow.addColorStop(0, "rgba(255,240,170,0.95)");
    glow.addColorStop(1, "rgba(255,160,40,0)");
    g.fillStyle = glow;
    g.fillRect(sx - r * 2.6, sy - r * 2.6, r * 5.2, r * 5.2);
    g.fillStyle = "#fff7d6";
    g.font = `${Math.round(r * 1.7)}px sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("✨", sx, sy);
  }

  // Drift smoke behind the player kart.
  for (const p of S.particles) {
    g.globalAlpha = Math.max(0, p.life) * 0.5;
    g.fillStyle = p.color;
    g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;

  // The player's own kart, big at the bottom of the screen.
  const speedRatio = S.player.speed / S.maxSpeed;
  const bounce = Math.sin(S.time * 26) * 2.2 * speedRatio;
  const kartW = 300;
  const kartX = W / 2 + S.steerVisual * 26;
  const kartY = H - 26 + bounce;
  drawKart(g, kartX, kartY, kartW, S.player, {
    tilt: S.steerVisual * 0.10 + (S.drifting ? S.driftDir * 0.16 : 0),
    boosting: S.player.boost > 0,
    shield: S.player.shield > 0,
    spinAngle: S.player.spin > 0 ? (1.2 - S.player.spin) * Math.PI * 2 : 0,
  });

  // Speed streaks while boosting.
  if (S.player.boost > 0) {
    g.strokeStyle = "rgba(255,240,200,0.5)";
    g.lineWidth = 3; g.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + S.time * 3;
      const r1 = 300 + (i % 3) * 60, r2 = r1 + 90;
      g.beginPath();
      g.moveTo(W / 2 + Math.cos(a) * r1 * 1.5, H / 2 + Math.sin(a) * r1 * 0.8);
      g.lineTo(W / 2 + Math.cos(a) * r2 * 1.5, H / 2 + Math.sin(a) * r2 * 0.8);
      g.stroke();
    }
  }
}

function panel(g, x, y, w, h, alpha = 0.72) {
  g.fillStyle = `rgba(26,10,48,${alpha})`;
  roundRect(g, x, y, w, h, 14); g.fill();
  g.strokeStyle = "rgba(255,179,64,0.75)"; g.lineWidth = 2; g.stroke();
}

export function formatTime(t) {
  if (t === null || t === undefined) return "--:--.-";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

export function drawHud(g, S) {
  const { width: W } = VIEW;
  g.textBaseline = "middle";

  // Lap + position, top left.
  panel(g, 18, 16, 252, 104);
  g.textAlign = "left";
  g.fillStyle = "#ffd98a";
  g.font = '800 19px "Trebuchet MS", sans-serif';
  g.fillText(`LAP ${Math.min(S.player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 38, 44);
  g.fillStyle = "#ffffff";
  g.font = '900 54px "Trebuchet MS", sans-serif';
  g.fillText(ordinal(S.position), 36, 92);
  g.font = '800 20px "Trebuchet MS", sans-serif';
  g.fillStyle = "#f3d9ff";
  g.fillText(`of ${S.racers.length}`, 132, 96);

  // Standings tower under it.
  panel(g, 18, 132, 196, 30 + S.standings.length * 27, 0.58);
  S.standings.forEach((r, i) => {
    const y = 152 + i * 27;
    g.fillStyle = r.body;
    roundRect(g, 32, y - 9, 18, 18, 5); g.fill();
    g.fillStyle = r.isPlayer ? "#ffd166" : "#ffffff";
    g.font = `${r.isPlayer ? 900 : 700} 17px "Trebuchet MS", sans-serif`;
    g.fillText(`${i + 1}. ${r.name}`, 58, y);
    if (r.finishTime !== null) {
      g.textAlign = "right";
      g.fillStyle = "#b7f0c8";
      g.font = '700 14px "Trebuchet MS", sans-serif';
      g.fillText("🏁", 202, y);
      g.textAlign = "left";
    }
  });

  // Clock, top centre, with the cup name above it.
  g.textAlign = "center";
  g.fillStyle = "rgba(255,217,138,0.95)";
  g.font = '900 17px "Trebuchet MS", sans-serif';
  g.fillText("🏮 EMBERFALL LANTERN GP 🏮", W / 2, 84);
  panel(g, W / 2 - 118, 16, 236, 58);
  g.textAlign = "center";
  g.fillStyle = "#ffffff";
  g.font = '900 34px "Trebuchet MS", sans-serif';
  g.fillText(formatTime(S.raceTime), W / 2, 46);

  // Minimap, top right.
  const mapW = 196, mapH = 168, mapX = W - mapW - 18, mapY = 16;
  panel(g, mapX, mapY, mapW, mapH, 0.62);
  g.strokeStyle = "rgba(255,243,214,0.9)";
  g.lineWidth = 5; g.lineJoin = "round";
  g.beginPath();
  S.minimap.forEach((p, i) => {
    const px = mapX + 18 + p.x * (mapW - 36);
    const py = mapY + 16 + p.y * (mapH - 32);
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  });
  g.closePath(); g.stroke();
  for (const r of S.racers) {
    const idx = ((Math.floor(r.z / SEG_LEN) % S.minimap.length) + S.minimap.length) % S.minimap.length;
    const p = S.minimap[idx];
    const px = mapX + 18 + p.x * (mapW - 36);
    const py = mapY + 16 + p.y * (mapH - 32);
    g.fillStyle = r.body;
    g.beginPath(); g.arc(px, py, r.isPlayer ? 7 : 5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = r.isPlayer ? "#ffffff" : "rgba(0,0,0,0.4)";
    g.lineWidth = 2; g.stroke();
  }

  // Item slot, bottom left.
  panel(g, 18, VIEW.height - 138, 140, 122, 0.78);
  g.textAlign = "center";
  if (S.roulette > 0) {
    const keys = Object.keys(ITEMS);
    const shown = ITEMS[keys[Math.floor(S.time * 14) % keys.length]];
    g.font = "58px sans-serif";
    g.fillText(shown.icon, 88, VIEW.height - 82);
    g.fillStyle = "#ffd98a";
    g.font = '800 14px "Trebuchet MS", sans-serif';
    g.fillText("ROLLING…", 79, VIEW.height - 34);
  } else if (S.player.item) {
    const item = ITEMS[S.player.item];
    g.font = "58px sans-serif";
    g.fillText(item.icon, 88, VIEW.height - 88);
    g.fillStyle = "#ffd166";
    g.font = '900 14px "Trebuchet MS", sans-serif';
    g.fillText(item.label, 88, VIEW.height - 40);
    g.fillStyle = "#f3d9ff";
    g.font = '700 13px "Trebuchet MS", sans-serif';
    g.fillText("SPACE to use", 88, VIEW.height - 22);
  } else {
    g.fillStyle = "rgba(255,243,214,0.55)";
    g.font = '900 44px "Trebuchet MS", sans-serif';
    g.fillText("?", 79, VIEW.height - 84);
    g.font = '700 13px "Trebuchet MS", sans-serif';
    g.fillText("grab a crate", 79, VIEW.height - 34);
  }

  // Speedometer, bottom right.
  const kmh = Math.round((S.player.speed / S.maxSpeed) * 148);
  panel(g, W - 216, VIEW.height - 118, 198, 102, 0.78);
  g.textAlign = "center";
  g.fillStyle = S.player.boost > 0 ? "#ffd166" : "#ffffff";
  g.font = '900 56px "Trebuchet MS", sans-serif';
  g.fillText(String(kmh), W - 132, VIEW.height - 72);
  g.fillStyle = "#f3d9ff";
  g.font = '800 16px "Trebuchet MS", sans-serif';
  g.fillText("km/h", W - 58, VIEW.height - 58);
  // Drift charge bar.
  if (S.drifting || S.driftCharge > 0.02) {
    const bw = 168, bx = W - 216 + 15, by = VIEW.height - 30;
    g.fillStyle = "rgba(255,255,255,0.18)";
    roundRect(g, bx, by, bw, 11, 6); g.fill();
    g.fillStyle = S.driftCharge >= 1 ? "#ff5d8f" : S.driftCharge >= 0.55 ? "#38b6ff" : "#ffd166";
    roundRect(g, bx, by, bw * Math.min(1, S.driftCharge), 11, 6); g.fill();
    g.fillStyle = "#ffffff";
    g.font = '900 12px "Trebuchet MS", sans-serif';
    g.fillText(S.driftCharge >= 1 ? "RELEASE FOR MEGA BOOST!" : "DRIFT CHARGE", W - 117, by - 13);
  }

  // Centre announcements and the countdown.
  if (S.message && S.time < S.messageUntil) {
    g.textAlign = "center";
    g.font = '900 54px "Trebuchet MS", sans-serif';
    g.lineWidth = 9; g.strokeStyle = "rgba(43,16,84,0.9)";
    g.strokeText(S.message, W / 2, 168);
    g.fillStyle = "#ffd166";
    g.fillText(S.message, W / 2, 168);
  }
  if (S.countdown !== null) {
    g.textAlign = "center";
    g.font = '900 150px "Trebuchet MS", sans-serif';
    g.lineWidth = 16; g.strokeStyle = "rgba(43,16,84,0.9)";
    const label = S.countdown > 0 ? String(Math.ceil(S.countdown)) : "GO!";
    g.strokeText(label, W / 2, 320);
    g.fillStyle = S.countdown > 0 ? "#ffffff" : "#3ddc84";
    g.fillText(label, W / 2, 320);
  }
  if (S.paused) {
    g.fillStyle = "rgba(20,8,40,0.55)";
    g.fillRect(0, 0, W, VIEW.height);
    g.textAlign = "center";
    g.fillStyle = "#ffffff";
    g.font = '900 64px "Trebuchet MS", sans-serif';
    g.fillText("PAUSED", W / 2, VIEW.height / 2);
  }
}
