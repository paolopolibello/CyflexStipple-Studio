/**
 * CyflexStipple Engine
 * --------------------
 * - Campo tonale fisico (luminanza, edge boost Sobel, tensore di struttura / flow-field isofote)
 * - 3 motori artistici NON-halftone:
 *     1. "flow"    : Flow-Field Contour Stippling (fori adagiati lungo curve e ombre)
 *     2. "voronoi" : Weighted Voronoi / Centroidal Lloyd Stippling (Secord organico)
 *     3. "poisson" : Blue-Noise Poisson Multi-Raggio (istantaneo)
 * - Guardia strutturale anti-rottura rigida:
 *     - Ponte minimo di legno (anche anisotropo lungo vena X/Y per massello!)
 *     - Ridimensionamento automatico (14 -> 10 -> 8 -> 6 -> 4.5) al posto di sovrapposizioni
 *     - Heatmap porosita' locale / volume residuo legno
 *     - Rilevamento linee di perforazione ("effetto francobollo")
 * - Ottimizzatore percorso foratura (Piccoli->Grandi TSP o Scacchiera anti-vibrazione)
 */
window.StippleEngine = (function () {
  "use strict";

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // PRNG deterministico (Mulberry32) cosi' lo stesso seme riproduce esattamente la stessa opera
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Calcola la mappa fisica del tono in coordinate macchina Cyflex F900:
   *   x in [0..dx] (sinistra->destra), y in [0..dy] (basso battuta/pinza -> alto).
   */
  function buildToneField(sourceCanvasOrImg, cfg) {
    const dx = Number(cfg.dx) || 800;
    const dy = Number(cfg.dy) || 600;
    const maxGrid = 360;
    const scaleG = maxGrid / Math.max(dx, dy);
    const gw = Math.max(64, Math.round(dx * scaleG));
    const gh = Math.max(64, Math.round(dy * scaleG));

    const off = document.createElement("canvas");
    off.width = gw;
    off.height = gh;
    const ctx = off.getContext("2d", { willReadFrequently: true });

    // Sfondo "chiaro" se foto invertita e' false (nessun foro), scuro se invertita
    ctx.fillStyle = cfg.imgInvert ? "#000000" : "#ffffff";
    ctx.fillRect(0, 0, gw, gh);

    const srcW = sourceCanvasOrImg.width || sourceCanvasOrImg.naturalWidth || 1;
    const srcH = sourceCanvasOrImg.height || sourceCanvasOrImg.naturalHeight || 1;
    const aspect = srcW / Math.max(1, srcH);

    // Mantiene proporzioni 1:1 della foto rispetto al pannello fisico in mm
    const frame = Math.max(0, Number(cfg.frameMarginMm) || 0);
    const clampY = Math.max(0, Number(cfg.clampKeepoutY) || 0);
    const boxX0 = frame;
    const boxY0 = Math.max(frame, clampY);
    const boxW = Math.max(20, dx - 2 * frame);
    const boxH = Math.max(20, dy - frame - boxY0);

    let fitW = boxW;
    let fitH = fitW / Math.max(0.05, aspect);
    if (cfg.imgFit === "cover") {
      if (fitH < boxH) {
        fitH = boxH;
        fitW = fitH * aspect;
      }
    } else {
      if (fitH > boxH) {
        fitH = boxH;
        fitW = fitH * aspect;
      }
    }

    const userScale = Math.max(0.15, (Number(cfg.imgScalePct) || 100) / 100);
    const drawWmm = fitW * userScale;
    const drawHmm = fitH * userScale;
    const cxMm = boxX0 + boxW * 0.5 + (Number(cfg.imgOffsetX) || 0);
    const cyMm = boxY0 + boxH * 0.5 + (Number(cfg.imgOffsetY) || 0);

    // Convert to offscreen canvas coords (canvas Y=0 is TOP = machine Y=dy)
    const cxPx = (cxMm / dx) * gw;
    const cyPx = ((dy - cyMm) / dy) * gh;
    const drawWPx = (drawWmm / dx) * gw;
    const drawHPx = (drawHmm / dy) * gh;

    ctx.save();
    ctx.translate(cxPx, cyPx);
    if (cfg.imgMirrorX) ctx.scale(-1, 1);
    const rotRad = ((Number(cfg.imgRotateDeg) || 0) * Math.PI) / 180;
    if (rotRad !== 0) ctx.rotate(rotRad);
    ctx.drawImage(sourceCanvasOrImg, -drawWPx * 0.5, -drawHPx * 0.5, drawWPx, drawHPx);
    ctx.restore();

    const rgba = ctx.getImageData(0, 0, gw, gh).data;
    const n = gw * gh;
    const lum = new Float32Array(n); // row 0 = machine y=0 (bottom!)
    const dark = new Float32Array(n);
    const contrast = Number(cfg.imgContrast) || 1.2;
    const brightShift = (Number(cfg.imgBrightness) || 0) / 100;
    const gamma = Math.max(0.35, Number(cfg.toneGamma) || 1.25);
    const threshold = clamp(Number(cfg.threshold) || 0.08, 0, 0.92);
    const invert = Boolean(cfg.imgInvert);

    for (let my = 0; my < gh; my++) {
      const cy = gh - 1 - my; // flip canvas Y -> machine Y
      for (let mx = 0; mx < gw; mx++) {
        const pi = (cy * gw + mx) * 4;
        let l = (0.299 * rgba[pi] + 0.587 * rgba[pi + 1] + 0.114 * rgba[pi + 2]) / 255;
        l = clamp((l - 0.5) * contrast + 0.5 + brightShift, 0, 1);
        const i = my * gw + mx;
        lum[i] = l;
        const dRaw = invert ? l : 1 - l;
        if (dRaw <= threshold) {
          dark[i] = 0;
        } else {
          // Soft ramp above threshold (zero ugly hard silhouette cutout)
          const t = (dRaw - threshold) / Math.max(1e-4, 1 - threshold);
          dark[i] = Math.pow(t, gamma);
        }
      }
    }

    // Sobel gradient & Structure Tensor for artistic flow-field contour tangents
    const gxArr = new Float32Array(n);
    const gyArr = new Float32Array(n);
    const gradMag = new Float32Array(n);
    const jxx = new Float32Array(n);
    const jxy = new Float32Array(n);
    const jyy = new Float32Array(n);

    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const i = y * gw + x;
        const tl = lum[i + gw - 1], tc = lum[i + gw], tr = lum[i + gw + 1];
        const ml = lum[i - 1], mr = lum[i + 1];
        const bl = lum[i - gw - 1], bc = lum[i - gw], br = lum[i - gw + 1];
        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = bl + 2 * bc + br - tl - 2 * tc - tr;
        gxArr[i] = gx;
        gyArr[i] = gy;
        const mag = Math.hypot(gx, gy);
        gradMag[i] = clamp(mag * 0.55, 0, 1);
        jxx[i] = gx * gx;
        jxy[i] = gx * gy;
        jyy[i] = gy * gy;
      }
    }

    // Smooth structure tensor (2 separable box passes) so tangent field flows cleanly
    smoothField(jxx, gw, gh, 3);
    smoothField(jxy, gw, gh, 3);
    smoothField(jyy, gw, gh, 3);

    const tx = new Float32Array(n);
    const ty = new Float32Array(n);
    const coh = new Float32Array(n);
    const weight = new Float32Array(n);
    const edgeBoost = clamp(Number(cfg.edgeBoost) || 0, 0, 3);

    for (let i = 0; i < n; i++) {
      const a = jxx[i], b = jxy[i], c = jyy[i];
      const trace = a + c;
      const diff = a - c;
      const disc = Math.sqrt(diff * diff + 4 * b * b);
      const l1 = 0.5 * (trace + disc);
      const l2 = 0.5 * (trace - disc);
      // Tangent vector is eigenvector of smaller eigenvalue l2 (perpendicular to gradient)
      let vx = -b;
      let vy = a - l2;
      const len = Math.hypot(vx, vy);
      if (len > 1e-6) {
        tx[i] = vx / len;
        ty[i] = vy / len;
      } else {
        tx[i] = 1;
        ty[i] = 0;
      }
      coh[i] = trace > 1e-6 ? clamp((l1 - l2) / (l1 + l2 + 1e-6), 0, 1) : 0;

      const dVal = dark[i];
      weight[i] = dVal > 0 ? clamp(dVal * (1 + edgeBoost * gradMag[i]), 0, 2.5) : 0;
    }

    // Precompute placement mask & CDF strictly inside frame + clamp safety box
    const safeX0 = frame;
    const safeX1 = dx - frame;
    const safeY0 = Math.max(frame, clampY);
    const safeY1 = dy - frame;
    const cdf = new Float64Array(n);
    let totalWeight = 0;

    for (let y = 0; y < gh; y++) {
      const ym = ((y + 0.5) / gh) * dy;
      const yOk = ym >= safeY0 && ym <= safeY1;
      for (let x = 0; x < gw; x++) {
        const xm = ((x + 0.5) / gw) * dx;
        const i = y * gw + x;
        const wv = yOk && xm >= safeX0 && xm <= safeX1 ? weight[i] : 0;
        totalWeight += wv;
        cdf[i] = totalWeight;
      }
    }

    // Also store a fast blurred preview canvas for photo overlay mode
    const overlayCanvas = document.createElement("canvas");
    overlayCanvas.width = gw;
    overlayCanvas.height = gh;
    const octx = overlayCanvas.getContext("2d");
    octx.drawImage(off, 0, 0);

    return {
      dx,
      dy,
      gw,
      gh,
      cellW: dx / gw,
      cellH: dy / gh,
      lum,
      dark,
      gradMag,
      weight,
      tx,
      ty,
      coh,
      cdf,
      totalWeight,
      safeX0,
      safeX1,
      safeY0,
      safeY1,
      overlayCanvas,
    };
  }

  function smoothField(arr, w, h, radius) {
    const tmp = new Float32Array(arr.length);
    const win = radius * 2 + 1;
    // Horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += arr[row + clamp(k, 0, w - 1)];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / win;
        const xAdd = clamp(x + radius + 1, 0, w - 1);
        const xSub = clamp(x - radius, 0, w - 1);
        sum += arr[row + xAdd] - arr[row + xSub];
      }
    }
    // Vertical
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += tmp[clamp(k, 0, h - 1) * w + x];
      }
      for (let y = 0; y < h; y++) {
        arr[y * w + x] = sum / win;
        const yAdd = clamp(y + radius + 1, 0, h - 1);
        const ySub = clamp(y - radius, 0, h - 1);
        sum += tmp[yAdd * w + x] - tmp[ySub * w + x];
      }
    }
  }

  function sampleField(field, xMm, yMm, arr) {
    const fx = clamp((xMm / field.dx) * field.gw - 0.5, 0, field.gw - 1.001);
    const fy = clamp((yMm / field.dy) * field.gh - 0.5, 0, field.gh - 1.001);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const i00 = y0 * field.gw + x0;
    const a = arr[i00] + (arr[i00 + 1] - arr[i00]) * tx;
    const b = arr[i00 + field.gw] + (arr[i00 + field.gw + 1] - arr[i00 + field.gw]) * tx;
    return a + (b - a) * ty;
  }

  function sampleTangent(field, xMm, yMm) {
    const ix = clamp(Math.floor((xMm / field.dx) * field.gw), 0, field.gw - 1);
    const iy = clamp(Math.floor((yMm / field.dy) * field.gh), 0, field.gh - 1);
    const idx = iy * field.gw + ix;
    return { tx: field.tx[idx], ty: field.ty[idx], coh: field.coh[idx] };
  }

  function sampleCdfPoint(field, rand) {
    if (field.totalWeight <= 1e-6) return null;
    const target = rand() * field.totalWeight;
    const cdf = field.cdf;
    let lo = 0, hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const gy = Math.floor(lo / field.gw);
    const gx = lo - gy * field.gw;
    return {
      x: (gx + rand()) * field.cellW,
      y: (gy + rand()) * field.cellH,
    };
  }

  /**
   * Calcola la distanza minima centro-centro tra due fori rispettando il ponte
   * di legno richiesto (con protezione anisotropa opzionale lungo la vena).
   */
  function requiredBridge(ax, ay, bx, by, minBridge, grainDir, grainFactor) {
    if (grainDir === "none" || grainFactor <= 1.001) return minBridge;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return minBridge * grainFactor;
    const alignSq = grainDir === "x" ? (dx * dx) / lenSq : (dy * dy) / lenSq;
    return minBridge * (1 + (grainFactor - 1) * alignSq);
  }

  function computeHoleDepth(tool, darkVal, cfg) {
    const dz = Number(cfg.dz) || 18;
    const minBack = Math.max(2.0, Number(cfg.minBackWallMm) || 4.0);
    const maxSafeBlind = Math.max(2.0, Math.min(tool.usefulLen, dz - minBack));
    if (cfg.holeDepthMode === "through") {
      const rawExtra = Number(cfg.throughExtraZMm);
      const extra = Number.isFinite(rawExtra) ? clamp(rawExtra, 0, 20.0) : 10.0;
      return Math.min(tool.usefulLen, Number((dz + extra).toFixed(2)));
    }
    const baseDepth = clamp(Number(cfg.blindDepthMm) || 10, 2.0, maxSafeBlind);
    const modPct = clamp((Number(cfg.depthModPct) || 0) / 100, 0, 1);
    const minDepth = clamp(Math.min(baseDepth, Number(cfg.blindMinDepthMm) || 3.5), 1.5, baseDepth);
    const z = baseDepth * (1 - modPct) + (minDepth + (baseDepth - minDepth) * clamp(darkVal, 0, 1)) * modPct;
    return Number(clamp(z, 1.5, maxSafeBlind).toFixed(2));
  }

  function pickTool(darkVal, enabledTools, cfg, randVal) {
    if (!enabledTools.length) return null;
    if (cfg.toolMapping === "single" || enabledTools.length === 1) {
      const wanted = Number(cfg.singleDia) || enabledTools[0].d;
      return enabledTools.find((t) => Math.abs(t.d - wanted) < 0.05) || enabledTools[0];
    }
    // Soft dither avoids harsh concentric "bands" / "stacco netto" between bit diameters
    const dither = clamp((Number(cfg.diaDitherPct) || 30) / 100, 0, 0.8);
    const n = enabledTools.length;
    const bias = clamp(Number(cfg.diaBias) || 0, -0.45, 0.45);
    const t = clamp(darkVal + bias + (randVal - 0.5) * dither * (1.2 / n), 0, 0.9999);
    const idx = Math.floor(t * n);
    return enabledTools[clamp(idx, 0, n - 1)];
  }

  // Spatial Hash helper for ultra-fast O(1) collision / bridge queries
  function createSpatialHash(cellSize) {
    const map = new Map();
    const inv = 1 / Math.max(4, cellSize);
    function key(ix, iy) {
      return (ix + 50000) * 100000 + (iy + 50000);
    }
    return {
      add(idx, x, y) {
        const k = key(Math.floor(x * inv), Math.floor(y * inv));
        let arr = map.get(k);
        if (!arr) {
          arr = [];
          map.set(k, arr);
        }
        arr.push(idx);
      },
      query(x, y, radius, cb) {
        const cx0 = Math.floor((x - radius) * inv);
        const cx1 = Math.floor((x + radius) * inv);
        const cy0 = Math.floor((y - radius) * inv);
        const cy1 = Math.floor((y + radius) * inv);
        for (let cy = cy0; cy <= cy1; cy++) {
          for (let cx = cx0; cx <= cx1; cx++) {
            const arr = map.get(key(cx, cy));
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              if (cb(arr[i]) === false) return false;
            }
          }
        }
        return true;
      },
      clear() {
        map.clear();
      },
    };
  }

  /**
   * Tenta di inserire un foro rispettando i bordi, la pinza e il ponte minimo rigido.
   * Se il diametro scelto collide, scala automaticamente a punte piu' piccole reali di def.tlg!
   */
  function tryInsertHole(holes, hash, x, y, darkVal, preferredTool, enabledTools, cfg, rand, queryRad, extraSpacing) {
    const maxR = enabledTools[enabledTools.length - 1].d * 0.5;
    const minBridge = Number(cfg.minBridgeMm) || 3.5;
    const grainDir = cfg.grainDir || "none";
    const grainFactor = Math.max(1.0, Number(cfg.grainFactor) || 1.0);
    const frame = Math.max(0, Number(cfg.frameMarginMm) || 0);
    const clampY = Math.max(0, Number(cfg.clampKeepoutY) || 0);
    const dx = fieldSafe(cfg.dx), dy = fieldSafe(cfg.dy);

    const startIdx = Math.max(0, enabledTools.findIndex((t) => t.d === preferredTool.d && t.tip === preferredTool.tip));
    const downsize = cfg.autoDownsize !== false;
    const lastIdx = downsize ? 0 : startIdx;

    for (let ti = startIdx; ti >= lastIdx; ti--) {
      const tool = enabledTools[ti];
      const r = tool.d * 0.5;
      // Frame & clamp boundaries
      if (x - r < frame || x + r > dx - frame) continue;
      if (y - r < Math.max(frame, clampY) || y + r > dy - frame) continue;

      let ok = true;
      hash.query(x, y, r + maxR + Math.max(minBridge * grainFactor, extraSpacing) + 1.0, (j) => {
        const b = holes[j];
        const reqBr = Math.max(
          requiredBridge(x, y, b.x, b.y, minBridge, grainDir, grainFactor),
          extraSpacing
        );
        const minDist = r + b.d * 0.5 + reqBr;
        const ddx = x - b.x;
        const ddy = y - b.y;
        if (ddx * ddx + ddy * ddy < minDist * minDist) {
          ok = false;
          return false;
        }
        return true;
      });
      if (ok) {
        const hole = {
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          d: tool.d,
          tip: tool.tip,
          z: computeHoleDepth(tool, darkVal, cfg),
          tone: darkVal,
          rJitter: rand(),
        };
        const idx = holes.length;
        holes.push(hole);
        hash.add(idx, hole.x, hole.y);
        return true;
      }
    }
    return false;
  }

  function fieldSafe(v) {
    return Number(v) || 0;
  }

  /**
   * Calcola spaziatura artistica locale desiderata in base all'oscurita' dell'immagine:
   * ombre profonde -> vicini fino al ponte minimo sicuro; mezzi toni -> respiro ampio.
   */
  function desiredGapForTone(darkVal, cfg) {
    const minBr = Number(cfg.minBridgeMm) || 3.5;
    const maxBr = Math.max(minBr + 4, (Number(cfg.spacingScale) || 1.0) * 32.0);
    const densExp = clamp(Number(cfg.densityCurve) || 1.35, 0.5, 3.0);
    const t = Math.pow(clamp(darkVal, 0, 1), densExp);
    return minBr + (maxBr - minBr) * (1 - t);
  }

  /**
   * Seeding artistico iniziale (comune a Poisson, Voronoi e Flow).
   * In modalita' "flow" prima traccia catene lungo le curve isofote (contorni/ombre).
   */
  function seedArtisticHoles(field, enabledTools, cfg) {
    const rand = mulberry32(Number(cfg.seed) || 12345);
    const holes = [];
    if (!enabledTools.length || field.totalWeight <= 1e-6) return holes;

    const maxD = enabledTools[enabledTools.length - 1].d;
    const minBridge = Number(cfg.minBridgeMm) || 3.5;
    const grainFactor = Math.max(1.0, Number(cfg.grainFactor) || 1.0);
    const hashCell = maxD + Math.max(minBridge * grainFactor, 18.0) + 4.0;
    const hash = createSpatialHash(hashCell);
    const targetCount = clamp(Math.round(Number(cfg.targetHoles) || 650), 10, 6000);
    const mode = cfg.artMode || "flow";

    // Fase 1 (solo Flow-Field): catene organiche lungo le linee d'ombra ad alta coerenza!
    if (mode === "flow") {
      const flowFollow = clamp((Number(cfg.flowStrength) || 75) / 100, 0, 1);
      const streamlineBudget = Math.floor(targetCount * (0.28 + 0.42 * flowFollow));
      const seedsMax = Math.max(80, streamlineBudget * 5);

      for (let s = 0; s < seedsMax && holes.length < streamlineBudget; s++) {
        const p0 = sampleCdfPoint(field, rand);
        if (!p0) break;
        const d0 = sampleField(field, p0.x, p0.y, field.dark);
        if (d0 < 0.18) continue;
        const tan0 = sampleTangent(field, p0.x, p0.y);
        if (tan0.coh < 0.22) continue;

        // Walk forward and backward along isophote contour (RK2 midpoint integration)
        for (const dir of [1, -1]) {
          let x = p0.x;
          let y = p0.y;
          let prevTx = tan0.tx * dir;
          let prevTy = tan0.ty * dir;
          const maxSteps = 18;

          for (let step = 0; step < maxSteps && holes.length < streamlineBudget; step++) {
            const darkV = sampleField(field, x, y, field.dark);
            if (darkV < 0.14) break;
            const edgeV = sampleField(field, x, y, field.gradMag);
            const tool = pickTool(clamp(darkV + edgeV * 0.12, 0, 1), enabledTools, cfg, rand());
            const gap = desiredGapForTone(darkV, cfg) * (0.78 + 0.35 * (1 - flowFollow));

            // Insert if valid; allow slight jitter perpendicular only when flowStrength < 1
            const jAmp = (1 - flowFollow) * 2.5;
            const jx = x + (rand() - 0.5) * jAmp;
            const jy = y + (rand() - 0.5) * jAmp;
            tryInsertHole(holes, hash, jx, jy, darkV, tool, enabledTools, cfg, rand, hashCell, gap * 0.65);

            // Step along local contour tangent using RK2
            const t1 = sampleTangent(field, x, y);
            let vx = t1.tx, vy = t1.ty;
            if (vx * prevTx + vy * prevTy < 0) {
              vx = -vx;
              vy = -vy;
            }
            if (t1.coh < 0.15) break;
            const stepLen = Math.max(tool.d + minBridge + 0.8, tool.d + gap * 0.85);
            const mx = x + vx * stepLen * 0.5;
            const my = y + vy * stepLen * 0.5;
            if (mx < field.safeX0 || mx > field.safeX1 || my < field.safeY0 || my > field.safeY1) break;

            const t2 = sampleTangent(field, mx, my);
            let ux = t2.tx, uy = t2.ty;
            if (ux * vx + uy * vy < 0) {
              ux = -ux;
              uy = -uy;
            }
            x += ux * stepLen;
            y += uy * stepLen;
            prevTx = ux;
            prevTy = uy;
            if (x < field.safeX0 || x > field.safeX1 || y < field.safeY0 || y > field.safeY1) break;
          }
        }
      }
    }

    // Fase 2: Riempimento Blue-Noise / Weighted Importance su ombre e mezzitoni rimanenti
    const maxAttempts = Math.min(95000, Math.max(6000, targetCount * 32));
    for (let attempt = 0; attempt < maxAttempts && holes.length < targetCount; attempt++) {
      const p = sampleCdfPoint(field, rand);
      if (!p) break;
      const darkV = sampleField(field, p.x, p.y, field.dark);
      if (darkV <= 0.02) continue;

      const edgeV = sampleField(field, p.x, p.y, field.gradMag);
      const toneForSize = clamp(darkV + edgeV * 0.08 * (Number(cfg.edgeBoost) || 0), 0, 1);
      const tool = pickTool(toneForSize, enabledTools, cfg, rand());

      // Adaptive spacing: tighter on deep shadows, looser on light midtones
      const gapBase = desiredGapForTone(darkV, cfg);
      const relaxFactor = attempt > maxAttempts * 0.55 ? 0.58 : 0.82;
      const extraGap = Math.max(minBridge, gapBase * relaxFactor);
      tryInsertHole(holes, hash, p.x, p.y, darkV, tool, enabledTools, cfg, rand, hashCell, extraGap);
    }

    return holes;
  }

  /**
   * Un singolo passo di rilassamento organico Weighted Voronoi (Lloyd pesato sul tono)
   * + bias lungo il flow-field (in modalita' "flow") + risoluzione rigida ponti!
   */
  function relaxIteration(holes, field, enabledTools, cfg) {
    if (holes.length === 0) return;
    const n = holes.length;
    const mode = cfg.artMode || "flow";
    const flowBias = mode === "flow" ? clamp((Number(cfg.flowStrength) || 75) / 100, 0, 1) : 0;
    const minBridge = Number(cfg.minBridgeMm) || 3.5;
    const grainDir = cfg.grainDir || "none";
    const grainFactor = Math.max(1.0, Number(cfg.grainFactor) || 1.0);
    const frame = Math.max(0, Number(cfg.frameMarginMm) || 0);
    const clampY = Math.max(0, Number(cfg.clampKeepoutY) || 0);

    // 1. Discrete Weighted Voronoi accumulation on tone field (downsampled to keep each tick ~12-30ms)
    const stride = field.gw * field.gh > 48000 ? 2 : 1;
    const maxD = enabledTools[enabledTools.length - 1].d;
    const avgArea = (field.safeX1 - field.safeX0) * (field.safeY1 - field.safeY0) / Math.max(1, n);
    const searchRad = clamp(Math.sqrt(avgArea) * 2.1, maxD + 16, 130);
    const hash = createSpatialHash(searchRad * 0.75);
    for (let i = 0; i < n; i++) hash.add(i, holes[i].x, holes[i].y);

    const sumX = new Float64Array(n);
    const sumY = new Float64Array(n);
    const sumW = new Float64Array(n);

    for (let gy = 0; gy < field.gh; gy += stride) {
      const ym = (gy + 0.5) * field.cellH;
      if (ym < field.safeY0 || ym > field.safeY1) continue;
      for (let gx = 0; gx < field.gw; gx += stride) {
        const idx = gy * field.gw + gx;
        const w = field.weight[idx];
        if (w <= 0.01) continue;
        const xm = (gx + 0.5) * field.cellW;
        if (xm < field.safeX0 || xm > field.safeX1) continue;

        let best = -1;
        let bestD2 = Infinity;
        // Anisotropic Voronoi distance along contours in flow mode so points drape neatly along curves!
        const tan = flowBias > 0.05 ? field.tx[idx] : 1;
        const tay = flowBias > 0.05 ? field.ty[idx] : 0;
        const coh = flowBias > 0.05 ? field.coh[idx] * flowBias : 0;
        const perpScale = 1 + coh * 0.95;

        hash.query(xm, ym, searchRad, (hi) => {
          const h = holes[hi];
          const ddx = xm - h.x;
          const ddy = ym - h.y;
          let d2;
          if (coh > 0.12) {
            const along = ddx * tan + ddy * tay;
            const perp = -ddx * tay + ddy * tan;
            d2 = along * along + perp * perp * perpScale * perpScale;
          } else {
            d2 = ddx * ddx + ddy * ddy;
          }
          if (d2 < bestD2) {
            bestD2 = d2;
            best = hi;
          }
        });
        if (best >= 0) {
          sumX[best] += xm * w;
          sumY[best] += ym * w;
          sumW[best] += w;
        }
      }
    }

    // 2. Move each hole smoothly toward its tone-weighted Voronoi centroid
    const stepAlpha = mode === "flow" ? 0.58 : 0.68;
    for (let i = 0; i < n; i++) {
      const h = holes[i];
      if (sumW[i] > 1e-4) {
        const cx = sumX[i] / sumW[i];
        const cy = sumY[i] / sumW[i];
        h.x += (cx - h.x) * stepAlpha;
        h.y += (cy - h.y) * stepAlpha;
      }
      // Update local tone and tool size smoothly with preserved per-hole jitter (prevents flicker!)
      const darkV = sampleField(field, h.x, h.y, field.dark);
      const edgeV = sampleField(field, h.x, h.y, field.gradMag);
      h.tone = darkV;
      const tool = pickTool(clamp(darkV + edgeV * 0.08 * (Number(cfg.edgeBoost) || 0), 0, 1), enabledTools, cfg, h.rJitter);
      h.d = tool.d;
      h.tip = tool.tip;
      h.z = computeHoleDepth(tool, darkV, cfg);
    }

    // 3. Multi-pass rigid bridge projection (guarantees zero crushed wood bridges!)
    resolveBridgeCollisions(holes, enabledTools, cfg, frame, clampY, minBridge, grainDir, grainFactor, 4);
  }

  function resolveBridgeCollisions(holes, enabledTools, cfg, frame, clampY, minBridge, grainDir, grainFactor, sweeps) {
    const n = holes.length;
    const dx = Number(cfg.dx) || 800;
    const dy = Number(cfg.dy) || 600;
    const maxD = enabledTools[enabledTools.length - 1].d;
    const cell = maxD + minBridge * grainFactor + 2.0;

    for (let sw = 0; sw < sweeps; sw++) {
      const hash = createSpatialHash(cell);
      for (let i = 0; i < n; i++) hash.add(i, holes[i].x, holes[i].y);

      for (let i = 0; i < n; i++) {
        const a = holes[i];
        hash.query(a.x, a.y, a.d * 0.5 + maxD * 0.5 + minBridge * grainFactor + 0.5, (j) => {
          if (j <= i) return true;
          const b = holes[j];
          const vx = b.x - a.x;
          const vy = b.y - a.y;
          let dist = Math.hypot(vx, vy);
          const reqBr = requiredBridge(a.x, a.y, b.x, b.y, minBridge, grainDir, grainFactor);
          const minDist = a.d * 0.5 + b.d * 0.5 + reqBr;
          if (dist < minDist) {
            const push = (minDist - dist) * 0.52;
            const nx = dist > 1e-4 ? vx / dist : 1;
            const ny = dist > 1e-4 ? vy / dist : 0;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
          return true;
        });
      }

      // Clamp back inside safe machining envelope (frame + clamp)
      const xMin = frame;
      const xMax = dx - frame;
      const yMin = Math.max(frame, clampY);
      const yMax = dy - frame;
      for (let i = 0; i < n; i++) {
        const h = holes[i];
        const r = h.d * 0.5;
        h.x = clamp(h.x, xMin + r, xMax - r);
        h.y = clamp(h.y, yMin + r, yMax - r);
      }
    }
  }

  /**
   * Guardia finale rigida anti-rottura: garantisce ZERO coppie con ponte < minBridge.
   * Strategia: 1) riduce il diametro del foro piu' grande (14->10->8->6->4.5);
   *            2) solo se ancora impossibile, rimuove il foro meno rilevante tonalmente.
   */
  function enforceHardBridgeGuard(holes, enabledTools, cfg) {
    if (!holes.length || !enabledTools.length) return { holes, downsized: 0, removed: 0 };
    const minBridge = Number(cfg.minBridgeMm) || 3.5;
    const grainDir = cfg.grainDir || "none";
    const grainFactor = Math.max(1.0, Number(cfg.grainFactor) || 1.0);
    const maxD = enabledTools[enabledTools.length - 1].d;
    const downsizeAllowed = cfg.autoDownsize !== false;

    const list = holes.map((h) => ({ ...h }));
    let downsized = 0;
    let removed = 0;

    // Step 1: downsize violating larger holes
    if (downsizeAllowed) {
      for (let pass = 0; pass < 3; pass++) {
        const hash = createSpatialHash(maxD + minBridge * grainFactor + 2);
        for (let i = 0; i < list.length; i++) hash.add(i, list[i].x, list[i].y);
        let changed = false;
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          hash.query(a.x, a.y, a.d * 0.5 + maxD * 0.5 + minBridge * grainFactor + 0.3, (j) => {
            if (j <= i) return true;
            const b = list[j];
            const dist = Math.hypot(b.x - a.x, b.y - a.y);
            const req = a.d * 0.5 + b.d * 0.5 + requiredBridge(a.x, a.y, b.x, b.y, minBridge, grainDir, grainFactor);
            if (dist < req + 0.03) {
              const victim = a.d >= b.d ? a : b;
              const ti = enabledTools.findIndex((t) => Math.abs(t.d - victim.d) < 0.05);
              if (ti > 0) {
                const nt = enabledTools[ti - 1];
                victim.d = nt.d;
                victim.tip = nt.tip;
                victim.z = computeHoleDepth(nt, victim.tone ?? 0.5, cfg);
                downsized++;
                changed = true;
              }
            }
            return true;
          });
        }
        if (!changed) break;
      }
    }

    // Step 2: remove strictly colliding holes (keeping highest darkness / structural priority)
    const order = list.map((_, i) => i).sort((a, b) => (list[b].tone ?? 0.5) - (list[a].tone ?? 0.5));
    const kept = [];
    const kHash = createSpatialHash(maxD + minBridge * grainFactor + 2);
    for (const idx of order) {
      const a = list[idx];
      let ok = true;
      kHash.query(a.x, a.y, a.d * 0.5 + maxD * 0.5 + minBridge * grainFactor + 0.3, (ki) => {
        const b = kept[ki];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const req = a.d * 0.5 + b.d * 0.5 + requiredBridge(a.x, a.y, b.x, b.y, minBridge, grainDir, grainFactor);
        if (dist < req + 0.03) {
          ok = false;
          return false;
        }
        return true;
      });
      if (ok) {
        a.x = Number(a.x.toFixed(2));
        a.y = Number(a.y.toFixed(2));
        kHash.add(kept.length, a.x, a.y);
        kept.push(a);
      } else {
        removed++;
      }
    }

    return { holes: kept, downsized, removed };
  }

  /**
   * Ottimizza l'ordine di foratura per la Cyflex F900:
   * - "small_to_large": Ø4.5 -> Ø6 -> Ø8 -> Ø10 -> Ø14 con TSP Nearest-Neighbor per gruppo
   * - "checkerboard"  : 2 passate a scacchiera per diametro (riduce vibrazioni/stress su zone dense)
   * - "sweep"         : scansione spaziale continua sinistra->destra
   */
  function optimizeDrillOrder(holes, mode = "small_to_large") {
    if (holes.length <= 1) return holes.slice();
    if (mode === "sweep") {
      return holes.slice().sort((a, b) => Math.floor(a.x / 60) - Math.floor(b.x / 60) || a.y - b.y);
    }

    const byDia = new Map();
    for (const h of holes) {
      const k = Math.round(h.d * 10);
      if (!byDia.has(k)) byDia.set(k, []);
      byDia.get(k).push(h);
    }
    const keys = Array.from(byDia.keys()).sort((a, b) => a - b);

    function nnSort(arr, startX, startY) {
      const n = arr.length;
      if (n <= 2) return arr.slice();
      const used = new Uint8Array(n);
      const out = [];
      let cx = startX, cy = startY;
      for (let step = 0; step < n; step++) {
        let best = -1, bestD2 = Infinity;
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          const dx = arr[i].x - cx;
          const dy = arr[i].y - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = i;
          }
        }
        used[best] = 1;
        out.push(arr[best]);
        cx = arr[best].x;
        cy = arr[best].y;
      }
      return out;
    }

    const result = [];
    let lx = 0, ly = 0;

    if (mode === "thermal_interleaved") {
      // Alterna i diametri in onde da ~36 fori per raffreddare i mandrini singoli (T=1, T=5, T=8)
      // e distribuisce i fori su zone diverse del pannello (solo ~0.5 s extra per cambio mandrino).
      const WAVE_SIZE = 36;
      const queues = keys.map((k) => nnSort(byDia.get(k), 0, 0));
      let waveIdx = 0;
      while (queues.some((q) => q.length > 0)) {
        for (let qi = 0; qi < queues.length; qi++) {
          const q = queues[qi];
          if (!q.length) continue;
          const take = Math.min(WAVE_SIZE, q.length);
          // Alterna inizio/fine coda cosi' ogni onda raffredda anche la zona legno precedente
          if (waveIdx % 2 === 0) result.push(...q.splice(0, take));
          else result.push(...q.splice(q.length - take, take).reverse());
        }
        waveIdx++;
      }
      return result;
    }

    for (const k of keys) {
      const grp = byDia.get(k);
      if (mode === "checkerboard") {
        const p1 = [], p2 = [];
        for (const h of grp) {
          const par = (Math.floor(h.x / 28) + Math.floor(h.y / 28)) & 1;
          (par === 0 ? p1 : p2).push(h);
        }
        const s1 = nnSort(p1, lx, ly);
        result.push(...s1);
        if (s1.length) {
          lx = s1[s1.length - 1].x;
          ly = s1[s1.length - 1].y;
        }
        const s2 = nnSort(p2, lx, ly);
        result.push(...s2);
        if (s2.length) {
          lx = s2[s2.length - 1].x;
          ly = s2[s2.length - 1].y;
        }
      } else {
        const sorted = nnSort(grp, lx, ly);
        result.push(...sorted);
        if (sorted.length) {
          lx = sorted[sorted.length - 1].x;
          ly = sorted[sorted.length - 1].y;
        }
      }
    }
    return result;
  }

  /**
   * Analisi strutturale completa anti-rottura:
   * - ponte minimo reale (e coppia piu' critica per disegnare il calibro!)
   * - coppie sotto soglia / sovrapposte
   * - mappa di calore porosita' locale (% area asportata e % volume rimasto per cella 80x80 mm)
   * - rilevatore linee di perforazione ("effetto francobollo")
   * - conteggio per diametro + stima tempo ciclo Cyflex F900
   */
  function analyzeStructure(holes, cfg) {
    const dx = Number(cfg.dx) || 800;
    const dy = Number(cfg.dy) || 600;
    const dz = Number(cfg.dz) || 18;
    const minBridge = Number(cfg.minBridgeMm) || 3.5;
    const grainDir = cfg.grainDir || "none";
    const grainFactor = Math.max(1.0, Number(cfg.grainFactor) || 1.0);
    const frame = Math.max(0, Number(cfg.frameMarginMm) || 0);
    const clampY = Math.max(0, Number(cfg.clampKeepoutY) || 0);

    const n = holes.length;
    let minRealBridge = Infinity;
    let minPair = null;
    let overlapCount = 0;
    let violatingCount = 0;
    let clampViolations = 0;
    let frameViolations = 0;
    let throughFlatCount = 0;
    const badPairs = [];
    const byTool = {};

    let totalAreaRemoved = 0;
    let totalVolRemoved = 0;
    let rapidDist = 0;
    let toolChanges = 0;
    let prevD = null;
    let prevX = 0, prevY = 0;
    let totalPlungeMm = 0;

    const maxD = holes.reduce((m, h) => Math.max(m, h.d), 14);
    const cellSz = Math.max(14, maxD + minBridge * grainFactor + 6);
    const hash = createSpatialHash(cellSz);
    const adj = new Array(n);
    for (let i = 0; i < n; i++) adj[i] = [];

    for (let i = 0; i < n; i++) {
      const a = holes[i];
      const r = a.d * 0.5;
      const area = Math.PI * r * r;
      const effZ = Math.min(dz, a.z);
      totalAreaRemoved += area;
      totalVolRemoved += area * effZ;

      const tk = `D${a.d}_${a.tip}`;
      byTool[tk] = (byTool[tk] || 0) + 1;

      if (clampY > 0 && a.y - r < clampY - 0.05) clampViolations++;
      if (a.x - r < frame - 0.1 || a.x + r > dx - frame + 0.1 || a.y - r < frame - 0.1 || a.y + r > dy - frame + 0.1) {
        frameViolations++;
      }
      if (a.z > dz && a.tip === "P") throughFlatCount++;

      if (prevD !== null && Math.abs(prevD - a.d) > 0.05) toolChanges++;
      rapidDist += Math.hypot(a.x - prevX, a.y - prevY);
      totalPlungeMm += Math.min(dz + 2, a.z) + 14;
      prevD = a.d;
      prevX = a.x;
      prevY = a.y;

      hash.query(a.x, a.y, r + maxD * 0.5 + minBridge * grainFactor + 5.0, (j) => {
        const b = holes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const bridge = dist - (r + b.d * 0.5);
        const reqBr = requiredBridge(a.x, a.y, b.x, b.y, minBridge, grainDir, grainFactor);
        if (bridge < minRealBridge) {
          minRealBridge = bridge;
          minPair = [i, j, bridge, reqBr];
        }
        if (bridge <= 0) {
          overlapCount++;
          badPairs.push([i, j, bridge, "overlap"]);
        } else if (bridge < reqBr - 0.05) {
          violatingCount++;
          badPairs.push([i, j, bridge, "thin"]);
        }
        if (bridge < minBridge * 1.65) {
          adj[i].push({ j, ux: (b.x - a.x) / Math.max(1e-4, dist), uy: (b.y - a.y) / Math.max(1e-4, dist) });
          adj[j].push({ j: i, ux: (a.x - b.x) / Math.max(1e-4, dist), uy: (a.y - b.y) / Math.max(1e-4, dist) });
        }
        return true;
      });
      hash.add(i, a.x, a.y);
    }

    // Local porosity heatmap (80x80 mm cells)
    const heatStep = 80;
    const cols = Math.max(1, Math.ceil(dx / heatStep));
    const rows = Math.max(1, Math.ceil(dy / heatStep));
    const areaGrid = new Float32Array(cols * rows);
    const volGrid = new Float32Array(cols * rows);
    for (const h of holes) {
      const c = clamp(Math.floor(h.x / heatStep), 0, cols - 1);
      const r = clamp(Math.floor(h.y / heatStep), 0, rows - 1);
      const a = Math.PI * h.d * h.d * 0.25;
      areaGrid[r * cols + c] += a;
      volGrid[r * cols + c] += a * Math.min(dz, h.z);
    }

    let maxPorosityPct = 0;
    let maxVolRemovedPct = 0;
    const heatCells = [];
    for (let r = 0; r < rows; r++) {
      const cw = Math.min(heatStep, dx);
      for (let c = 0; c < cols; c++) {
        const wMm = Math.min(heatStep, dx - c * heatStep);
        const hMm = Math.min(heatStep, dy - r * heatStep);
        const cellArea = Math.max(1, wMm * hMm);
        const pArea = (areaGrid[r * cols + c] / cellArea) * 100;
        const pVol = (volGrid[r * cols + c] / (cellArea * dz)) * 100;
        if (pArea > maxPorosityPct) maxPorosityPct = pArea;
        if (pVol > maxVolRemovedPct) maxVolRemovedPct = pVol;
        heatCells.push({
          x: c * heatStep,
          y: r * heatStep,
          w: wMm,
          h: hMm,
          areaPct: pArea,
          volPct: pVol,
        });
      }
    }

    // Perforation-line ("effetto francobollo") detector: >= 5 tightly spaced collinear holes
    const perfLines = [];
    const seenEdge = new Set();
    for (let i = 0; i < n && perfLines.length < 18; i++) {
      for (const e of adj[i]) {
        const key = i < e.j ? `${i}_${e.j}` : `${e.j}_${i}`;
        if (seenEdge.has(key)) continue;
        const chain = [i, e.j];
        let ux = e.ux, uy = e.uy;
        let cur = e.j;
        let prev = i;
        while (chain.length < 14) {
          let bestNext = -1, bestDot = 0.965; // ~15 deg
          for (const ne of adj[cur]) {
            if (ne.j === prev) continue;
            const dot = ne.ux * ux + ne.uy * uy;
            if (dot > bestDot) {
              bestDot = dot;
              bestNext = ne.j;
              ux = ux * 0.6 + ne.ux * 0.4;
              uy = uy * 0.6 + ne.uy * 0.4;
              const l = Math.hypot(ux, uy);
              ux /= l;
              uy /= l;
            }
          }
          if (bestNext < 0) break;
          seenEdge.add(cur < bestNext ? `${cur}_${bestNext}` : `${bestNext}_${cur}`);
          chain.push(bestNext);
          prev = cur;
          cur = bestNext;
        }
        if (chain.length >= 5) {
          perfLines.push(chain);
        }
      }
    }

    const panelArea = Math.max(1, dx * dy);
    const panelVol = panelArea * dz;
    const globalAreaPct = (totalAreaRemoved / panelArea) * 100;
    const residualVolPct = clamp(100 - (totalVolRemoved / panelVol) * 100, 0, 100);

    // Stima carico termico punte & motore (euristica basata su Z/D, mandrini reali Cyflex e materiale — NON °C)
    const matInfo = (window.CyflexMachine && window.CyflexMachine.MATERIALS && window.CyflexMachine.MATERIALS[cfg.materialId]) || {
      label: "Betulla",
      heatFactor: 1.0,
      maxConsecSingleBit: 140,
      coolPauseSec: 60,
    };
    const SPINDLE_COUNTS = { 4.5: 1, 6: 4, 8: 5, 10: 1, 14: 1 }; // da SPINDLES.CFG reale
    let maxConsecSameSpindle = 0;
    let curRun = 0;
    let runD = null;
    let worstZD = 0;
    let worstZDBit = null;
    let deepRiskCount = 0;
    for (const h of holes) {
      const spCount = SPINDLE_COUNTS[Number(h.d)] || 1;
      const zd = Math.min(dz + 8, h.z) / Math.max(1, h.d);
      if (zd > worstZD) { worstZD = zd; worstZDBit = h.d; }
      const zdLimit = h.d <= 5 ? 3.2 : 3.5;
      if (zd > zdLimit) deepRiskCount++;
      if (runD !== null && Math.abs(runD - h.d) < 0.05) {
        curRun += 1 / spCount;
      } else {
        runD = h.d;
        curRun = 1 / spCount;
      }
      if (curRun > maxConsecSameSpindle) maxConsecSameSpindle = curRun;
    }
    const dutyRatio = maxConsecSameSpindle / Math.max(1, matInfo.maxConsecSingleBit);
    const coolBreaks = n > matInfo.maxConsecSingleBit * 2.2 ? Math.floor(n / (matInfo.maxConsecSingleBit * 2.2)) : 0;
    const rawHeat = (Math.min(1.6, dutyRatio) * 42 + (worstZD > 3.2 ? 32 : worstZD > 2.5 ? 16 : 6) + Math.min(1.2, n / 1200) * 20) * (matInfo.heatFactor || 1.0);
    const thermalScore = Math.round(clamp(rawHeat, 0, 100));
    const thermalLevel = thermalScore >= 75 ? "hot" : thermalScore >= 52 ? "warm" : thermalScore >= 28 ? "ok" : "low";
    const thermalNotes = [];
    if (deepRiskCount > 0) thermalNotes.push(`${deepRiskCount} fori profondi (Z/D>${worstZDBit <= 5 ? "3.2" : "3.5"}, max Ø${worstZDBit} = ${worstZD.toFixed(1)}xD): rischio surriscaldamento/rottura punta`);
    if (maxConsecSameSpindle > matInfo.maxConsecSingleBit) thermalNotes.push(`~${Math.round(maxConsecSameSpindle)} fori consecutivi su stesso mandrino: usa Ordine "Anti-Calore"`);
    if (coolBreaks > 0) thermalNotes.push(`Consigliate ${coolBreaks} pause aria da ${matInfo.coolPauseSec || 60}s tra i file .PGM`);
    const thermal = {
      score: thermalScore,
      level: thermalLevel,
      worstZD,
      worstZDBit,
      deepRiskCount,
      maxConsecSameSpindle: Math.round(maxConsecSameSpindle),
      coolBreaks,
      coolPauseSec: matInfo.coolPauseSec || 60,
      materialLabel: matInfo.label || cfg.materialId,
      notes: thermalNotes,
    };

    // Tempo ciclo realistico Cyflex F900: rapidi ~650 mm/s, foratura ~45 mm/s media + dwell
    const estSec = Math.round(rapidDist / 520 + (totalPlungeMm * 2) / 55 + n * 0.42 + toolChanges * 0.6);
    const pgmParts = Math.max(1, Math.ceil(n / 380));

    // Valutazione rischio globale
    const maxSafeP = Number(cfg.maxSafePorosityPct) || 32;
    let riskLevel = "safe";
    if (overlapCount > 0 || clampViolations > 0 || dy > 923) {
      riskLevel = "danger";
    } else if (violatingCount > 0 || maxVolRemovedPct > maxSafeP || perfLines.length > 0 || frameViolations > 0 || thermalLevel === "hot") {
      riskLevel = "warn";
    }

    return {
      holeCount: n,
      byTool,
      minBridgeMm: Number.isFinite(minRealBridge) ? minRealBridge : null,
      minPair,
      overlapCount,
      violatingCount,
      badPairs,
      clampViolations,
      frameViolations,
      throughFlatCount,
      maxPorosityPct,
      maxVolRemovedPct,
      globalAreaPct,
      residualVolPct,
      heatCells,
      perfLines,
      estimatedSec: estSec,
      pgmParts,
      riskLevel,
      maxSafePorosityPct: maxSafeP,
      thermal,
    };
  }

  return {
    clamp,
    buildToneField,
    sampleField,
    requiredBridge,
    computeHoleDepth,
    seedArtisticHoles,
    relaxIteration,
    enforceHardBridgeGuard,
    optimizeDrillOrder,
    analyzeStructure,
  };
})();
