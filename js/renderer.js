/**
 * Renderer fisico ad alta risoluzione per CyflexStipple Studio.
 * Disegna:
 *  - Texture legno procedurale (cached) con direzione vena reale
 *  - Fori con ombreggiatura 3D direzionale in base a diametro D e profondita' Z
 *  - Modalita' Legno Reale, Contrasto Puro, Retroilluminazione LED, Mappa Sicurezza, Percorso CNC
 *  - Sovrapposizione foto originale, linee di flusso isofote, righelli in mm/cm
 *  - Overlay pinza reale (153x64 mm), battuta X=0/Y=0, cornice, calibro ponte minimo, linee perforazione
 */
window.StippleRenderer = (function () {
  "use strict";

  const woodCache = new Map();

  function getWoodTexture(mat, grainDir, wPx, hPx) {
    const key = `${mat.id}_${grainDir}_${Math.round(wPx / 2)}_${Math.round(hPx / 2)}`;
    if (woodCache.has(key)) return woodCache.get(key);

    const cw = Math.max(256, Math.min(1400, Math.round(wPx)));
    const ch = Math.max(256, Math.min(1400, Math.round(hPx)));
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext("2d");
    ctx.fillStyle = mat.base;
    ctx.fillRect(0, 0, cw, ch);

    if (grainDir !== "none" || mat.id.startsWith("mdf")) {
      const horiz = grainDir !== "y";
      const count = mat.id.startsWith("mdf") ? 90 : 120;
      let s = 1337;
      const rnd = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };

      ctx.save();
      if (!horiz) {
        ctx.translate(cw, 0);
        ctx.rotate(Math.PI / 2);
      }
      const spanA = horiz ? cw : ch;
      const spanB = horiz ? ch : cw;

      if (mat.id.startsWith("mdf")) {
        // Subtle fiber speckle for MDF
        ctx.fillStyle = mat.grain;
        for (let i = 0; i < 4500; i++) {
          ctx.globalAlpha = 0.04 + rnd() * 0.08;
          ctx.fillRect(rnd() * spanA, rnd() * spanB, 2 + rnd() * 4, 1 + rnd() * 1.5);
        }
      } else {
        // Natural wood grain ribbons
        ctx.strokeStyle = mat.grain;
        for (let i = 0; i < count; i++) {
          const y0 = (i / count) * spanB + (rnd() - 0.5) * 8;
          const amp = 3 + rnd() * 9;
          const freq = 0.004 + rnd() * 0.007;
          const ph = rnd() * Math.PI * 2;
          ctx.globalAlpha = 0.08 + rnd() * 0.16;
          ctx.lineWidth = 0.8 + rnd() * 2.6;
          ctx.beginPath();
          for (let x = 0; x <= spanA; x += 28) {
            const yy = y0 + Math.sin(x * freq + ph) * amp + Math.cos(x * freq * 2.3) * amp * 0.25;
            if (x === 0) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.stroke();
        }
        // Subtle darker annual ring knots
        for (let k = 0; k < 2; k++) {
          const kx = (0.18 + rnd() * 0.64) * spanA;
          const ky = (0.15 + rnd() * 0.7) * spanB;
          const g = ctx.createRadialGradient(kx, ky, 4, kx, ky, 55);
          g.addColorStop(0, mat.grain);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = 0.14;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(kx, ky, 65, 22, 0.08 * (rnd() - 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if (woodCache.size > 10) woodCache.delete(woodCache.keys().next().value);
    woodCache.set(key, c);
    return c;
  }

  function formatUnit(mm, unit) {
    return unit === "cm" ? `${(mm / 10).toFixed(1)}` : `${Math.round(mm)}`;
  }

  function computeCanvasMetrics(canvas, dx, dy) {
    const padL = 56;
    const padR = 26;
    const padT = 28;
    const padB = 50;
    const maxW = 1920;
    const maxH = 1440;
    const availW = maxW - padL - padR;
    const availH = maxH - padT - padB;
    const scale = Math.min(availW / Math.max(1, dx), availH / Math.max(1, dy));
    const bw = Math.round(dx * scale);
    const bh = Math.round(dy * scale);
    const cw = bw + padL + padR;
    const ch = bh + padT + padB;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    return { cw, ch, bw, bh, padL, padT, padR, padB, scale };
  }

  function machineToCanvas(mx, my, dy, m) {
    return {
      x: m.padL + mx * m.scale,
      y: m.padT + (dy - my) * m.scale,
    };
  }

  function canvasToMachine(cx, cy, dy, m) {
    return {
      x: (cx - m.padL) / m.scale,
      y: dy - (cy - m.padT) / m.scale,
    };
  }

  function draw(canvas, state) {
    const ctx = canvas.getContext("2d");
    const cfg = state.cfg;
    const dx = Number(cfg.dx) || 800;
    const dy = Number(cfg.dy) || 600;
    const dz = Number(cfg.dz) || 18;
    const m = computeCanvasMetrics(canvas, dx, dy);
    const mat = window.CyflexMachine.MATERIALS[cfg.materialId] || window.CyflexMachine.MATERIALS.betulla;
    const view = state.viewMode || "wood";
    const holes = state.holes || [];
    const analysis = state.analysis;
    const unit = state.unit || "mm";
    const animLimit = state.animActive ? Math.floor(state.animCount) : holes.length;

    // 1. Studio dark canvas backdrop
    ctx.fillStyle = view === "contrast" ? "#e5e7eb" : "#0e1217";
    ctx.fillRect(0, 0, m.cw, m.ch);

    // Subtle board drop shadow
    ctx.save();
    ctx.shadowColor = view === "contrast" ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#000";
    ctx.fillRect(m.padL, m.padT, m.bw, m.bh);
    ctx.restore();

    // 2. Panel surface
    ctx.save();
    ctx.beginPath();
    ctx.rect(m.padL, m.padT, m.bw, m.bh);
    ctx.clip();

    if (view === "contrast") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(m.padL, m.padT, m.bw, m.bh);
    } else if (view === "led") {
      ctx.fillStyle = "#161413";
      ctx.fillRect(m.padL, m.padT, m.bw, m.bh);
    } else {
      const tex = getWoodTexture(mat, cfg.grainDir, m.bw, m.bh);
      ctx.drawImage(tex, m.padL, m.padT, m.bw, m.bh);
    }

    // Subtle raking studio light gradient across wood surface
    if (view === "wood" || view === "safety" || view === "path") {
      const ang = ((Number(cfg.lightAngleDeg) || 315) * Math.PI) / 180;
      const lx = Math.cos(ang);
      const ly = Math.sin(ang);
      const lg = ctx.createLinearGradient(
        m.padL + m.bw * (0.5 - lx * 0.55),
        m.padT + m.bh * (0.5 - ly * 0.55),
        m.padL + m.bw * (0.5 + lx * 0.55),
        m.padT + m.bh * (0.5 + ly * 0.55)
      );
      lg.addColorStop(0, "rgba(255,248,232,0.14)");
      lg.addColorStop(0.5, "rgba(0,0,0,0)");
      lg.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = lg;
      ctx.fillRect(m.padL, m.padT, m.bw, m.bh);
    }

    // 3. Optional original photo overlay (before holes so you verify alignment)
    if (state.photoOverlayPct > 0 && state.toneField && state.toneField.overlayCanvas) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.photoOverlayPct / 100);
      ctx.drawImage(state.toneField.overlayCanvas, m.padL, m.padT, m.bw, m.bh);
      ctx.restore();
    }

    // 4. Optional flow-field tangent visualization (shows where shadows drape!)
    if (state.showFlow && state.toneField) {
      const f = state.toneField;
      const step = Math.max(8, Math.round(Math.min(f.gw, f.gh) / 34));
      ctx.save();
      ctx.strokeStyle = "rgba(56,189,248,0.42)";
      ctx.lineWidth = 1.25;
      for (let gy = step >> 1; gy < f.gh; gy += step) {
        for (let gx = step >> 1; gx < f.gw; gx += step) {
          const i = gy * f.gw + gx;
          if (f.dark[i] < 0.08 || f.coh[i] < 0.18) continue;
          const mx = (gx + 0.5) * f.cellW;
          const my = (gy + 0.5) * f.cellH;
          const p = machineToCanvas(mx, my, dy, m);
          const len = Math.max(6, f.coh[i] * 18);
          const vx = f.tx[i] * len;
          const vy = -f.ty[i] * len; // flip Y for canvas
          ctx.beginPath();
          ctx.moveTo(p.x - vx * 0.5, p.y - vy * 0.5);
          ctx.lineTo(p.x + vx * 0.5, p.y + vy * 0.5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 5. Structural Safety Heatmap (in "safety" mode OR when toggle is on)
    if ((view === "safety" || state.showHeatmap) && analysis && analysis.heatCells) {
      const maxSafe = analysis.maxSafePorosityPct || 32;
      for (const c of analysis.heatCells) {
        if (c.volPct < 0.5) continue;
        const t = c.volPct / maxSafe;
        let fill;
        if (t < 0.55) fill = `rgba(34,197,94,${0.1 + t * 0.18})`;
        else if (t < 0.92) fill = `rgba(245,158,11,${0.18 + (t - 0.55) * 0.35})`;
        else fill = `rgba(239,68,68,${Math.min(0.6, 0.34 + (t - 0.92) * 0.35)})`;
        const p = machineToCanvas(c.x, c.y + c.h, dy, m);
        ctx.fillStyle = fill;
        ctx.fillRect(p.x, p.y, c.w * m.scale, c.h * m.scale);
      }
    }

    // 6. CNC toolpath lines (in "path" view or animation)
    if ((view === "path" || state.animActive) && holes.length > 1) {
      const toolColors = {
        4.5: "#38bdf8",
        6: "#34d399",
        8: "#fbbf24",
        10: "#f472b6",
        14: "#fb7185",
      };
      ctx.save();
      ctx.lineWidth = 1.1;
      for (let i = 1; i < animLimit; i++) {
        const a = machineToCanvas(holes[i - 1].x, holes[i - 1].y, dy, m);
        const b = machineToCanvas(holes[i].x, holes[i].y, dy, m);
        const sameTool = Math.abs(holes[i].d - holes[i - 1].d) < 0.05;
        ctx.strokeStyle = sameTool ? toolColors[holes[i].d] || "#94a3b8" : "rgba(255,255,255,0.22)";
        ctx.globalAlpha = sameTool ? 0.58 : 0.35;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Render the holes! (physical scale exact!)
    const lightRad = ((Number(cfg.lightAngleDeg) || 315) * Math.PI) / 180;
    const ldx = Math.cos(lightRad);
    const ldy = Math.sin(lightRad);
    const ledWarm = cfg.ledColor || "#ffd99a";

    for (let i = 0; i < animLimit; i++) {
      const h = holes[i];
      const p = machineToCanvas(h.x, h.y, dy, m);
      const r = Math.max(1.2, h.d * 0.5 * m.scale);
      const isThrough = h.z > dz;
      const depthFrac = Math.min(1, h.z / Math.max(1, dz));

      if (view === "contrast") {
        ctx.fillStyle = isThrough ? "#000000" : `rgba(12,12,14,${(0.45 + 0.55 * depthFrac).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (view === "led") {
        const halo = ctx.createRadialGradient(p.x, p.y, r * 0.15, p.x, p.y, r * (isThrough ? 2.4 : 1.55));
        if (isThrough) {
          halo.addColorStop(0, "#ffffff");
          halo.addColorStop(0.38, ledWarm);
          halo.addColorStop(1, "rgba(0,0,0,0)");
        } else {
          // Blind depth backlit veneer glow
          halo.addColorStop(0, `rgba(255,205,130,${(0.15 + 0.72 * depthFrac).toFixed(2)})`);
          halo.addColorStop(0.65, `rgba(200,115,45,${(0.08 + 0.28 * depthFrac).toFixed(2)})`);
          halo.addColorStop(1, "rgba(0,0,0,0)");
        }
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isThrough ? "#fffef6" : `rgba(255,220,165,${(0.3 + 0.65 * depthFrac).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Photorealistic recessed wood bore with directional raking shadow
        const grad = ctx.createRadialGradient(
          p.x - ldx * r * 0.34,
          p.y - ldy * r * 0.34,
          r * 0.12,
          p.x,
          p.y,
          r * 1.05
        );
        if (isThrough) {
          grad.addColorStop(0, "#030304");
          grad.addColorStop(0.72, "#0c0a09");
          grad.addColorStop(1, "#2b1d12");
        } else {
          const darkCore = 0.78 + depthFrac * 0.22;
          grad.addColorStop(0, `rgba(10,6,4,${darkCore.toFixed(2)})`);
          grad.addColorStop(0.62, mat.holeTint);
          grad.addColorStop(0.92, shadeHex(mat.holeTint, 16));
          grad.addColorStop(1, shadeHex(mat.base, -35));
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Crisp top-rim bevel highlight on opposite side of light
        if (r >= 2.2) {
          ctx.strokeStyle = "rgba(255,245,220,0.28)";
          ctx.lineWidth = Math.max(0.7, r * 0.1);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r - ctx.lineWidth * 0.4, lightRad - 0.9, lightRad + 0.9);
          ctx.stroke();

          ctx.strokeStyle = "rgba(0,0,0,0.35)";
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, lightRad + Math.PI - 1.0, lightRad + Math.PI + 1.0);
          ctx.stroke();
        }
        // Subtle blue ring marking through-lance Ø10 bits if in path/safety mode
        if (view === "safety" && h.tip === "L") {
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 1.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      if (i === state.selectedHoleIdx || i === state.hoveredHoleIdx) {
        ctx.strokeStyle = i === state.selectedHoleIdx ? "#f59e0b" : "#38bdf8";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Active drilling head marker during animation
    if (state.animActive && animLimit > 0 && animLimit <= holes.length) {
      const cur = holes[Math.min(holes.length - 1, Math.max(0, animLimit - 1))];
      const p = machineToCanvas(cur.x, cur.y, dy, m);
      ctx.save();
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(10, cur.d * m.scale * 1.15), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(245,158,11,0.22)";
      ctx.fill();
      ctx.restore();
    }

    // 8. Machine safety guides (frame margin, clamp zone, grain arrow)
    if (state.showGuides) {
      const frame = Number(cfg.frameMarginMm) || 0;
      const clampY = Number(cfg.clampKeepoutY) || 0;

      if (frame > 0) {
        const tl = machineToCanvas(frame, dy - frame, dy, m);
        ctx.save();
        ctx.strokeStyle = view === "contrast" ? "rgba(71,85,105,0.45)" : "rgba(226,232,240,0.4)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(tl.x, tl.y, (dx - 2 * frame) * m.scale, (dy - 2 * frame) * m.scale);
        ctx.restore();
      }

      if (clampY > 0) {
        const topClamp = machineToCanvas(0, clampY, dy, m);
        ctx.save();
        ctx.fillStyle = "rgba(239,68,68,0.16)";
        ctx.fillRect(m.padL, topClamp.y, m.bw, clampY * m.scale);
        ctx.strokeStyle = "rgba(239,68,68,0.85)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 4]);
        ctx.beginPath();
        ctx.moveTo(m.padL, topClamp.y);
        ctx.lineTo(m.padL + m.bw, topClamp.y);
        ctx.stroke();

        // Real clamp footprint silhouette (153 x 64 mm from pinze.cfg)
        const cwMm = state.machine ? state.machine.clampWidthX : 153;
        const cdMm = Math.min(clampY, state.machine ? state.machine.clampDepthY : 64);
        const cxMm = Math.max(20, Math.min(dx - cwMm - 20, dx * 0.5 - cwMm * 0.5));
        const cp = machineToCanvas(cxMm, cdMm, dy, m);
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(185,28,28,0.28)";
        ctx.strokeStyle = "#fca5a5";
        ctx.lineWidth = 1.4;
        ctx.fillRect(cp.x, cp.y, cwMm * m.scale, cdMm * m.scale);
        ctx.strokeRect(cp.x, cp.y, cwMm * m.scale, cdMm * m.scale);

        ctx.fillStyle = view === "contrast" ? "#991b1b" : "#fecaca";
        ctx.font = "600 13px Inter, Consolas, sans-serif";
        ctx.fillText(
          `ZONA SICUREZZA PINZA (Y < ${formatUnit(clampY, unit)} ${unit})`,
          m.padL + 12,
          topClamp.y + Math.min(20, clampY * m.scale * 0.55)
        );
        ctx.restore();
      }

      // Grain arrow badge
      if (cfg.grainDir && cfg.grainDir !== "none") {
        ctx.save();
        ctx.strokeStyle = view === "contrast" ? "rgba(15,23,42,0.35)" : "rgba(255,245,220,0.45)";
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 1.8;
        const ax = m.padL + m.bw - 64;
        const ay = m.padT + 26;
        if (cfg.grainDir === "x") {
          drawArrow(ctx, ax - 32, ay, ax + 32, ay);
          ctx.font = "600 11px Inter, sans-serif";
          ctx.fillText("VENA X", ax - 18, ay + 15);
        } else {
          drawArrow(ctx, ax + 14, ay + 24, ax + 14, ay - 22);
          ctx.font = "600 11px Inter, sans-serif";
          ctx.fillText("VENA Y", ax - 38, ay + 5);
        }
        ctx.restore();
      }

      // Subtle panel center crosshairs (X=DX/2, Y=safe center) so horizontal/vertical centering is unmistakable
      const cxP = machineToCanvas(dx * 0.5, 0, dy, m).x;
      const boxY0 = Math.max(frame, clampY);
      const safeCy = boxY0 + (dy - frame - boxY0) * 0.5;
      const cySafeP = machineToCanvas(0, safeCy, dy, m).y;
      ctx.save();
      ctx.strokeStyle = view === "contrast" ? "rgba(14,116,144,0.32)" : "rgba(56,189,248,0.28)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(cxP, m.padT);
      ctx.lineTo(cxP, m.padT + m.bh);
      ctx.moveTo(m.padL, cySafeP);
      ctx.lineTo(m.padL + m.bw, cySafeP);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Structural warnings overlay (violating bridges, perforation lines, tightest-bridge caliper)
    if (analysis && (view === "safety" || state.showSafetyOverlay)) {
      // Perforation lines ("effetto francobollo")
      if (analysis.perfLines && analysis.perfLines.length) {
        ctx.save();
        ctx.strokeStyle = "rgba(249,115,22,0.85)";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        for (const chain of analysis.perfLines) {
          ctx.beginPath();
          for (let k = 0; k < chain.length; k++) {
            const p = machineToCanvas(holes[chain[k]].x, holes[chain[k]].y, dy, m);
            if (k === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Bad / thin bridge pairs
      if (analysis.badPairs && analysis.badPairs.length) {
        ctx.save();
        for (const [i, j, br, kind] of analysis.badPairs.slice(0, 250)) {
          const a = machineToCanvas(holes[i].x, holes[i].y, dy, m);
          const b = machineToCanvas(holes[j].x, holes[j].y, dy, m);
          ctx.strokeStyle = kind === "overlap" ? "#ef4444" : "#f59e0b";
          ctx.lineWidth = kind === "overlap" ? 3.2 : 2.2;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Tightest-bridge caliper readout right on board
      if (analysis.minPair) {
        const [i, j, br] = analysis.minPair;
        const a = machineToCanvas(holes[i].x, holes[i].y, dy, m);
        const b = machineToCanvas(holes[j].x, holes[j].y, dy, m);
        ctx.save();
        const col = br <= 0 ? "#ef4444" : br < Number(cfg.minBridgeMm) - 0.05 ? "#f59e0b" : "#22c55e";
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(a.x, a.y, holes[i].d * 0.5 * m.scale + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(b.x, b.y, holes[j].d * 0.5 * m.scale + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const txt = `min ponte ${br.toFixed(2)} mm`;
        ctx.font = "700 13px Consolas, monospace";
        const tw = ctx.measureText(txt).width + 14;
        ctx.fillStyle = "rgba(10,14,20,0.9)";
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.fillRect(mx - tw * 0.5, my - 30, tw, 22);
        ctx.strokeRect(mx - tw * 0.5, my - 30, tw, 22);
        ctx.fillStyle = col;
        ctx.fillText(txt, mx - tw * 0.5 + 7, my - 14);
        ctx.restore();
      }
    }

    // 10. Interactive ghost hole cursor in Add mode OR live caliper in Move mode
    if (state.interactMode === "add" && state.ghost) {
      const g = state.ghost;
      const p = machineToCanvas(g.x, g.y, dy, m);
      const r = g.d * 0.5 * m.scale;
      ctx.save();
      ctx.strokeStyle = g.ok ? "#22c55e" : "#ef4444";
      ctx.fillStyle = g.ok ? "rgba(34,197,94,0.2)" : "rgba(239,68,68,0.28)";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (state.moveInfo && state.selectedHoleIdx >= 0 && state.selectedHoleIdx < holes.length) {
      const mi = state.moveInfo;
      const h = holes[state.selectedHoleIdx];
      const p = machineToCanvas(h.x, h.y, dy, m);
      const r = Math.max(2, h.d * 0.5 * m.scale);
      const col = mi.status === "bad" ? "#ef4444" : mi.status === "warn" ? "#f59e0b" : "#22c55e";
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      if (mi.nearIdx >= 0 && mi.nearIdx < holes.length) {
        const nb = holes[mi.nearIdx];
        const pb = machineToCanvas(nb.x, nb.y, dy, m);
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
        ctx.setLineDash([]);
        const lx = (p.x + pb.x) * 0.5;
        const ly = (p.y + pb.y) * 0.5;
        const txt = `ponte ${mi.bridge.toFixed(2)} mm`;
        ctx.font = "700 12px Consolas, monospace";
        const tw = ctx.measureText(txt).width + 12;
        ctx.fillStyle = "rgba(10,14,20,0.92)";
        ctx.fillRect(lx - tw * 0.5, ly - 24, tw, 20);
        ctx.strokeRect(lx - tw * 0.5, ly - 24, tw, 20);
        ctx.fillStyle = col;
        ctx.fillText(txt, lx - tw * 0.5 + 6, ly - 10);
      }
      ctx.restore();
    }

    ctx.restore(); // end board clip

    // 11. Panel border + Battuta -B origin badge (X=0, Y=0) + active mirror export indicator
    ctx.strokeStyle = dy > 923 ? "#ef4444" : view === "contrast" ? "#0f172a" : "#64748b";
    ctx.lineWidth = dy > 923 ? 3 : 1.8;
    ctx.strokeRect(m.padL, m.padT, m.bw, m.bh);

    // Reference origin marker at machine (0, 0) bottom-left
    const orig = machineToCanvas(0, 0, dy, m);
    ctx.save();
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(orig.x, orig.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "700 12px Consolas, monospace";
    ctx.fillText("0,0", orig.x + 8, orig.y + 18);
    // Active export orientation pill on canvas top-left
    const mInfo = window.CyflexMachine.mirrorModeFlags(cfg.exportMirrorMode || "norm");
    if (mInfo.mx || mInfo.my) {
      const badgeTxt = `EXPORT XXL: ${mInfo.label}`;
      ctx.font = "700 12px Consolas, monospace";
      const bw2 = ctx.measureText(badgeTxt).width + 16;
      ctx.fillStyle = "rgba(14,116,144,0.9)";
      ctx.fillRect(m.padL + 8, m.padT + 8, bw2, 22);
      ctx.fillStyle = "#e0f2fe";
      ctx.fillText(badgeTxt, m.padL + 16, m.padT + 23);
    }
    ctx.restore();

    // 12. Physical Rulers (mm or cm)
    drawRulers(ctx, dx, dy, m, unit, view === "contrast");

    return m;
  }

  function drawArrow(ctx, x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const s = 6;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(ang - 0.5) * s, y2 - Math.sin(ang - 0.5) * s);
    ctx.lineTo(x2 - Math.cos(ang + 0.5) * s, y2 - Math.sin(ang + 0.5) * s);
    ctx.closePath();
    ctx.fill();
  }

  function drawRulers(ctx, dx, dy, m, unit, lightBg) {
    ctx.save();
    const col = lightBg ? "#334155" : "#94a3b8";
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.font = "500 12px Consolas, monospace";
    ctx.lineWidth = 1;

    const maxSpan = Math.max(dx, dy);
    const stepMm = maxSpan <= 400 ? 50 : maxSpan <= 1200 ? 100 : 200;

    // X ruler (bottom)
    for (let x = 0; x <= dx + 0.1; x += stepMm) {
      const px = m.padL + Math.min(dx, x) * m.scale;
      ctx.beginPath();
      ctx.moveTo(px, m.padT + m.bh);
      ctx.lineTo(px, m.padT + m.bh + 7);
      ctx.stroke();
      const lbl = formatUnit(Math.min(dx, x), unit);
      ctx.fillText(lbl, px - ctx.measureText(lbl).width * 0.5, m.padT + m.bh + 22);
    }
    const dimX = `DX ${formatUnit(dx, unit)} ${unit}`;
    ctx.fillStyle = lightBg ? "#0f172a" : "#e2e8f0";
    ctx.font = "700 13px Consolas, monospace";
    ctx.fillText(dimX, m.padL + m.bw * 0.5 - ctx.measureText(dimX).width * 0.5, m.padT + m.bh + 41);

    // Y ruler (left)
    ctx.font = "500 12px Consolas, monospace";
    ctx.fillStyle = col;
    for (let y = 0; y <= dy + 0.1; y += stepMm) {
      const py = m.padT + (dy - Math.min(dy, y)) * m.scale;
      ctx.beginPath();
      ctx.moveTo(m.padL - 7, py);
      ctx.lineTo(m.padL, py);
      ctx.stroke();
      const lbl = formatUnit(Math.min(dy, y), unit);
      ctx.fillText(lbl, m.padL - 11 - ctx.measureText(lbl).width, py + 4);
    }
    ctx.save();
    ctx.translate(16, m.padT + m.bh * 0.5);
    ctx.rotate(-Math.PI / 2);
    const dimY = `DY ${formatUnit(dy, unit)} ${unit}${dy > 923 ? " (MAX 923!)" : ""}`;
    ctx.fillStyle = dy > 923 ? "#ef4444" : lightBg ? "#0f172a" : "#e2e8f0";
    ctx.font = "700 13px Consolas, monospace";
    ctx.fillText(dimY, -ctx.measureText(dimY).width * 0.5, 0);
    ctx.restore();

    ctx.restore();
  }

  function shadeHex(hex, delta) {
    const clean = hex.replace("#", "");
    const n = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + delta));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + delta));
    const b = Math.max(0, Math.min(255, (n & 255) + delta));
    return `rgb(${r},${g},${b})`;
  }

  return {
    draw,
    canvasToMachine,
    machineToCanvas,
  };
})();
