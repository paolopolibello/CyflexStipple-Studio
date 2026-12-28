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
    ghost: null,
    lastMetrics: null,
    rafRelaxId: 0,
    rafAnimId: 0,
    animActive: false,
    animCount: 0,
    genToken: 0,
    cfg: readCfgDefaults(),
  };

  function readCfgDefaults() {
    return {
      dx: 600,
      dy: 720,
      dz: 18,
      materialId: "betulla",
      grainDir: "x",
      jobName: "quadro_ritratto",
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
      drillOrder: "small_to_large",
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
        if (state.enabledDias.has(t.d) && state.enabledDias.size > 1) {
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
    $("imgMirrorX").checked = c.imgMirrorX;
    $("toolMapping").value = c.toolMapping;
    $("singleDia").value = String(c.singleDia);
    $("diaBias").value = c.diaBias;
    $("diaDitherPct").value = c.diaDitherPct;
    $("holeDepthMode").value = c.holeDepthMode;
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
    $("blindControls").style.display = c.holeDepthMode === "blind" ? "flex" : "none";
    $("blindControls").style.flexDirection = "column";
    $("blindControls").style.gap = "8px";
    $("flowFieldWrap").style.opacity = c.artMode === "flow" ? "1" : "0.45";
  }

  function updateThroughWarning() {
    const isThrough = state.cfg.holeDepthMode === "through";
    const hasFlat = getEnabledTools().some((t) => t.tip === "P");
    $("throughWarn").style.display = isThrough && hasFlat ? "block" : "none";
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

    const badge = $("riskBadge");
    if (a.riskLevel === "danger") {
      badge.className = "risk-badge danger";
      badge.textContent =
        state.cfg.dy > 923
          ? "LIMITE Y>923!"
          : a.overlapCount > 0
          ? `SOVRAPPOSIZIONI (${a.overlapCount})`
          : `ZONA PINZA (${a.clampViolations})`;
    } else if (a.riskLevel === "warn") {
      badge.className = "risk-badge warn";
      const notes = [];
      if (a.violatingCount) notes.push(`${a.violatingCount} ponti sottili`);
      if (a.perfLines.length) notes.push(`${a.perfLines.length} linee perf.`);
      if (a.maxVolRemovedPct > a.maxSafePorosityPct) notes.push("zona densa");
      if (a.frameViolations) notes.push("su cornice");
      badge.textContent = `ATTENZIONE: ${notes.join(", ") || "controlla"}`;
    } else {
      badge.className = "risk-badge safe";
      badge.textContent = "STRUTTURA OK";
    }

    $("btnExportPgm").disabled =
      a.holeCount === 0 || a.overlapCount > 0 || state.cfg.dy > 923 || a.clampViolations > 0;
    state.lastMetrics = R.draw($("mainCanvas"), state);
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

  function runGeneration(fullRelax) {
    if (!state.sourceImg) return;
    const enabledTools = getEnabledTools();
    if (!enabledTools.length) return;

    const myToken = ++state.genToken;
    state.undoStack = [];
    state.selectedHoleIdx = -1;

    // 1. Rebuild physical tone & structure tensor field
    state.toneField = E.buildToneField(state.sourceImg, state.cfg);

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
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        state.sourceImg = img;
        state.activeDemo = null;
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
        setStatus(`Foto caricata: ${file.name} (${img.naturalWidth}×${img.naturalHeight} px).`);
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

  function buildOfflinePackageAndDownload(ordered, svg) {
    const stem = (state.cfg.jobName || "quadro_cyflex").replace(/[^A-Za-z0-9_\-]/g, "_").slice(0, 48) || "quadro_cyflex";
    const parts = window.ZipExport.splitHoles(ordered, stem, state.cfg.splitMode, 380);
    const entries = [];
    const byTool = {};
    for (const h of ordered) {
      const k = `D=${M.fmtNum(h.d, 1)} N="${h.tip}"`;
      byTool[k] = (byTool[k] || 0) + 1;
    }

    for (const p of parts) {
      const xxlText = M.buildFullXxlSingle(p.holes, state.cfg.dx, state.cfg.dy, state.cfg.dz, state.cfg.addPushOff);
      entries.push({ name: p.filename, content: xxlText });
    }
    if (svg) entries.push({ name: `${stem}_scala1a1.svg`, content: svg });
    entries.push({ name: "COMPILA_TUTTI_IN_PGM.bat", content: window.ZipExport.buildCompileBat() });

    const repLines = [
      "=============================================================",
      "  CYFLEXSTIPPLE STUDIO - PACCHETTO WEB SCM CYFLEX F900",
      "=============================================================",
      `Lavoro: ${stem}`,
      `Pannello: DX=${state.cfg.dx.toFixed(2)} x DY=${state.cfg.dy.toFixed(2)} x DZ=${state.cfg.dz.toFixed(2)} mm`,
      `Materiale: ${M.MATERIALS[state.cfg.materialId]?.label || state.cfg.materialId}`,
      `Modalita': ${state.cfg.artMode}`,
      `Fori totali: ${ordered.length}`,
      `Ponte minimo reale: ${state.analysis?.minBridgeMm !== null ? state.analysis.minBridgeMm.toFixed(2) : "-"} mm`,
      `Parti .XXL (max 380 fori/parte => .PGM < 58 KB): ${parts.length}`,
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
    openModal(
      `Pacchetto .ZIP scaricato (${parts.length} file .XXL pronti)`,
      `<div>Stai usando la versione <strong>Web / GitHub Pages</strong> (senza server Python locale).<br>Ho creato e scaricato <strong>${stem}_cyflex_xxl.zip</strong> con tutti i file già divisi sotto il limite Xilog (&le;380 fori per file):</div>
<table class="export-table"><thead><tr><th>File incluso</th><th>Fori</th><th>Stima .PGM</th></tr></thead><tbody>${rows}</tbody></table>
<div style="margin-top:10px;line-height:1.5;">
<strong>Come ottenere i .PGM sul PC della Cyflex (anche XP):</strong><br>
1. Estrai lo ZIP sul PC con Xilog Plus.<br>
2. Doppio click su <code>COMPILA_TUTTI_IN_PGM.bat</code> (chiama <code>WinXiso.exe</code> e crea tutti i <code>.pgm</code>).<br>
<em>Oppure:</em> clicca <strong>Salva JSON</strong> qui e caricalo su un PC dov'è avviato <code>AVVIA_CYFLEX_STIPPLE.bat</code>.
</div>`,
      true
    );
    setStatus(`Scaricato ${stem}_cyflex_xxl.zip (${parts.length} file .XXL + COMPILA_TUTTI_IN_PGM.bat).`);
  }

  async function exportPgm() {
    if (!state.holes.length) return;
    const btn = $("btnExportPgm");
    const defaultBtnText = state.serverAvailable ? "Esporta .PGM + .XXL" : "Scarica Pacchetto .XXL (.ZIP)";
    btn.disabled = true;

    const ordered = E.optimizeDrillOrder(state.holes, state.cfg.drillOrder);
    const svg = M.buildSvg1to1(ordered, state.cfg.dx, state.cfg.dy, state.cfg.dz, {
      materialId: state.cfg.materialId,
      frameMarginMm: state.cfg.frameMarginMm,
      clampKeepoutY: state.cfg.clampKeepoutY,
    });

    if (!state.serverAvailable) {
      buildOfflinePackageAndDownload(ordered, svg);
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
        holes: ordered,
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
        buildOfflinePackageAndDownload(ordered, svg);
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
      buildOfflinePackageAndDownload(ordered, svg);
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
      "diaBias", "diaDitherPct", "minBackWallMm", "blindDepthMm", "blindMinDepthMm",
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

    ["grainDir", "imgFit", "toolMapping", "singleDia", "artMode", "drillOrder", "splitMode"].forEach((id) => {
      $(id).addEventListener("change", () => {
        state.cfg[id] = id === "singleDia" ? Number($(id).value) : $(id).value;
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
    $("btnCenterPhoto").onclick = () => {
      state.cfg.imgOffsetX = 0;
      state.cfg.imgOffsetY = 0;
      state.cfg.imgScalePct = 100;
      state.cfg.imgRotateDeg = 0;
      syncInputsFromCfg();
      scheduleRegen(true);
    };

    // Demo buttons
    document.querySelectorAll("[data-demo]").forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.demo;
        state.activeDemo = key;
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
        document.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("active", b === btn));
        const cv = $("mainCanvas");
        cv.className = `mode-${state.interactMode}`;
        redrawOnly();
      };
    });

    $("btnUndo").onclick = () => {
      if (!state.undoStack.length) return;
      state.holes = state.undoStack.pop();
      refreshStatsAndDraw();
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
      const preview = M.buildXxlPreview(ordered, state.cfg.dx, state.cfg.dy, state.cfg.dz, state.cfg.addPushOff, 220);
      openModal(`Anteprima .XXL (${ordered.length} fori → ${state.analysis.pgmParts} file .PGM)`, preview, false, preview);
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

    // Canvas direct interaction (drag photo, zoom wheel, add/erase holes!)
    bindCanvasInteractions();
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

  function bindCanvasInteractions() {
    const cv = $("mainCanvas");
    let dragging = false;
    let startPt = null;
    let startOffX = 0;
    let startOffY = 0;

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
        state.cfg.imgOffsetX = Math.round(E.clamp(startOffX + (pt.x - startPt.x), -400, 400));
        state.cfg.imgOffsetY = Math.round(E.clamp(startOffY + (pt.y - startPt.y), -400, 400));
        $("imgOffsetX").value = state.cfg.imgOffsetX;
        $("imgOffsetY").value = state.cfg.imgOffsetY;
        updateLabels();
        scheduleRegen(false);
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
