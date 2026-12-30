/**
 * CyflexStipple Studio - Controller reattivo in tempo reale
 * Nessun pulsante "Aggiorna": ogni cursore rigenera subito l'anteprima e
 * rifinisce organicamente il rilassamento Voronoi/Flow senza bloccare la UI.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const M = window.CyflexMachine;
  const E = window.StippleEngine;
  const R = window.StippleRenderer;
  const D = window.DemoArt;

  const state = {
    machine: structuredClone(M.VERIFIED_FALLBACK),
    serverAvailable: false,
    sourceImg: null,
    activeDemo: "portrait",
    unit: "mm",
    viewMode: "wood",
    interactMode: "panPhoto",
    photoOverlayPct: 0,
    showGuides: true,
    showHeatmap: false,
    showSafetyOverlay: true,
    showFlow: false,
    enabledDias: new Set([4.5, 6, 8, 10, 14]),
    toneField: null,
    holes: [],
    analysis: null,
    undoStack: [],
    hoveredHoleIdx: -1,
    selectedHoleIdx: -1,
    moveInfo: null,
    ghost: null,
    lastMetrics: null,
    rafRelaxId: 0,
    rafAnimId: 0,
    animActive: false,
    animCount: 0,
    genToken: 0,
    cfg: readCfgDefaults(),
  };

  function loadSavedMirrorMode() {
    try {
      const v = localStorage.getItem("cyflex_stipple_mirror_v2");
      if (v === "norm" || v === "mirror_x" || v === "mirror_y" || v === "mirror_xy") return v;
    } catch {}
    // Verificato fisicamente su SCM Cyflex F900 (-B) il 30/12/2026: Specchia X e' dritto!
    return "mirror_x";
  }

  function readCfgDefaults() {
    return {
      dx: 600,
      dy: 720,
      dz: 18,
      materialId: "betulla",
      grainDir: "x",
      jobName: "quadro_ritratto",
      exportMirrorMode: loadSavedMirrorMode(),
      imgFit: "contain",
      imgScalePct: 100,
      imgOffsetX: 0,
      imgOffsetY: 0,
      imgContrast: 1.25,
      imgBrightness: 0,
      toneGamma: 1.3,
      threshold: 0.08,
      edgeBoost: 1.0,
      imgRotateDeg: 0,
      imgInvert: false,
      imgMirrorX: false,
      toolMapping: "multi",
      singleDia: 8,
      diaBias: 0,
      diaDitherPct: 32,
      holeDepthMode: "blind",
      throughExtraZMm: 5.0,
      minBackWallMm: 4.0,
      blindDepthMm: 12.0,
      blindMinDepthMm: 4.0,
      depthModPct: 65,
      artMode: "flow",
      targetHoles: 950,
      spacingScale: 1.05,
      densityCurve: 1.35,
      flowStrength: 78,
      relaxIters: 6,
      seed: 4219,
      minBridgeMm: 3.5,
      grainFactor: 1.0,
      frameMarginMm: 35,
      clampKeepoutY: 64,
      maxSafePorosityPct: 34,
      autoDownsize: true,
      autoProtect: true,
      drillOrder: "thermal_interleaved",
      splitMode: "sequential",
      addPushOff: false,
      lightAngleDeg: 315,
      ledColor: "#ffd99a",
    };
  }

  function getEnabledTools() {
    return state.machine.verticalTools
      .filter((t) => state.enabledDias.has(t.d))
      .slice()
      .sort((a, b) => a.d - b.d);
  }

  function setStatus(msg) {
    $("statusMsg").textContent = msg;
  }

  function populateMaterials() {
    const sel = $("materialId");
    sel.innerHTML = "";
    Object.values(M.MATERIALS).forEach((mat) => {
      const opt = document.createElement("option");
      opt.value = mat.id;
      opt.textContent = mat.label;
      sel.appendChild(opt);
    });
    sel.value = state.cfg.materialId;
    $("materialNote").textContent = M.MATERIALS[state.cfg.materialId].note;
  }

  function renderToolChips() {
    const box = $("toolChips");
    box.innerHTML = "";
    state.machine.verticalTools.forEach((t) => {
      const el = document.createElement("div");
      const active = state.enabledDias.has(t.d);
      el.className = `tool-chip${active ? " active" : ""}${t.tip === "L" ? " lance" : ""}`;
      el.innerHTML = `<strong>Ø${M.fmtNum(t.d, 1)}</strong><small>${t.tip === "L" ? "Lancia" : "Piatta"}</small>`;
      el.title = `${t.name} | mandrini: ${t.spindles.join(", ")} | UL=${t.usefulLen} mm`;
      el.onclick = () => {
        if (state.cfg.toolMapping === "single") {
          state.cfg.singleDia = t.d;
          $("singleDia").value = String(t.d);
          state.enabledDias = new Set([t.d]);
        } else if (state.enabledDias.has(t.d) && state.enabledDias.size > 1) {
          state.enabledDias.delete(t.d);
        } else {
          state.enabledDias.add(t.d);
        }
        renderToolChips();
        updateThroughWarning();
        scheduleRegen(true);
      };
      box.appendChild(el);
    });
    $("toolSummary").textContent =
      "F=1 def.tlg: " +
      state.machine.verticalTools.map((t) => `Ø${M.fmtNum(t.d, 1)}(${t.tip})`).join(" ");
  }

  function applyMaterialPreset(matId) {
    const mat = M.MATERIALS[matId];
    if (!mat) return;
    const isThrough = state.cfg.holeDepthMode === "through";
    state.cfg.materialId = matId;
    state.cfg.grainDir = mat.grainDefault;
    state.cfg.minBridgeMm = isThrough ? mat.minBridgeThrough : mat.minBridgeBlind;
    state.cfg.grainFactor = isThrough ? mat.grainFactorThrough : mat.grainFactorBlind;
    state.cfg.maxSafePorosityPct = mat.maxSafePorosity;
    state.cfg.minBackWallMm = mat.minBackWall;
    syncInputsFromCfg();
    $("materialNote").textContent = mat.note;
  }

  function syncInputsFromCfg() {
    const c = state.cfg;
    const uDiv = state.unit === "cm" ? 10 : 1;
    $("panelDx").value = state.unit === "cm" ? Number((c.dx / uDiv).toFixed(1)) : c.dx;
    $("panelDy").value = state.unit === "cm" ? Number((c.dy / uDiv).toFixed(1)) : c.dy;
    $("panelDz").value = state.unit === "cm" ? Number((c.dz / uDiv).toFixed(2)) : c.dz;
    $("materialId").value = c.materialId;
    $("grainDir").value = c.grainDir;
    $("jobName").value = c.jobName;
    $("exportMirrorMode").value = c.exportMirrorMode || "norm";
    const maxOx = Math.max(400, Math.round(c.dx * 0.65));
    const maxOy = Math.max(400, Math.round(c.dy * 0.65));
    $("imgOffsetX").min = -maxOx;
    $("imgOffsetX").max = maxOx;
    $("imgOffsetY").min = -maxOy;
    $("imgOffsetY").max = maxOy;
    $("imgFit").value = c.imgFit;
    $("imgScalePct").value = c.imgScalePct;
    $("imgOffsetX").value = c.imgOffsetX;
    $("imgOffsetY").value = c.imgOffsetY;
    $("imgContrast").value = c.imgContrast;
    $("imgBrightness").value = c.imgBrightness;
    $("toneGamma").value = c.toneGamma;
    $("threshold").value = c.threshold;
    $("edgeBoost").value = c.edgeBoost;
    $("imgRotateDeg").value = c.imgRotateDeg;
    $("imgInvert").checked = c.imgInvert;
    if ($("btnDrillShadows")) $("btnDrillShadows").classList.toggle("primary", !c.imgInvert);
    if ($("btnDrillLights")) $("btnDrillLights").classList.toggle("primary", Boolean(c.imgInvert));
    $("imgMirrorX").checked = c.imgMirrorX;
    $("toolMapping").value = c.toolMapping;
    $("singleDia").value = String(c.singleDia);
    $("diaBias").value = c.diaBias;
    $("diaDitherPct").value = c.diaDitherPct;
    $("holeDepthMode").value = c.holeDepthMode;
    $("throughExtraZMm").value = c.throughExtraZMm;
    $("minBackWallMm").value = c.minBackWallMm;
    $("blindDepthMm").value = c.blindDepthMm;
    $("blindMinDepthMm").value = c.blindMinDepthMm;
    $("depthModPct").value = c.depthModPct;
    $("artMode").value = c.artMode;
    $("targetHoles").value = c.targetHoles;
    $("spacingScale").value = c.spacingScale;
    $("densityCurve").value = c.densityCurve;
    $("flowStrength").value = c.flowStrength;
    $("relaxIters").value = c.relaxIters;
    $("seed").value = c.seed;
    $("minBridgeMm").value = c.minBridgeMm;
    $("grainFactor").value = c.grainFactor;
    $("frameMarginMm").value = c.frameMarginMm;
    $("clampKeepoutY").value = c.clampKeepoutY;
    $("maxSafePorosityPct").value = c.maxSafePorosityPct;
    $("autoDownsize").checked = c.autoDownsize;
    $("autoProtect").checked = c.autoProtect;
    $("drillOrder").value = c.drillOrder;
    $("splitMode").value = c.splitMode;
    $("addPushOff").checked = c.addPushOff;
    $("lightAngleDeg").value = c.lightAngleDeg;
    $("ledColor").value = c.ledColor;

    document.querySelectorAll(".uLbl").forEach((el) => (el.textContent = state.unit));
    updateLabels();
    updateThroughWarning();
  }

  function updateLabels() {
    const c = state.cfg;
    const fmtU = (mm) => (state.unit === "cm" ? (mm / 10).toFixed(1) : Math.round(mm));
    $("lblImgScale").textContent = `${c.imgScalePct}%`;
    $("lblImgOffX").textContent = fmtU(c.imgOffsetX);
    $("lblImgOffY").textContent = fmtU(c.imgOffsetY);
    $("lblContrast").textContent = Number(c.imgContrast).toFixed(2);
    $("lblBrightness").textContent = `${c.imgBrightness > 0 ? "+" : ""}${c.imgBrightness}`;
    $("lblGamma").textContent = Number(c.toneGamma).toFixed(2);
    $("lblThreshold").textContent = Number(c.threshold).toFixed(2);
    $("lblEdgeBoost").textContent = Number(c.edgeBoost).toFixed(1);
    $("lblRotate").textContent = `${c.imgRotateDeg}°`;
    $("lblDiaBias").textContent = Number(c.diaBias).toFixed(2);
    $("lblDiaDither").textContent = `${c.diaDitherPct}%`;
    $("lblBackWall").textContent = `${Number(c.minBackWallMm).toFixed(1)} mm`;
    $("lblBlindMax").textContent = `${Number(c.blindDepthMm).toFixed(1)} mm`;
    $("lblBlindMin").textContent = `${Number(c.blindMinDepthMm).toFixed(1)} mm`;
    $("lblDepthMod").textContent = `${c.depthModPct}%`;
    $("lblTargetHoles").textContent = `${c.targetHoles}`;
    $("lblSpacing").textContent = `${Number(c.spacingScale).toFixed(2)}x`;
    $("lblDensityCurve").textContent = Number(c.densityCurve).toFixed(2);
    $("lblFlowStrength").textContent = `${c.flowStrength}%`;
    $("lblRelax").textContent = `${c.relaxIters} iter.`;
    $("lblMinBridge").textContent = `${Number(c.minBridgeMm).toFixed(1)} mm`;
    $("lblGrainFactor").textContent = `${Number(c.grainFactor).toFixed(2)}x`;
    $("lblFrame").textContent = `${Math.round(c.frameMarginMm)} mm`;
    $("lblClampY").textContent = `${Math.round(c.clampKeepoutY)} mm`;
    $("lblMaxPorosity").textContent = `${c.maxSafePorosityPct}%`;
    $("lblLight").textContent = `${c.lightAngleDeg}°`;
    $("lblOverlay").textContent = `${state.photoOverlayPct}%`;
    const extraZ = Number(c.throughExtraZMm);
    const totalZ = (Number(c.dz) + (Number.isFinite(extraZ) ? extraZ : 5)).toFixed(1);
    const minUL = getEnabledTools().reduce((m, t) => Math.min(m, t.usefulLen), 99);
    const maxUL = getEnabledTools().reduce((m, t) => Math.max(m, t.usefulLen), 0);
    const capped = Number(totalZ) > minUL ? ` (cap UL ${minUL})` : "";
    $("lblThroughExtra").textContent = `+${(Number.isFinite(extraZ) ? extraZ : 5).toFixed(1)} mm (Z=${totalZ}${capped})`;
    const blindMaxSafe = Math.max(2, Number(c.dz) - Number(c.minBackWallMm));
    if (Number(c.blindDepthMm) > blindMaxSafe) {
      $("lblBlindMax").textContent = `${Number(c.blindDepthMm).toFixed(1)} → ${blindMaxSafe.toFixed(1)} mm`;
    }
    if (Number(c.blindMinDepthMm) > Math.min(Number(c.blindDepthMm), blindMaxSafe)) {
      $("lblBlindMin").textContent = `${Number(c.blindMinDepthMm).toFixed(1)} → ${Math.min(Number(c.blindDepthMm), blindMaxSafe).toFixed(1)} mm`;
    }
    $("throughControls").style.display = c.holeDepthMode === "through" ? "flex" : "none";
    $("blindControls").style.display = c.holeDepthMode === "blind" ? "flex" : "none";
    $("blindControls").style.flexDirection = "column";
    $("blindControls").style.gap = "8px";
    $("flowFieldWrap").style.opacity = c.artMode === "flow" ? "1" : "0.45";
    const mInfo = M.mirrorModeFlags(c.exportMirrorMode || "norm");
    const clampAfterM = mInfo.my && state.holes.length
      ? state.holes.filter((h) => (c.dy - h.y) - h.d * 0.5 < c.clampKeepoutY).length
      : 0;
    $("mirrorNote").textContent =
      clampAfterM > 0
        ? `PERICOLO PINZA: con ${mInfo.label}, ${clampAfterM} fori scendono sotto Y=${c.clampKeepoutY} mm in macchina!`
        : mInfo.mx || mInfo.my
        ? `ATTIVO: ${mInfo.label}. La preview resta dritta; i file .XXL/.PGM vengono scritti specchiati per la Cyflex F900.`
        : "La preview resta sempre dritta come la foto. Se sul legno esce specchiato, seleziona l'asse giusto qui (si salva automaticamente).";
    $("mirrorNote").classList.toggle("warn", clampAfterM > 0);
    if (c.holeDepthMode === "through" && maxUL > 0 && Number(c.dz) + 0.5 > minUL) {
      updateThroughWarning();
    }
  }

  function updateThroughWarning() {
    const isThrough = state.cfg.holeDepthMode === "through";
    const enabled = getEnabledTools();
    const hasFlat = enabled.some((t) => t.tip === "P");
    const shortTools = enabled.filter((t) => t.usefulLen < Number(state.cfg.dz) + 0.5);
    const warnEl = $("throughWarn");
    if (!isThrough || (!hasFlat && !shortTools.length)) {
      warnEl.style.display = "none";
      return;
    }
    const msgs = [];
    if (hasFlat) msgs.push('In <code>def.tlg</code> solo la <strong>Ø10 è a lancia (N="L")</strong>. Usare Ø4.5/Ø6/Ø8/Ø14 (piatte <code>N="P"</code>) passanti può scheggiare il retro!');
    if (shortTools.length) msgs.push(`<strong>ATTENZIONE SPESSORE:</strong> con DZ=${state.cfg.dz} mm, ${shortTools.map((t) => `Ø${t.d} (UL=${t.usefulLen})`).join(", ")} NON attraversano il pannello!`);
    warnEl.innerHTML = msgs.join("<br>");
    warnEl.style.display = "block";
  }

  function formatTime(sec) {
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${String(s).padStart(2, "0")}s`;
  }

  function refreshStatsAndDraw() {
    state.analysis = E.analyzeStructure(state.holes, state.cfg);
    const a = state.analysis;

    $("stCount").textContent = String(a.holeCount);
    $("stBridge").textContent = a.minBridgeMm !== null ? `${a.minBridgeMm.toFixed(2)} mm` : "-";
    $("stBridge").style.color =
      a.minBridgeMm === null
        ? "#e6ebf2"
        : a.overlapCount > 0
        ? "#fca5a5"
        : a.violatingCount > 0
        ? "#fde68a"
        : "#86efac";
    $("stPorosity").textContent = `${a.maxVolRemovedPct.toFixed(1)}%`;
    $("stPorosity").style.color = a.maxVolRemovedPct > a.maxSafePorosityPct ? "#fde68a" : "#e6ebf2";
    $("stResidual").textContent = `${a.residualVolPct.toFixed(1)}%`;
    $("stParts").textContent = `${a.pgmParts} (<58KB)`;
    $("stTime").textContent = formatTime(a.estimatedSec);

    const bParts = Object.keys(a.byTool)
      .sort((x, y) => parseFloat(x.slice(1)) - parseFloat(y.slice(1)))
      .map((k) => {
        const d = k.split("_")[0].slice(1);
        return `Ø${d}:${a.byTool[k]}`;
      });
    $("stBreakdown").textContent = bParts.length ? bParts.join(" ") : "-";

    const mInfo = M.mirrorModeFlags(state.cfg.exportMirrorMode || "norm");
    const clampAfterMirror = mInfo.my
      ? state.holes.filter((h) => (state.cfg.dy - h.y) - h.d * 0.5 < state.cfg.clampKeepoutY).length
      : 0;
    const badge = $("riskBadge");
    if (a.riskLevel === "danger" || clampAfterMirror > 0) {
      badge.className = "risk-badge danger";
      badge.textContent =
        state.cfg.dy > 923
          ? "LIMITE Y>923!"
          : a.overlapCount > 0
          ? `SOVRAPPOSIZIONI (${a.overlapCount})`
          : clampAfterMirror > 0
          ? `PINZA SPECCHIATA (${clampAfterMirror})`
          : `ZONA PINZA (${a.clampViolations})`;
    } else if (a.riskLevel === "warn") {
      badge.className = "risk-badge warn";
      const notes = [];
      if (a.violatingCount) notes.push(`${a.violatingCount} ponti sottili`);
      if (a.perfLines.length) notes.push(`${a.perfLines.length} linee perf.`);
      if (a.maxVolRemovedPct > a.maxSafePorosityPct) notes.push("zona densa");
      if (a.frameViolations) notes.push("su cornice");
      if (a.thermal && a.thermal.level === "hot") notes.push("CARICO TERMICO ALTO");
      badge.textContent = `ATTENZIONE: ${notes.join(", ") || "controlla"}`;
    } else {
      badge.className = "risk-badge safe";
      badge.textContent = "STRUTTURA OK";
    }

    const thEl = $("thermalNote");
    if (thEl && a.thermal) {
      const th = a.thermal;
      const lbl = th.level === "hot" ? "ALTO (fai pause!)" : th.level === "warm" ? "MEDIO-ALTO" : th.level === "ok" ? "OK" : "BASSO";
      thEl.textContent = `Carico termico stimato (${th.materialLabel}, NON °C): ${lbl} (${th.score}/100) • Z/D max: ${th.worstZD.toFixed(1)}x${th.worstZDBit ? ` (Ø${th.worstZDBit})` : ""}${th.notes.length ? " • " + th.notes.join(" • ") : ""}`;
      thEl.classList.toggle("warn", th.level === "hot" || th.level === "warm" || th.deepRiskCount > 0);
    }

    $("btnExportPgm").disabled =
      a.holeCount === 0 || a.overlapCount > 0 || state.cfg.dy > 923 || a.clampViolations > 0 || clampAfterMirror > 0;
    state.lastMetrics = R.draw($("mainCanvas"), state);
    updateLabels();
  }

  function redrawOnly() {
    state.lastMetrics = R.draw($("mainCanvas"), state);
  }

  let regenTimer = 0;
  function scheduleRegen(fullRelax = true) {
    stopAnim();
    if (regenTimer) clearTimeout(regenTimer);
    if (state.rafRelaxId) {
      cancelAnimationFrame(state.rafRelaxId);
      state.rafRelaxId = 0;
    }
    regenTimer = setTimeout(() => runGeneration(fullRelax), fullRelax ? 40 : 12);
  }

  function generateGeometricSpiralHoles(enabledTools) {
    const c = state.cfg;
    const dx = Number(c.dx) || 600;
    const dy = Number(c.dy) || 720;
    const dz = Number(c.dz) || 18;
    const clampY = Number(c.clampKeepoutY) || 64;
    const margin = Math.max(8, Number(c.marginMm) || 20);
    const scale = Math.max(0.2, (Number(c.imgScalePct) || 100) / 100);
    const cx = dx * 0.5 + (Number(c.imgOffsetX) || 0);
    const cy = Math.max(clampY + margin, dy * 0.5) + (Number(c.imgOffsetY) || 0);

    const arms = Math.max(1, Number($("spArms").value) || 2);
    const turns = Math.max(0.2, Number($("spTurns").value) || 2.5);
    const pow = Math.max(0.4, Number($("spPow").value) || 0.95);
    const minRPct = (Number($("spMinR").value) || 5) / 100;
    const maxRPct = (Number($("spMaxR").value) || 88) / 100;
    const rotRad = ((Number($("spRot").value) || 0) * Math.PI) / 180;
    const pitchMm = Math.max(6, Number($("spPitch") ? $("spPitch").value : 18) || 18);

    const halfFit = Math.min(dx - margin * 2, dy - clampY - margin * 2) * 0.5 * scale;
    const minR = minRPct * halfFit;
    const maxR = Math.max(minR + 10, maxRPct * halfFit);

    const pickSpiralTool = (t) => {
      if (c.toolMapping === "single" || enabledTools.length === 1) {
        const wanted = Number(c.singleDia) || enabledTools[0].d;
        return enabledTools.find((tl) => Math.abs(tl.d - wanted) < 0.05) || enabledTools[0];
      }
      const idx = Math.min(enabledTools.length - 1, Math.floor(t * enabledTools.length));
      return enabledTools[idx];
    };

    const computeZ = (tool, t) => {
      if (c.holeDepthMode === "through") {
        const extra = Number.isFinite(Number(c.throughExtraZMm)) ? Number(c.throughExtraZMm) : 10;
        return Math.min(tool.usefulLen, Number((dz + extra).toFixed(2)));
      }
      const maxBlind = Math.max(2, Math.min(tool.usefulLen, dz - (Number(c.minBackWallMm) || 4)));
      const zHi = Math.min(maxBlind, Number(c.blindDepthMm) || 12);
      const zLo = Math.min(zHi, Number(c.blindMinDepthMm) || 4);
      const mod = (Number(c.depthModPct) || 0) / 100;
      return Number((zHi * (1 - mod) + (zLo + (zHi - zLo) * t) * mod).toFixed(2));
    };

    const yMinSafe = Math.max(clampY + 4, margin);
    const yMaxSafe = dy - margin;
    const xMinSafe = margin;
    const xMaxSafe = dx - margin;

    const holes = [];
    const steps = 1800;

    for (let a = 0; a < arms; a++) {
      const base = rotRad + (a * Math.PI * 2) / arms;
      let prevX = null, prevY = null, arc = 0, nextTarget = 0;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = base + t * turns * Math.PI * 2;
        const r = minR + (maxR - minR) * Math.pow(t, pow);
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (prevX !== null) arc += Math.hypot(x - prevX, y - prevY);
        prevX = x; prevY = y;

        if (arc + 1e-6 >= nextTarget) {
          const tool = pickSpiralTool(t);
          const rad = tool.d * 0.5;
          if (x - rad >= xMinSafe && x + rad <= xMaxSafe && y - rad >= yMinSafe && y + rad <= yMaxSafe) {
            holes.push({
              x: Number(x.toFixed(2)),
              y: Number(y.toFixed(2)),
              z: computeZ(tool, t),
              d: tool.d,
              tip: tool.tip,
              tIdx: tool.t,
            });
          }
          nextTarget += pitchMm;
        }
      }
    }
    return holes;
  }

  function runGeneration(fullRelax) {
    if (!state.sourceImg) return;
    const enabledTools = getEnabledTools();
    if (!enabledTools.length) return;

    const myToken = ++state.genToken;
    state.undoStack = [];
    state.selectedHoleIdx = -1;

    // 1. Rebuild physical tone & structure tensor field
    state.toneField = E.buildToneField(state.sourceImg, state.cfg);

    // 1b. Modalita' spirale geometrica esatta: fori matematicamente equidistanti (ZERO salti!)
    if (state.activeDemo === "spiral" && $("spGeometric") && $("spGeometric").checked) {
      const geoHoles = generateGeometricSpiralHoles(enabledTools);
      finishGeneration(geoHoles, enabledTools, 0, 0);
      return;
    }

    // 2. Instant organic seed (shown immediately!)
    let holes = E.seedArtisticHoles(state.toneField, enabledTools, state.cfg);

    const totalIters =
      fullRelax && state.cfg.artMode !== "poisson" ? Math.max(0, Number(state.cfg.relaxIters) || 0) : 0;

    if (totalIters === 0) {
      finishGeneration(holes, enabledTools, 0, 0);
      return;
    }

    state.holes = E.optimizeDrillOrder(holes, state.cfg.drillOrder);
    refreshStatsAndDraw();

    const chip = $("progressChip");
    chip.classList.add("show");
    let done = 0;

    function tick() {
      if (myToken !== state.genToken) return;
      if (done < totalIters) {
        done++;
        chip.textContent =
          state.cfg.artMode === "flow"
            ? `Flow-Field ${done}/${totalIters}…`
            : `Voronoi Lloyd ${done}/${totalIters}…`;
        E.relaxIteration(holes, state.toneField, enabledTools, state.cfg);
        state.holes = holes;
        refreshStatsAndDraw();
        state.rafRelaxId = requestAnimationFrame(tick);
      } else {
        chip.classList.remove("show");
        finishGeneration(holes, enabledTools, totalIters, done);
      }
    }
    state.rafRelaxId = requestAnimationFrame(tick);
  }

  function finishGeneration(holes, enabledTools) {
    let downsized = 0;
    let removed = 0;
    if (state.cfg.autoProtect) {
      const guarded = E.enforceHardBridgeGuard(holes, enabledTools, state.cfg);
      holes = guarded.holes;
      downsized = guarded.downsized;
      removed = guarded.removed;
    }
    state.holes = E.optimizeDrillOrder(holes, state.cfg.drillOrder);
    $("progressChip").classList.remove("show");
    refreshStatsAndDraw();

    const guardNote =
      downsized || removed
        ? ` | Guardia anti-rottura: ${downsized} Ø ridotti, ${removed} rimossi`
        : "";
    setStatus(
      `Generati ${state.holes.length} fori (${state.cfg.artMode}) • ponte min ${
        state.analysis.minBridgeMm !== null ? state.analysis.minBridgeMm.toFixed(2) : "-"
      } mm${guardNote}.`
    );
  }

  function stopAnim() {
    state.animActive = false;
    if (state.rafAnimId) {
      cancelAnimationFrame(state.rafAnimId);
      state.rafAnimId = 0;
    }
    $("btnAnimate").textContent = "▶ Simula CNC";
    $("btnAnimate").classList.remove("active");
  }

  function toggleAnim() {
    if (state.animActive) {
      stopAnim();
      redrawOnly();
      return;
    }
    if (!state.holes.length) return;
    state.animActive = true;
    state.animCount = 0;
    $("btnAnimate").textContent = "■ Stop";
    $("btnAnimate").classList.add("active");
    const stepPerFrame = Math.max(1, Math.ceil(state.holes.length / 260));
    function step() {
      if (!state.animActive) return;
      state.animCount += stepPerFrame;
      if (state.animCount >= state.holes.length) {
        state.animCount = state.holes.length;
        redrawOnly();
        stopAnim();
        return;
      }
      redrawOnly();
      state.rafAnimId = requestAnimationFrame(step);
    }
    state.rafAnimId = requestAnimationFrame(step);
  }

  function pushUndo() {
    state.undoStack.push(state.holes.map((h) => ({ ...h })));
    if (state.undoStack.length > 25) state.undoStack.shift();
  }

  function loadImageFile(file) {
    if (!file) return;
    const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);

    const finalizeLoaded = (sourceObj, labelInfo) => {
      state.sourceImg = sourceObj;
      state.activeDemo = null;
      if ($("spiralControls")) $("spiralControls").style.display = "none";
      if ($("btnSpiralPreset")) $("btnSpiralPreset").classList.remove("active");
      document.querySelectorAll("[data-demo]").forEach((b) => b.classList.remove("active"));
      const safeName = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_\-]/g, "_").slice(0, 32);
      if (safeName) {
        state.cfg.jobName = safeName;
        $("jobName").value = safeName;
      }
      state.cfg.imgOffsetX = 0;
      state.cfg.imgOffsetY = 0;
      state.cfg.imgScalePct = 100;
      syncInputsFromCfg();
      runGeneration(true);
      setStatus(labelInfo);
    };

    if (isSvg) {
      const txtReader = new FileReader();
      txtReader.onload = () => {
        let svgText = String(txtReader.result || "");
        // Determina aspect ratio da viewBox o width/height espliciti
        let vbW = 1000, vbH = 1000;
        const vbMatch = svgText.match(/viewBox\s*=\s*["']\s*[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
        if (vbMatch) {
          vbW = Math.max(1, parseFloat(vbMatch[1]));
          vbH = Math.max(1, parseFloat(vbMatch[2]));
        } else {
          const wM = svgText.match(/\bwidth\s*=\s*["']([\d.]+)/i);
          const hM = svgText.match(/\bheight\s*=\s*["']([\d.]+)/i);
          if (wM && hM) {
            vbW = Math.max(1, parseFloat(wM[1]));
            vbH = Math.max(1, parseFloat(hM[1]));
          }
        }
        const maxSide = 1200;
        const sc = maxSide / Math.max(vbW, vbH);
        const cw = Math.max(120, Math.round(vbW * sc));
        const ch = Math.max(120, Math.round(vbH * sc));

        const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          // 1) Disegna su canvas trasparente per rilevare se il logo e' scuro o chiaro
          const probe = document.createElement("canvas");
          probe.width = cw;
          probe.height = ch;
          const pctx = probe.getContext("2d");
          pctx.drawImage(img, 0, 0, cw, ch);
          const px = pctx.getImageData(0, 0, cw, ch).data;
          let sumLum = 0, cnt = 0;
          for (let i = 0; i < px.length; i += 16) {
            if (px[i + 3] > 100) {
              sumLum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
              cnt++;
            }
          }
          const avgLum = cnt > 0 ? sumLum / cnt : 0;
          const bgHex = avgLum >= 128 ? "#000000" : "#ffffff";

          // 2) Composita su sfondo ad alto contrasto (evita loghi neri invisibili su trasparente!)
          const out = document.createElement("canvas");
          out.width = cw;
          out.height = ch;
          const octx = out.getContext("2d");
          octx.fillStyle = bgHex;
          octx.fillRect(0, 0, cw, ch);
          octx.drawImage(img, 0, 0, cw, ch);
          URL.revokeObjectURL(url);

          // Se il logo e' chiaro su nero, attiva automaticamente "Fora Luci (LED)"
          if (avgLum >= 128) state.cfg.imgInvert = true;
          else state.cfg.imgInvert = false;

          finalizeLoaded(out, `SVG caricato: ${file.name} (${cw}×${ch} px, sfondo auto ${bgHex === "#000000" ? "nero" : "bianco"}).`);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          setStatus(`Errore caricamento SVG: ${file.name}`);
        };
        img.src = url;
      };
      txtReader.readAsText(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        finalizeLoaded(img, `Foto caricata: ${file.name} (${img.naturalWidth}×${img.naturalHeight} px).`);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function openModal(title, htmlOrText, isHtml = false, copyText = null) {
    $("modalTitle").textContent = title;
    const body = $("modalBody");
    if (isHtml) body.innerHTML = htmlOrText;
    else body.textContent = htmlOrText;
    const cpBtn = $("modalCopy");
    if (copyText !== null) {
      cpBtn.style.display = "inline-block";
      cpBtn.onclick = () => {
        navigator.clipboard?.writeText(copyText);
        cpBtn.textContent = "Copiato!";
        setTimeout(() => (cpBtn.textContent = "Copia codice"), 1200);
      };
    } else {
      cpBtn.style.display = "none";
    }
    $("modal").classList.add("open");
  }

  function closeModal() {
    $("modal").classList.remove("open");
  }

  function updateHoleInspector() {
    const box = $("holeInspector");
    if (state.interactMode !== "move" || state.selectedHoleIdx < 0 || state.selectedHoleIdx >= state.holes.length) {
      box.classList.remove("show");
      return;
    }
    const h = state.holes[state.selectedHoleIdx];
    $("hiLabel").textContent = `#${state.selectedHoleIdx + 1} (${h.x.toFixed(1)}, ${h.y.toFixed(1)})`;
    $("hiDia").value = String(h.d);
    $("hiZ").value = h.z;
    box.classList.add("show");
  }

  function buildOfflinePackageAndDownload(exported, svg) {
    const mInfo = M.mirrorModeFlags(state.cfg.exportMirrorMode || "norm");
    const stem = (state.cfg.jobName || "quadro_cyflex").replace(/[^A-Za-z0-9_\-]/g, "_").slice(0, 48) || "quadro_cyflex";
    const parts = window.ZipExport.splitHoles(exported, stem, state.cfg.splitMode, 380);
    const entries = [];
    const byTool = {};
    for (const h of exported) {
      const k = `D=${M.fmtNum(h.d, 1)} N="${h.tip}"`;
      byTool[k] = (byTool[k] || 0) + 1;
    }

    for (const p of parts) {
      const xxlText = M.buildFullXxlSingle(p.holes, state.cfg.dx, state.cfg.dy, state.cfg.dz, state.cfg.addPushOff, state.cfg.exportMirrorMode);
      entries.push({ name: p.filename, content: xxlText });
    }
    if (svg) entries.push({ name: `${stem}_scala1a1.svg`, content: svg });
    entries.push({ name: "COMPILA_TUTTI_IN_PGM.bat", content: window.ZipExport.buildCompileBat() });

    const clampAfterMirror = exported.filter((h) => state.cfg.clampKeepoutY > 0 && h.y - h.d * 0.5 < state.cfg.clampKeepoutY - 0.05).length;
    const zMin = exported.reduce((m, h) => Math.min(m, h.z), Infinity);
    const zMax = exported.reduce((m, h) => Math.max(m, h.z), 0);

    const repLines = [
      "=============================================================",
      "  CYFLEXSTIPPLE STUDIO - PACCHETTO WEB SCM CYFLEX F900",
      "=============================================================",
      `Lavoro: ${stem}`,
      `Pannello: DX=${state.cfg.dx.toFixed(2)} x DY=${state.cfg.dy.toFixed(2)} x DZ=${state.cfg.dz.toFixed(2)} mm`,
      `Orientamento export: ${mInfo.label}`,
      `Carico termico stimato (NON °C): ${state.analysis?.thermal ? `${state.analysis.thermal.score}/100 (${state.analysis.thermal.level}) • Z/D max ${state.analysis.thermal.worstZD.toFixed(1)}x` : "-"}`,
      `Ordine foratura: ${state.cfg.drillOrder}${state.analysis?.thermal?.coolBreaks ? ` • Pause aria consigliate: ${state.analysis.thermal.coolBreaks}x ${state.analysis.thermal.coolPauseSec}s tra i .PGM (aspirazione sempre accesa!)` : " • Aspirazione sempre accesa"}`,
      `Profondita' Z: ${Number.isFinite(zMin) ? zMin.toFixed(1) : "-"} .. ${zMax.toFixed(1)} mm (${state.cfg.holeDepthMode})`,
      `Materiale: ${M.MATERIALS[state.cfg.materialId]?.label || state.cfg.materialId}`,
      `Modalita': ${state.cfg.artMode}`,
      `Fori totali: ${exported.length}`,
      `Ponte minimo reale: ${state.analysis?.minBridgeMm !== null ? state.analysis.minBridgeMm.toFixed(2) : "-"} mm`,
      `Parti .XXL (max 380 fori/parte => .PGM < 58 KB): ${parts.length}`,
      ...(clampAfterMirror > 0 ? [`[ATTENZIONE] Dopo specchio Y, ${clampAfterMirror} fori entrano in zona pinza Y < ${state.cfg.clampKeepoutY} mm!`] : []),
      "",
      "--- CONTEGGIO PER PUNTA REALE (def.tlg) ---",
      ...Object.keys(byTool).sort().map((k) => `  ${k}: ${byTool[k]} fori`),
      "",
      "--- FILE INCLUSI ---",
      ...parts.map((p) => `  ${p.filename} (${p.holes.length} fori)`),
      "",
      "COME CONVERTIRE IN .PGM SUL PC DELLA MACCHINA:",
      "  1. Estrai lo ZIP in una cartella sul PC con Xilog Plus (anche Windows XP).",
      "  2. Fai doppio click su COMPILA_TUTTI_IN_PGM.bat",
      "     (oppure importa/apri ciascun .xxl in Xilog Plus).",
      "  3. Verifica sempre battuta -B (X=0, Y=0) e pinza prima del ciclo.",
      "",
    ];
    entries.push({ name: `${stem}_REPORT.txt`, content: repLines.join("\r\n") });

    const zipBlob = window.ZipExport.buildZipBlob(entries);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zipBlob);
    a.download = `${stem}_cyflex_xxl.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);

    const rows = parts
      .map(
        (p) =>
          `<tr><td>${p.filename}</td><td>${p.holes.length}</td><td style="color:#86efac">&lt;58 KB (.PGM)</td></tr>`
      )
      .join("");
    const mirrorWarn = clampAfterMirror > 0
      ? `<div style="color:#fca5a5;margin-top:8px;"><strong>ATTENZIONE PINZA:</strong> dopo lo specchio Y, ${clampAfterMirror} fori scendono sotto Y=${state.cfg.clampKeepoutY} mm!</div>`
      : "";
    openModal(
      `Pacchetto .ZIP scaricato (${parts.length} file .XXL pronti)`,
      `<div>Stai usando la versione <strong>Web / GitHub Pages</strong> (senza server Python locale).<br>Orientamento export: <strong>${mInfo.label}</strong> • Z: <strong>${Number.isFinite(zMin) ? zMin.toFixed(1) : "-"}..${zMax.toFixed(1)} mm</strong><br>Ho scaricato <strong>${stem}_cyflex_xxl.zip</strong> con file già divisi (&le;380 fori/file):</div>
<table class="export-table"><thead><tr><th>File incluso</th><th>Fori</th><th>Stima .PGM</th></tr></thead><tbody>${rows}</tbody></table>
${mirrorWarn}
<div style="margin-top:10px;line-height:1.5;">
<strong>Come ottenere i .PGM sul PC della Cyflex (anche XP):</strong><br>
1. Estrai lo ZIP sul PC con Xilog Plus.<br>
2. Doppio click su <code>COMPILA_TUTTI_IN_PGM.bat</code> (chiama <code>WinXiso.exe</code> e crea tutti i <code>.pgm</code>).<br>
<em>Oppure:</em> clicca <strong>Salva JSON</strong> qui e caricalo su un PC dov'è avviato <code>AVVIA_CYFLEX_STIPPLE.bat</code>.
</div>`,
      true
    );
    setStatus(`Scaricato ${stem}_cyflex_xxl.zip (${parts.length} file .XXL • ${mInfo.label}).`);
  }

  async function exportPgm() {
    if (!state.holes.length) return;
    const btn = $("btnExportPgm");
    const defaultBtnText = state.serverAvailable ? "Esporta .PGM + .XXL" : "Scarica Pacchetto .XXL (.ZIP)";
    btn.disabled = true;

    const ordered = E.optimizeDrillOrder(state.holes, state.cfg.drillOrder);
    const mInfo = M.mirrorModeFlags(state.cfg.exportMirrorMode || "norm");
    const exported = M.transformHolesForExport(ordered, state.cfg.dx, state.cfg.dy, state.cfg.exportMirrorMode);
    const svg = M.buildSvg1to1(ordered, state.cfg.dx, state.cfg.dy, state.cfg.dz, {
      materialId: state.cfg.materialId,
      frameMarginMm: state.cfg.frameMarginMm,
      clampKeepoutY: state.cfg.clampKeepoutY,
    });

    if (!state.serverAvailable) {
      buildOfflinePackageAndDownload(exported, svg);
      btn.textContent = defaultBtnText;
      refreshStatsAndDraw();
      return;
    }

    btn.textContent = "Compilazione WinXiso…";
    try {
      const payload = {
        name: state.cfg.jobName || "quadro_cyflex",
        dx: state.cfg.dx,
        dy: state.cfg.dy,
        dz: state.cfg.dz,
        holes: exported,
        splitMode: state.cfg.splitMode,
        addPushOff: state.cfg.addPushOff,
        minBridgeMm: state.cfg.minBridgeMm,
        clampKeepoutY: state.cfg.clampKeepoutY,
        frameMarginMm: state.cfg.frameMarginMm,
        allowBridgeWarning: true,
        svg,
        meta: {
          materialName: M.MATERIALS[state.cfg.materialId]?.label || state.cfg.materialId,
          artMode: state.cfg.artMode,
          mirrorLabel: mInfo.label,
          holeDepthMode: state.cfg.holeDepthMode,
          minBridgeMm: state.cfg.minBridgeMm,
          maxPorosityPct: state.analysis?.maxVolRemovedPct?.toFixed(1),
          residualVolPct: state.analysis?.residualVolPct?.toFixed(1),
          estimatedTime: formatTime(state.analysis?.estimatedSec || 0),
        },
      };

      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("application/json")) {
        state.serverAvailable = false;
        buildOfflinePackageAndDownload(exported, svg);
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.ok) {
        openModal(
          "Export bloccato dalla verifica sicurezza",
          (data.message || "Errore export") +
            (data.validation?.errors?.length
              ? "\n\nDettagli:\n- " + data.validation.errors.join("\n- ")
              : "")
        );
        return;
      }

      const rows = (data.outputs || [])
        .map(
          (o) =>
            `<tr><td>${o.name}.pgm</td><td>${o.holes}</td><td>${
              o.compiled ? `${(o.pgmBytes / 1024).toFixed(1)} KB` : "-"
            }</td><td style="color:${o.compiled ? "#86efac" : "#fca5a5"}">${
              o.compiled ? (o.under64k ? "OK (<64KB)" : "ATT >64KB") : "ERRORE"
            }</td></tr>`
        )
        .join("");
      const warns = data.validation?.warnings?.length
        ? `<div style="color:#fde68a;margin-top:8px;">Avvisi:<br>- ${data.validation.warnings.join("<br>- ")}</div>`
        : "";
      const html = `<div><strong>Cartella salvata:</strong><br>${data.jobDir}</div>
<div style="margin-top:6px;"><strong>Report:</strong> ${data.reportPath}</div>
<div style="margin-top:6px;"><strong>SVG 1:1:</strong> ${data.svgPath || "-"}</div>
<div style="margin-top:8px;"><strong>Ponte minimo verificato lato server:</strong> ${data.validation.minBridgeMm} mm</div>
<table class="export-table"><thead><tr><th>File</th><th>Fori</th><th>Peso .PGM</th><th>Stato WinXiso</th></tr></thead><tbody>${rows}</tbody></table>
${warns}`;
      openModal(
        data.allCompiled
          ? `Export completato (${data.pgmCount}/${data.partCount} .PGM compilati)`
          : "Export salvato (con avvisi compilazione)",
        html,
        true
      );
      setStatus(`Esportati ${data.pgmCount} file .PGM in ${data.jobDir}`);
    } catch {
      state.serverAvailable = false;
      buildOfflinePackageAndDownload(exported, svg);
    } finally {
      btn.textContent = state.serverAvailable ? "Esporta .PGM + .XXL" : "Scarica Pacchetto .XXL (.ZIP)";
      refreshStatsAndDraw();
    }
  }

  function downloadBlob(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function bindControls() {
    // Bind numeric/range/select controls with immediate live feedback
    const regenOnInput = [
      "imgScalePct", "imgOffsetX", "imgOffsetY", "imgContrast", "imgBrightness",
      "toneGamma", "threshold", "edgeBoost", "imgRotateDeg",
      "diaBias", "diaDitherPct", "throughExtraZMm", "minBackWallMm", "blindDepthMm", "blindMinDepthMm",
      "depthModPct", "targetHoles", "spacingScale", "densityCurve", "flowStrength",
      "relaxIters", "minBridgeMm", "grainFactor", "frameMarginMm", "clampKeepoutY",
      "maxSafePorosityPct", "seed",
    ];
    regenOnInput.forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", () => {
        state.cfg[id] = Number(el.value);
        updateLabels();
        scheduleRegen(false);
      });
      el.addEventListener("change", () => {
        state.cfg[id] = Number(el.value);
        updateLabels();
        scheduleRegen(true);
      });
    });

    // Panel dimensions respect mm/cm unit toggle
    ["panelDx", "panelDy", "panelDz"].forEach((id) => {
      const key = id === "panelDx" ? "dx" : id === "panelDy" ? "dy" : "dz";
      $(id).addEventListener("change", () => {
        const val = Number($(id).value);
        if (!Number.isFinite(val) || val <= 0) return;
        state.cfg[key] = state.unit === "cm" ? val * 10 : val;
        if (key === "dy" && state.cfg.dy > 923) {
          setStatus("ATTENZIONE: DY supera il limite reale di 923 mm della Cyflex F900!");
        }
        scheduleRegen(true);
      });
    });

    $("materialId").addEventListener("change", () => {
      applyMaterialPreset($("materialId").value);
      scheduleRegen(true);
    });

    if ($("btnForceThrough")) {
      $("btnForceThrough").addEventListener("click", () => {
        state.cfg.holeDepthMode = "through";
        state.cfg.throughExtraZMm = 10.0;
        const mat = M.MATERIALS[state.cfg.materialId];
        if (mat) {
          state.cfg.minBridgeMm = mat.minBridgeThrough;
          state.cfg.grainFactor = mat.grainFactorThrough;
        }
        syncInputsFromCfg();
        updateThroughWarning();
        scheduleRegen(true);
        setStatus("Passante garantito attivo (+10 mm oltre DZ, limitato automaticamente a UL punte def.tlg).");
      });
    }

    if ($("btnDrillShadows")) {
      $("btnDrillShadows").addEventListener("click", () => {
        state.cfg.imgInvert = false;
        syncInputsFromCfg();
        scheduleRegen(true);
        setStatus("Modalità: Fora Ombre (zone scure dell'immagine).");
      });
    }
    if ($("btnDrillLights")) {
      $("btnDrillLights").addEventListener("click", () => {
        state.cfg.imgInvert = true;
        syncInputsFromCfg();
        scheduleRegen(true);
        setStatus("Modalità: Fora Luci (zone chiare/illuminate — ideale retro LED!).");
      });
    }

    $("holeDepthMode").addEventListener("change", () => {
      state.cfg.holeDepthMode = $("holeDepthMode").value;
      const mat = M.MATERIALS[state.cfg.materialId];
      if (mat) {
        state.cfg.minBridgeMm = state.cfg.holeDepthMode === "through" ? mat.minBridgeThrough : mat.minBridgeBlind;
        state.cfg.grainFactor = state.cfg.holeDepthMode === "through" ? mat.grainFactorThrough : mat.grainFactorBlind;
      }
      syncInputsFromCfg();
      scheduleRegen(true);
    });

    $("exportMirrorMode").addEventListener("change", () => {
      state.cfg.exportMirrorMode = $("exportMirrorMode").value;
      try { localStorage.setItem("cyflex_stipple_mirror_v2", state.cfg.exportMirrorMode); } catch {}
      updateLabels();
      redrawOnly();
      setStatus(`Orientamento export impostato: ${M.mirrorModeFlags(state.cfg.exportMirrorMode).label}`);
    });

    ["grainDir", "imgFit", "toolMapping", "singleDia", "artMode", "drillOrder", "splitMode"].forEach((id) => {
      $(id).addEventListener("change", () => {
        state.cfg[id] = id === "singleDia" ? Number($(id).value) : $(id).value;
        if ((id === "toolMapping" || id === "singleDia") && state.cfg.toolMapping === "single") {
          state.enabledDias = new Set([Number(state.cfg.singleDia) || 6]);
          renderToolChips();
          updateThroughWarning();
        }
        updateLabels();
        if (id === "drillOrder") {
          state.holes = E.optimizeDrillOrder(state.holes, state.cfg.drillOrder);
          refreshStatsAndDraw();
        } else if (id === "splitMode") {
          redrawOnly();
        } else {
          scheduleRegen(true);
        }
      });
    });

    ["imgInvert", "imgMirrorX", "autoDownsize", "autoProtect", "addPushOff"].forEach((id) => {
      $(id).addEventListener("change", () => {
        state.cfg[id] = $(id).checked;
        if (id === "imgInvert") {
          if ($("btnDrillShadows")) $("btnDrillShadows").classList.toggle("primary", !state.cfg.imgInvert);
          if ($("btnDrillLights")) $("btnDrillLights").classList.toggle("primary", Boolean(state.cfg.imgInvert));
        }
        scheduleRegen(true);
      });
    });

    $("jobName").addEventListener("input", () => {
      state.cfg.jobName = $("jobName").value;
    });

    $("lightAngleDeg").addEventListener("input", () => {
      state.cfg.lightAngleDeg = Number($("lightAngleDeg").value);
      updateLabels();
      redrawOnly();
    });
    $("ledColor").addEventListener("change", () => {
      state.cfg.ledColor = $("ledColor").value;
      redrawOnly();
    });
    $("photoOverlayPct").addEventListener("input", () => {
      state.photoOverlayPct = Number($("photoOverlayPct").value);
      updateLabels();
      redrawOnly();
    });
    ["showGuides", "showHeatmap", "showSafetyOverlay", "showFlow"].forEach((id) => {
      $(id).addEventListener("change", () => {
        state[id] = $(id).checked;
        redrawOnly();
      });
    });

    // Unit toggle
    $("unitMm").onclick = () => {
      state.unit = "mm";
      $("unitMm").classList.add("active");
      $("unitCm").classList.remove("active");
      syncInputsFromCfg();
      redrawOnly();
    };
    $("unitCm").onclick = () => {
      state.unit = "cm";
      $("unitCm").classList.add("active");
      $("unitMm").classList.remove("active");
      syncInputsFromCfg();
      redrawOnly();
    };

    // Random seed & center photo
    $("btnRandomSeed").onclick = () => {
      state.cfg.seed = Math.floor(1 + Math.random() * 99990);
      $("seed").value = state.cfg.seed;
      scheduleRegen(true);
    };
    $("btnCenterX").onclick = () => {
      state.cfg.imgOffsetX = 0;
      syncInputsFromCfg();
      scheduleRegen(true);
      setStatus(`Foto centrata in orizzontale (X = ${(state.cfg.dx * 0.5).toFixed(1)} mm).`);
    };
    $("btnCenterY").onclick = () => {
      state.cfg.imgOffsetY = 0;
      syncInputsFromCfg();
      scheduleRegen(true);
      const y0 = Math.max(state.cfg.frameMarginMm, state.cfg.clampKeepoutY);
      const cy = y0 + (state.cfg.dy - state.cfg.frameMarginMm - y0) * 0.5;
      setStatus(`Foto centrata in verticale nell'area utile (Y = ${cy.toFixed(1)} mm).`);
    };
    $("btnCenterPhoto").onclick = () => {
      state.cfg.imgOffsetX = 0;
      state.cfg.imgOffsetY = 0;
      state.cfg.imgScalePct = 100;
      state.cfg.imgRotateDeg = 0;
      syncInputsFromCfg();
      scheduleRegen(true);
      setStatus("Foto centrata e reimpostata (X=0, Y=0, 100%, 0°).");
    };

    // Live adjustable geometric spiral generator (bianco su nero puro -> ideale "Fora Luci (LED)")
    function renderSpiralCanvas() {
      const size = 800;
      const cv = document.createElement("canvas");
      cv.width = size;
      cv.height = size;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, size, size);

      const arms = Math.max(1, Number($("spArms").value) || 2);
      const turns = Math.max(0.2, Number($("spTurns").value) || 2.5);
      const thick = Math.max(4, Number($("spThick").value) || 26);
      const pow = Math.max(0.4, Number($("spPow").value) || 0.95);
      const minR = ((Number($("spMinR").value) || 5) / 100) * (size * 0.48);
      const maxR = Math.max(minR + 20, ((Number($("spMaxR").value) || 88) / 100) * (size * 0.48));
      const rotRad = ((Number($("spRot").value) || 0) * Math.PI) / 180;

      if ($("lblSpArms")) $("lblSpArms").textContent = String(arms);
      if ($("lblSpTurns")) $("lblSpTurns").textContent = turns.toFixed(1);
      if ($("lblSpThick")) $("lblSpThick").textContent = String(thick);
      if ($("lblSpPow")) $("lblSpPow").textContent = pow.toFixed(2);
      if ($("lblSpMinR")) $("lblSpMinR").textContent = `${$("spMinR").value}%`;
      if ($("lblSpMaxR")) $("lblSpMaxR").textContent = `${$("spMaxR").value}%`;
      if ($("lblSpRot")) $("lblSpRot").textContent = `${$("spRot").value}°`;
      if ($("lblSpPitch") && $("spPitch")) $("lblSpPitch").textContent = `${$("spPitch").value} mm`;

      const cx = size * 0.5;
      const cy = size * 0.5;
      ctx.fillStyle = "#ffffff";
      const steps = Math.round(280 * Math.max(1, turns));
      for (let a = 0; a < arms; a++) {
        const base = rotRad + (a * Math.PI * 2) / arms;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const ang = base + t * turns * Math.PI * 2;
          const r = minR + (maxR - minR) * Math.pow(t, pow);
          const x = cx + Math.cos(ang) * r;
          const y = cy + Math.sin(ang) * r;
          const rr = (thick * (0.45 + 0.55 * t)) * 0.5;
          ctx.beginPath();
          ctx.arc(x, y, rr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (minR > 8) {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(6, Math.min(minR * 0.55, thick * 0.65)), 0, Math.PI * 2);
        ctx.fill();
      }
      return cv;
    }

    function applySpiral(resetView = false) {
      state.activeDemo = "spiral";
      state.sourceImg = renderSpiralCanvas();
      if (resetView) {
        state.cfg.jobName = "spirale_luce";
        state.cfg.imgOffsetX = 0;
        state.cfg.imgOffsetY = 0;
        state.cfg.imgScalePct = 100;
        state.cfg.imgInvert = true; // Fora Luci (LED) automatico!
      }
      if ($("spiralControls")) $("spiralControls").style.display = "flex";
      document.querySelectorAll("[data-demo]").forEach((b) => b.classList.remove("active"));
      if ($("btnSpiralPreset")) $("btnSpiralPreset").classList.add("active");
      syncInputsFromCfg();
      scheduleRegen(resetView);
    }

    if ($("btnSpiralPreset")) {
      $("btnSpiralPreset").onclick = () => applySpiral(true);
    }
    ["spArms", "spTurns", "spThick", "spPow", "spMinR", "spMaxR", "spRot", "spPitch"].forEach((id) => {
      if ($(id)) $(id).addEventListener("input", () => applySpiral(false));
    });
    if ($("spGeometric")) {
      $("spGeometric").addEventListener("change", () => applySpiral(false));
    }
    if ($("btnDownloadSpiralPng")) {
      $("btnDownloadSpiralPng").onclick = () => {
        const cv = renderSpiralCanvas();
        const a = document.createElement("a");
        a.href = cv.toDataURL("image/png");
        a.download = "spirale_luce_led.png";
        a.click();
      };
    }

    // Demo buttons
    document.querySelectorAll("[data-demo]").forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.demo;
        state.activeDemo = key;
        if ($("spiralControls")) $("spiralControls").style.display = "none";
        if ($("btnSpiralPreset")) $("btnSpiralPreset").classList.remove("active");
        state.sourceImg = D.getDemo(key);
        state.cfg.jobName = `quadro_${key}`;
        state.cfg.imgOffsetX = 0;
        state.cfg.imgOffsetY = 0;
        state.cfg.imgScalePct = 100;
        document.querySelectorAll("[data-demo]").forEach((b) => b.classList.toggle("active", b === btn));
        syncInputsFromCfg();
        runGeneration(true);
      };
    });

    // View mode buttons
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.onclick = () => {
        state.viewMode = btn.dataset.view;
        document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("active", b === btn));
        redrawOnly();
      };
    });

    // Interact tool buttons
    document.querySelectorAll("[data-tool]").forEach((btn) => {
      btn.onclick = () => {
        state.interactMode = btn.dataset.tool;
        state.ghost = null;
        state.moveInfo = null;
        document.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("active", b === btn));
        const cv = $("mainCanvas");
        cv.className = `mode-${state.interactMode}`;
        updateHoleInspector();
        redrawOnly();
      };
    });

    // Floating single-hole inspector controls (in "Sposta Foro" mode)
    $("hiDia").addEventListener("change", () => {
      if (state.selectedHoleIdx < 0 || state.selectedHoleIdx >= state.holes.length) return;
      const d = Number($("hiDia").value);
      const tool = state.machine.verticalTools.find((t) => Math.abs(t.d - d) < 0.05);
      if (!tool) return;
      pushUndo();
      const h = state.holes[state.selectedHoleIdx];
      h.d = tool.d;
      h.tip = tool.tip;
      h.z = Math.min(h.z, tool.usefulLen);
      refreshStatsAndDraw();
      updateHoleInspector();
    });
    $("hiZ").addEventListener("change", () => {
      if (state.selectedHoleIdx < 0 || state.selectedHoleIdx >= state.holes.length) return;
      const h = state.holes[state.selectedHoleIdx];
      const tool = state.machine.verticalTools.find((t) => Math.abs(t.d - h.d) < 0.05);
      const maxZ = tool ? tool.usefulLen : 30;
      const z = E.clamp(Number($("hiZ").value) || h.z, 1, maxZ);
      pushUndo();
      h.z = Number(z.toFixed(2));
      refreshStatsAndDraw();
      updateHoleInspector();
    });
    $("hiDel").onclick = () => {
      if (state.selectedHoleIdx < 0 || state.selectedHoleIdx >= state.holes.length) return;
      pushUndo();
      state.holes.splice(state.selectedHoleIdx, 1);
      state.selectedHoleIdx = -1;
      state.moveInfo = null;
      refreshStatsAndDraw();
      updateHoleInspector();
      setStatus("Foro eliminato.");
    };

    $("btnUndo").onclick = () => {
      if (!state.undoStack.length) return;
      state.holes = state.undoStack.pop();
      state.selectedHoleIdx = -1;
      state.moveInfo = null;
      refreshStatsAndDraw();
      updateHoleInspector();
      setStatus("Modifica manuale annullata.");
    };
    $("btnAnimate").onclick = toggleAnim;

    // File drop & upload
    const dz = $("dropzone");
    const fi = $("fileInput");
    dz.onclick = () => fi.click();
    fi.onchange = (e) => loadImageFile(e.target.files[0]);
    ["dragenter", "dragover"].forEach((ev) =>
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.classList.add("drag");
      })
    );
    ["dragleave", "drop"].forEach((ev) =>
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.classList.remove("drag");
      })
    );
    dz.addEventListener("drop", (e) => {
      const f = e.dataTransfer?.files?.[0];
      if (f) loadImageFile(f);
    });

    // Export & Preset buttons
    $("btnPreviewXxl").onclick = () => {
      const ordered = E.optimizeDrillOrder(state.holes, state.cfg.drillOrder);
      const exported = M.transformHolesForExport(ordered, state.cfg.dx, state.cfg.dy, state.cfg.exportMirrorMode);
      const preview = M.buildXxlPreview(exported, state.cfg.dx, state.cfg.dy, state.cfg.dz, state.cfg.addPushOff, 220, state.cfg.exportMirrorMode);
      openModal(`Anteprima .XXL (${exported.length} fori • ${M.mirrorModeFlags(state.cfg.exportMirrorMode).label})`, preview, false, preview);
    };
    $("btnExportSvg").onclick = () => {
      const ordered = E.optimizeDrillOrder(state.holes, state.cfg.drillOrder);
      const svg = M.buildSvg1to1(ordered, state.cfg.dx, state.cfg.dy, state.cfg.dz, {
        materialId: state.cfg.materialId,
        frameMarginMm: state.cfg.frameMarginMm,
        clampKeepoutY: state.cfg.clampKeepoutY,
      });
      downloadBlob(`${state.cfg.jobName || "quadro"}_scala1a1.svg`, svg, "image/svg+xml");
      setStatus("SVG 1:1 esportato.");
    };
    $("btnExportPgm").onclick = exportPgm;

    $("btnSavePreset").onclick = () => {
      const data = {
        cfg: state.cfg,
        enabledDias: Array.from(state.enabledDias),
        holes: state.holes,
      };
      downloadBlob(`${state.cfg.jobName || "quadro"}_preset.json`, JSON.stringify(data, null, 2), "application/json");
    };
    $("btnLoadPreset").onclick = () => $("jsonInput").click();
    $("jsonInput").onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const obj = JSON.parse(r.result);
          if (obj.cfg) Object.assign(state.cfg, obj.cfg);
          if (Array.isArray(obj.enabledDias) && obj.enabledDias.length) {
            state.enabledDias = new Set(obj.enabledDias);
          }
          syncInputsFromCfg();
          renderToolChips();
          if (Array.isArray(obj.holes) && obj.holes.length) {
            state.holes = obj.holes;
            state.toneField = E.buildToneField(state.sourceImg, state.cfg);
            refreshStatsAndDraw();
          } else {
            runGeneration(true);
          }
          setStatus(`Preset caricato: ${f.name}`);
        } catch (err) {
          openModal("Errore lettura JSON", err.message);
        }
      };
      r.readAsText(f);
    };

    $("modalClose").onclick = closeModal;
    $("modalOk").onclick = closeModal;
    $("modal").onclick = (e) => {
      if (e.target === $("modal")) closeModal();
    };

    // Interactive Boring Head Map modal (T=1..12, F2..F5, T=82 + real photo)
    const openHeadMap = () => {
      window.CyflexHeadMap.open({
        machine: state.machine,
        holeCountsByTool: state.analysis?.byTool || {},
      });
    };
    $("btnHeadMap").onclick = openHeadMap;
    $("btnHeadMap2").onclick = openHeadMap;
    $("headMapClose").onclick = () => $("headMapModal").classList.remove("open");
    $("headMapModal").onclick = (e) => {
      if (e.target === $("headMapModal")) $("headMapModal").classList.remove("open");
    };

    // Canvas direct interaction (drag photo, zoom wheel, add/erase holes!)
    bindCanvasInteractions();
    if (window.CyflexSettingsVault) window.CyflexSettingsVault.bind();
  }

  function eventToMachine(e) {
    const cv = $("mainCanvas");
    if (!state.lastMetrics) return null;
    const rect = cv.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * cv.width;
    const cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * cv.height;
    return R.canvasToMachine(cx, cy, state.cfg.dy, state.lastMetrics);
  }

  function findNearestHole(mx, my, maxDistMm = 14) {
    let best = -1, bestD = maxDistMm;
    for (let i = 0; i < state.holes.length; i++) {
      const h = state.holes[i];
      const d = Math.hypot(h.x - mx, h.y - my);
      if (d <= Math.max(maxDistMm, h.d * 0.65) && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function checkCandidateOk(mx, my, d) {
    const r = d * 0.5;
    const frame = state.cfg.frameMarginMm;
    const clampY = state.cfg.clampKeepoutY;
    if (mx - r < frame || mx + r > state.cfg.dx - frame) return false;
    if (my - r < Math.max(frame, clampY) || my + r > state.cfg.dy - frame) return false;
    for (const h of state.holes) {
      const reqBr = E.requiredBridge(mx, my, h.x, h.y, state.cfg.minBridgeMm, state.cfg.grainDir, state.cfg.grainFactor);
      if (Math.hypot(mx - h.x, my - h.y) < r + h.d * 0.5 + reqBr) return false;
    }
    return true;
  }

  function computeMoveInfo(idx) {
    if (idx < 0 || idx >= state.holes.length) return null;
    const h = state.holes[idx];
    const r = h.d * 0.5;
    let nearIdx = -1;
    let minBr = Infinity;
    let reqForNear = state.cfg.minBridgeMm;
    for (let i = 0; i < state.holes.length; i++) {
      if (i === idx) continue;
      const o = state.holes[i];
      const br = Math.hypot(h.x - o.x, h.y - o.y) - (r + o.d * 0.5);
      if (br < minBr) {
        minBr = br;
        nearIdx = i;
        reqForNear = E.requiredBridge(h.x, h.y, o.x, o.y, state.cfg.minBridgeMm, state.cfg.grainDir, state.cfg.grainFactor);
      }
    }
    const inClamp = state.cfg.clampKeepoutY > 0 && h.y - r < state.cfg.clampKeepoutY;
    const inFrame =
      h.x - r < state.cfg.frameMarginMm ||
      h.x + r > state.cfg.dx - state.cfg.frameMarginMm ||
      h.y - r < state.cfg.frameMarginMm ||
      h.y + r > state.cfg.dy - state.cfg.frameMarginMm;
    let status = "ok";
    if (minBr <= 0 || inClamp) status = "bad";
    else if (minBr < reqForNear - 0.05 || inFrame) status = "warn";
    return { nearIdx, bridge: minBr, req: reqForNear, status, inClamp, inFrame };
  }

  function bindCanvasInteractions() {
    const cv = $("mainCanvas");
    let dragging = false;
    let startPt = null;
    let startOffX = 0;
    let startOffY = 0;
    let dragHoleIdx = -1;

    cv.addEventListener("pointerdown", (e) => {
      const pt = eventToMachine(e);
      if (!pt) return;
      dragging = true;
      cv.setPointerCapture(e.pointerId);

      if (state.interactMode === "panPhoto") {
        startPt = pt;
        startOffX = state.cfg.imgOffsetX;
        startOffY = state.cfg.imgOffsetY;
        cv.classList.add("dragging");
      } else if (state.interactMode === "move") {
        const idx = findNearestHole(pt.x, pt.y, 18);
        if (idx >= 0) {
          pushUndo();
          dragHoleIdx = idx;
          state.selectedHoleIdx = idx;
          state.moveInfo = computeMoveInfo(idx);
          cv.classList.add("dragging");
          updateHoleInspector();
          redrawOnly();
        } else {
          state.selectedHoleIdx = -1;
          state.moveInfo = null;
          updateHoleInspector();
          redrawOnly();
        }
      } else if (state.interactMode === "add") {
        const d = Number(state.cfg.singleDia) || getEnabledTools()[0]?.d || 8;
        const tool = state.machine.verticalTools.find((t) => Math.abs(t.d - d) < 0.05) || getEnabledTools()[0];
        if (!tool) return;
        if (!checkCandidateOk(pt.x, pt.y, tool.d)) {
          setStatus(`Foro Ø${tool.d} bloccato: troppo vicino a bordo/pinza o ponte < ${state.cfg.minBridgeMm} mm!`);
          return;
        }
        pushUndo();
        state.holes.push({
          x: Number(pt.x.toFixed(2)),
          y: Number(pt.y.toFixed(2)),
          d: tool.d,
          tip: tool.tip,
          z: E.computeHoleDepth(tool, 0.9, state.cfg),
          tone: 0.9,
          rJitter: 0.5,
        });
        refreshStatsAndDraw();
        setStatus(`Aggiunto foro manuale Ø${tool.d} a (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)} mm).`);
      } else if (state.interactMode === "erase") {
        const idx = findNearestHole(pt.x, pt.y, 16);
        if (idx >= 0) {
          pushUndo();
          state.holes.splice(idx, 1);
          refreshStatsAndDraw();
        }
      }
    });

    cv.addEventListener("pointermove", (e) => {
      const pt = eventToMachine(e);
      if (!pt) return;

      if (state.interactMode === "panPhoto" && dragging && startPt) {
        const maxOx = Math.max(400, Math.round(state.cfg.dx * 0.65));
        const maxOy = Math.max(400, Math.round(state.cfg.dy * 0.65));
        state.cfg.imgOffsetX = Math.round(E.clamp(startOffX + (pt.x - startPt.x), -maxOx, maxOx));
        state.cfg.imgOffsetY = Math.round(E.clamp(startOffY + (pt.y - startPt.y), -maxOy, maxOy));
        $("imgOffsetX").value = state.cfg.imgOffsetX;
        $("imgOffsetY").value = state.cfg.imgOffsetY;
        updateLabels();
        scheduleRegen(false);
        return;
      }

      if (state.interactMode === "move" && dragging && dragHoleIdx >= 0 && dragHoleIdx < state.holes.length) {
        const h = state.holes[dragHoleIdx];
        const r = h.d * 0.5;
        h.x = Number(E.clamp(pt.x, r + 1, state.cfg.dx - r - 1).toFixed(2));
        h.y = Number(E.clamp(pt.y, r + 1, state.cfg.dy - r - 1).toFixed(2));
        state.moveInfo = computeMoveInfo(dragHoleIdx);
        updateHoleInspector();
        const brTxt = Number.isFinite(state.moveInfo?.bridge) ? ` | ponte ${state.moveInfo.bridge.toFixed(2)} mm` : "";
        setStatus(`Sposto foro #${dragHoleIdx + 1}: X=${h.x.toFixed(1)}, Y=${h.y.toFixed(1)} mm${brTxt}`);
        redrawOnly();
        return;
      }

      if (state.interactMode === "erase" && dragging) {
        const idx = findNearestHole(pt.x, pt.y, 15);
        if (idx >= 0) {
          state.holes.splice(idx, 1);
          refreshStatsAndDraw();
        }
        return;
      }

      if (state.interactMode === "add") {
        const d = Number(state.cfg.singleDia) || getEnabledTools()[0]?.d || 8;
        state.ghost = { x: pt.x, y: pt.y, d, ok: checkCandidateOk(pt.x, pt.y, d) };
        redrawOnly();
      } else {
        const idx = findNearestHole(pt.x, pt.y, 12);
        if (idx !== state.hoveredHoleIdx) {
          state.hoveredHoleIdx = idx;
          if (idx >= 0) {
            const h = state.holes[idx];
            setStatus(`Foro #${idx + 1}: Ø${h.d} (${h.tip}) Z=${h.z} mm @ X=${h.x.toFixed(1)}, Y=${h.y.toFixed(1)} mm`);
          }
          redrawOnly();
        }
      }
    });

    const endDrag = () => {
      if (dragging && state.interactMode === "panPhoto") {
        cv.classList.remove("dragging");
        scheduleRegen(true);
      }
      if (dragging && state.interactMode === "move" && dragHoleIdx >= 0) {
        cv.classList.remove("dragging");
        dragHoleIdx = -1;
        refreshStatsAndDraw();
        updateHoleInspector();
      }
      dragging = false;
      startPt = null;
    };
    cv.addEventListener("pointerup", endDrag);
    cv.addEventListener("pointercancel", endDrag);
    cv.addEventListener("pointerleave", () => {
      state.ghost = null;
      state.hoveredHoleIdx = -1;
      redrawOnly();
    });

    cv.addEventListener(
      "wheel",
      (e) => {
        if (state.interactMode !== "panPhoto") return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 5 : -5;
        state.cfg.imgScalePct = E.clamp(state.cfg.imgScalePct + delta, 25, 260);
        $("imgScalePct").value = state.cfg.imgScalePct;
        updateLabels();
        scheduleRegen(false);
      },
      { passive: false }
    );
  }

  async function init() {
    populateMaterials();
    syncInputsFromCfg();
    renderToolChips();
    bindControls();

    // Load live real def.tlg configuration from Python server (if running locally)
    const live = await M.fetchLiveConfig();
    state.machine = live;
    state.serverAvailable = live.source === "live_scm_cfg" || live.winxisoFound === true;
    state.enabledDias = new Set(live.verticalTools.map((t) => t.d));
    const pill = $("machinePill");
    if (live.defTlgFound) {
      pill.className = "machine-pill live";
      pill.textContent = `def.tlg LIVE • WinXiso ${live.winxisoFound ? "OK" : "NO"}`;
      $("btnExportPgm").textContent = "Esporta .PGM + .XXL";
    } else if (state.serverAvailable) {
      pill.textContent = "Server locale attivo (snapshot def.tlg)";
      $("btnExportPgm").textContent = "Esporta .PGM + .XXL";
    } else {
      pill.textContent = "Modalità Web • Export ZIP .XXL (<58KB)";
      $("btnExportPgm").textContent = "Scarica Pacchetto .XXL (.ZIP)";
    }
    renderToolChips();

    // Load default sculptural portrait demo immediately
    state.sourceImg = D.getDemo("portrait");
    runGeneration(true);
  }

  init();
})();
