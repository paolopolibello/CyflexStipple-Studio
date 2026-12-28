/**
 * Opere procedurali integrate ad alto contrasto chiaroscuro
 * per provare immediatamente il motore artistico di foratura prima di caricare una foto.
 */
window.DemoArt = (function () {
  "use strict";

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  /**
   * 1. Bust/Portrait sculptural silhouette with dramatic Rembrandt chiaroscuro lighting
   */
  function createPortraitDemo() {
    const w = 900;
    const h = 1100;
    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d");

    // Soft bright alabaster studio background (very few/no holes outside subject)
    const bg = ctx.createRadialGradient(w * 0.42, h * 0.36, 90, w * 0.5, h * 0.5, w * 0.85);
    bg.addColorStop(0, "#fdfcfa");
    bg.addColorStop(0.62, "#f1eee8");
    bg.addColorStop(1, "#dfd9ce");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle dark drapery / hair halo behind right side (Rembrandt feel)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(w * 0.51, h * 0.41, 275, 345, -0.04, 0, Math.PI * 2);
    const hair = ctx.createRadialGradient(w * 0.36, h * 0.25, 40, w * 0.56, h * 0.44, 360);
    hair.addColorStop(0, "#2f2c2b");
    hair.addColorStop(0.55, "#151313");
    hair.addColorStop(1, "#09090a");
    ctx.fillStyle = hair;
    ctx.fill();
    ctx.restore();

    // Sweeping dark sculptural locks
    ctx.save();
    ctx.fillStyle = "#0e0c0c";
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      const ang = -0.35 + i * 0.09;
      ctx.ellipse(w * (0.31 + i * 0.05), h * (0.28 + Math.abs(i - 4) * 0.03), 65 + (i % 3) * 18, 260, ang, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Shoulders & neck (shadowed right side, sunlit left clavicle)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h * 1.02);
    ctx.bezierCurveTo(w * 0.18, h * 0.8, w * 0.33, h * 0.74, w * 0.41, h * 0.65);
    ctx.lineTo(w * 0.6, h * 0.65);
    ctx.bezierCurveTo(w * 0.69, h * 0.75, w * 0.84, h * 0.81, w * 0.88, h * 1.02);
    ctx.closePath();
    const sh = ctx.createLinearGradient(w * 0.22, h * 0.72, w * 0.78, h * 0.96);
    sh.addColorStop(0, "#dad4cb");
    sh.addColorStop(0.35, "#9c948b");
    sh.addColorStop(0.68, "#292320");
    sh.addColorStop(1, "#0c0a0a");
    ctx.fillStyle = sh;
    ctx.fill();
    ctx.restore();

    // Neck cast shadow under chin
    const neckShadow = ctx.createRadialGradient(w * 0.52, h * 0.67, 10, w * 0.54, h * 0.72, 130);
    neckShadow.addColorStop(0, "rgba(8,6,6,0.94)");
    neckShadow.addColorStop(0.55, "rgba(18,14,13,0.68)");
    neckShadow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = neckShadow;
    ctx.fillRect(w * 0.3, h * 0.58, w * 0.45, h * 0.3);

    // Sculpted face oval
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.19);
    ctx.bezierCurveTo(w * 0.68, h * 0.2, w * 0.72, h * 0.39, w * 0.68, h * 0.52);
    ctx.bezierCurveTo(w * 0.64, h * 0.64, w * 0.56, h * 0.695, w * 0.495, h * 0.7);
    ctx.bezierCurveTo(w * 0.41, h * 0.69, w * 0.33, h * 0.62, w * 0.31, h * 0.49);
    ctx.bezierCurveTo(w * 0.29, h * 0.34, w * 0.34, h * 0.2, w * 0.5, h * 0.19);
    ctx.closePath();

    // Rembrandt lighting across face (warm bright left cheek, dramatic deep shadow right side)
    const faceGrad = ctx.createLinearGradient(w * 0.29, h * 0.3, w * 0.72, h * 0.56);
    faceGrad.addColorStop(0.0, "#fcfbf8");
    faceGrad.addColorStop(0.32, "#ece7df");
    faceGrad.addColorStop(0.5, "#b3a99f");
    faceGrad.addColorStop(0.66, "#3f3733");
    faceGrad.addColorStop(0.84, "#151211");
    faceGrad.addColorStop(1.0, "#0b0909");
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.clip();

    // Rembrandt highlight triangle on shadowed cheek
    const tri = ctx.createRadialGradient(w * 0.57, h * 0.48, 4, w * 0.57, h * 0.49, 68);
    tri.addColorStop(0, "rgba(248,244,238,0.68)");
    tri.addColorStop(0.55, "rgba(185,175,165,0.22)");
    tri.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = tri;
    ctx.fillRect(w * 0.48, h * 0.4, 180, 180);

    // Forehead highlight
    const fh = ctx.createRadialGradient(w * 0.42, h * 0.3, 10, w * 0.42, h * 0.31, 130);
    fh.addColorStop(0, "rgba(255,255,255,0.88)");
    fh.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = fh;
    ctx.fillRect(0, 0, w, h);

    // Cheekbone hollow shadow (left subtle, right deep)
    const chL = ctx.createRadialGradient(w * 0.36, h * 0.53, 8, w * 0.37, h * 0.54, 95);
    chL.addColorStop(0, "rgba(50,42,38,0.34)");
    chL.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = chL;
    ctx.fillRect(0, 0, w, h);

    // Brow bone & eyes sockets
    const drawSocket = (cx, cy, rx, ry, alpha) => {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx * 1.4);
      g.addColorStop(0, `rgba(12,10,10,${alpha})`);
      g.addColorStop(0.6, `rgba(38,32,29,${alpha * 0.58})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.45, ry * 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    drawSocket(w * 0.415, h * 0.415, 42, 24, 0.72);
    drawSocket(w * 0.585, h * 0.415, 44, 25, 0.92);

    // Sculpted eyebrows
    ctx.strokeStyle = "#100d0d";
    ctx.lineCap = "round";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, h * 0.388);
    ctx.quadraticCurveTo(w * 0.41, h * 0.352, w * 0.47, h * 0.382);
    ctx.stroke();
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(w * 0.53, h * 0.382);
    ctx.quadraticCurveTo(w * 0.59, h * 0.352, w * 0.655, h * 0.388);
    ctx.stroke();

    // Eyes (bright sclera glint + dark crisp iris/lash)
    const drawEye = (cx, cy) => {
      ctx.fillStyle = "#e8e4de";
      ctx.beginPath();
      ctx.ellipse(cx, cy, 29, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0b090a";
      ctx.beginPath();
      ctx.arc(cx - 2, cy, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#faf8f5";
      ctx.beginPath();
      ctx.arc(cx - 6, cy - 4, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#090707";
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(cx - 33, cy + 1);
      ctx.quadraticCurveTo(cx, cy - 19, cx + 33, cy + 2);
      ctx.stroke();
    };
    drawEye(w * 0.418, h * 0.422);
    drawEye(w * 0.582, h * 0.422);

    // Nose bridge highlight & dramatic shadow side
    ctx.fillStyle = "rgba(255,253,249,0.85)";
    ctx.beginPath();
    ctx.moveTo(w * 0.49, h * 0.37);
    ctx.quadraticCurveTo(w * 0.478, h * 0.47, w * 0.475, h * 0.525);
    ctx.lineTo(w * 0.5, h * 0.525);
    ctx.lineTo(w * 0.502, h * 0.37);
    ctx.closePath();
    ctx.fill();

    const noseSh = ctx.createLinearGradient(w * 0.5, h * 0.39, w * 0.58, h * 0.53);
    noseSh.addColorStop(0, "rgba(18,14,13,0.82)");
    noseSh.addColorStop(0.5, "rgba(20,16,15,0.48)");
    noseSh.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = noseSh;
    ctx.beginPath();
    ctx.moveTo(w * 0.502, h * 0.375);
    ctx.lineTo(w * 0.57, h * 0.52);
    ctx.lineTo(w * 0.505, h * 0.545);
    ctx.closePath();
    ctx.fill();

    // Nose underside & nostrils
    ctx.fillStyle = "#120d0c";
    ctx.beginPath();
    ctx.ellipse(w * 0.478, h * 0.534, 9.5, 5.5, 0.25, 0, Math.PI * 2);
    ctx.ellipse(w * 0.522, h * 0.534, 9.5, 5.5, -0.25, 0, Math.PI * 2);
    ctx.fill();
    const noseUnder = ctx.createRadialGradient(w * 0.5, h * 0.548, 5, w * 0.51, h * 0.555, 34);
    noseUnder.addColorStop(0, "rgba(10,8,8,0.8)");
    noseUnder.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = noseUnder;
    ctx.fillRect(w * 0.44, h * 0.52, 120, 65);

    // Sculpted lips
    ctx.fillStyle = "#261d1a";
    ctx.beginPath();
    ctx.moveTo(w * 0.425, h * 0.6);
    ctx.quadraticCurveTo(w * 0.472, h * 0.575, w * 0.5, h * 0.585);
    ctx.quadraticCurveTo(w * 0.528, h * 0.575, w * 0.575, h * 0.6);
    ctx.quadraticCurveTo(w * 0.5, h * 0.608, w * 0.425, h * 0.6);
    ctx.fill();

    ctx.fillStyle = "#524640";
    ctx.beginPath();
    ctx.moveTo(w * 0.432, h * 0.602);
    ctx.quadraticCurveTo(w * 0.5, h * 0.642, w * 0.568, h * 0.602);
    ctx.quadraticCurveTo(w * 0.5, h * 0.614, w * 0.432, h * 0.602);
    ctx.fill();

    // Lip center line & chin shadow
    ctx.strokeStyle = "#0a0707";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w * 0.422, h * 0.601);
    ctx.quadraticCurveTo(w * 0.5, h * 0.609, w * 0.578, h * 0.601);
    ctx.stroke();

    const chinSh = ctx.createRadialGradient(w * 0.5, h * 0.64, 5, w * 0.51, h * 0.648, 36);
    chinSh.addColorStop(0, "rgba(18,14,13,0.7)");
    chinSh.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = chinSh;
    ctx.fillRect(w * 0.42, h * 0.61, 160, 75);

    ctx.restore();

    // Hair wisps framing the illuminated side for organic stipple flow lines
    ctx.save();
    ctx.strokeStyle = "rgba(18,15,15,0.85)";
    for (let i = 0; i < 6; i++) {
      ctx.lineWidth = 10 + i * 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.44 - i * 16, h * 0.21);
      ctx.bezierCurveTo(w * 0.25 - i * 10, h * 0.34, w * 0.26 - i * 4, h * 0.56, w * 0.34 + i * 6, h * 0.72);
      ctx.stroke();
    }
    ctx.restore();

    // Gentle softening blur so tonal transitions feel photographic and flow smoothly
    return softenCanvas(c, 2.2);
  }

  /**
   * 2. Classical still-life volumes (sphere + torus arch + cast shadows)
   */
  function createVolumesDemo() {
    const w = 1000;
    const h = 720;
    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#f7f5f0";
    ctx.fillRect(0, 0, w, h);

    // Horizon table band
    const tbl = ctx.createLinearGradient(0, h * 0.66, 0, h);
    tbl.addColorStop(0, "#cbc4b9");
    tbl.addColorStop(1, "#ebe6de");
    ctx.fillStyle = tbl;
    ctx.fillRect(0, h * 0.68, w, h * 0.32);

    // Cast shadow ellipse
    ctx.save();
    ctx.translate(w * 0.61, h * 0.725);
    ctx.scale(1.0, 0.28);
    const cs = ctx.createRadialGradient(0, 0, 20, 0, 0, 240);
    cs.addColorStop(0, "#090808");
    cs.addColorStop(0.55, "#312d2a");
    cs.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = cs;
    ctx.beginPath();
    ctx.arc(0, 0, 240, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Sculpted sphere with rich chiaroscuro + bounced rim light
    const sx = w * 0.44;
    const sy = h * 0.46;
    const sr = 205;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.clip();
    const sg = ctx.createRadialGradient(sx - 85, sy - 92, 12, sx + 22, sy + 28, sr * 1.15);
    sg.addColorStop(0.0, "#ffffff");
    sg.addColorStop(0.28, "#ebe7e1");
    sg.addColorStop(0.56, "#78726c");
    sg.addColorStop(0.8, "#161413");
    sg.addColorStop(0.95, "#2b2826");
    sg.addColorStop(1.0, "#4a4540");
    ctx.fillStyle = sg;
    ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.restore();

    // Secondary floating small dark orb
    const ox = w * 0.72;
    const oy = h * 0.36;
    const or = 82;
    const og = ctx.createRadialGradient(ox - 28, oy - 30, 5, ox + 10, oy + 12, or * 1.1);
    og.addColorStop(0, "#f2efe9");
    og.addColorStop(0.45, "#605a54");
    og.addColorStop(0.88, "#0f0d0c");
    og.addColorStop(1, "#2a2724");
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(ox, oy, or, 0, Math.PI * 2);
    ctx.fill();

    // Dramatic sweeping ribbon arc behind
    ctx.save();
    ctx.strokeStyle = "#141212";
    ctx.lineWidth = 34;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(w * 0.52, h * 0.55, 310, Math.PI * 1.12, Math.PI * 1.78);
    ctx.stroke();
    ctx.restore();

    return softenCanvas(c, 1.5);
  }

  /**
   * 3. Organic sculptural wave / vortex (showcases Flow-Field stippling wonderfully!)
   */
  function createWaveDemo() {
    const w = 1000;
    const h = 700;
    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    const d = img.data;

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const dx = (u - 0.5) * 1.45;
        const dy = v - 0.5;
        const r = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const swirl =
          0.5 +
          0.32 * Math.sin(r * 19.0 - ang * 2.0 + Math.sin(u * 5.0) * 1.3) +
          0.24 * Math.cos(u * 8.0 + v * 6.0 - Math.sin(v * 9.0) * 0.8);
        const vig = Math.max(0, 1 - Math.pow(r * 1.25, 2.2));
        const val = 1.0 - Math.max(0, Math.min(1, swirl * vig * 1.18));
        const g = Math.round(val * 255);
        const i = (y * w + x) * 4;
        d[i] = g;
        d[i + 1] = g;
        d[i + 2] = g;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function softenCanvas(src, blurPx) {
    const out = makeCanvas(src.width, src.height);
    const ctx = out.getContext("2d");
    if (blurPx > 0 && "filter" in ctx) {
      ctx.filter = `blur(${blurPx}px)`;
    }
    ctx.drawImage(src, 0, 0);
    ctx.filter = "none";
    return out;
  }

  const PRESETS = {
    portrait: { label: "Ritratto Chiaroscuro", build: createPortraitDemo },
    volumes: { label: "Volumi Classici", build: createVolumesDemo },
    wave: { label: "Onda Organica", build: createWaveDemo },
  };

  const cache = {};
  function getDemo(id) {
    const key = PRESETS[id] ? id : "portrait";
    if (!cache[key]) cache[key] = PRESETS[key].build();
    return cache[key];
  }

  return { PRESETS, getDemo };
})();
