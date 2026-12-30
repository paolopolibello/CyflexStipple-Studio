/**
 * Mappa interattiva realistica della testa foratrice SCM Cyflex F900
 * Coordinate esatte in mm da SPINDLES.CFG + def.tlg (backup 04/03/2014) + foto reale.
 * Orientamento frontale testa (corrisponde alla mappa digitale del pannello macchina / Xilog Plus):
 *   - Sinistra (X = -32 mm): blocco orizzontale T=58 (F=4 ↑) / T=59 (F=5 ↓)
 *   - Braccio verticale (X = 0 mm): T=1..5 (passo 32 mm da Y=0 a Y=128) + T=6 (32, 32)
 *   - Braccio orizzontale (Y = 32 mm): T=7..12 (passo 32 mm da X=64 a X=224)
 *   - Destra (X = 136..191 mm): 2 blocchi orizzontali T=60/61 (Y=0) e T=62/63 (Y=64)
 *   - Alto centro (160, 176.75): lama integrata T=82 (R=60 mm, sp=3.2 mm)
 */
window.CyflexHeadMap = (function () {
  "use strict";

  const FALLBACK_SPINDLES = [
    { index: 1, type: 1, face: 1, offsetX: 0, offsetY: 0, offsetZ: 0, name: "Punta PL D10 L75 F1 ", d: 10, tip: "L", len: 75, usefulLen: 40 },
    { index: 2, type: 1, face: 1, offsetX: 0, offsetY: 32, offsetZ: 0, name: "Punta P D8 L73 F1", d: 8, tip: "P", len: 73, usefulLen: 30 },
    { index: 3, type: 1, face: 1, offsetX: 0, offsetY: 64, offsetZ: 0, name: "Punta P D8 L73 F1", d: 8, tip: "P", len: 73, usefulLen: 30 },
    { index: 4, type: 1, face: 1, offsetX: 0, offsetY: 96, offsetZ: 0, name: "Punta P D8 L73 F1", d: 8, tip: "P", len: 73, usefulLen: 30 },
    { index: 5, type: 1, face: 1, offsetX: 0, offsetY: 128, offsetZ: 0, name: "Punta P D4.5 L74 F1", d: 4.5, tip: "P", len: 74, usefulLen: 30 },
    { index: 6, type: 1, face: 1, offsetX: 32, offsetY: 32, offsetZ: 0, name: "Punta P D8 L73 F1", d: 8, tip: "P", len: 73, usefulLen: 30 },
    { index: 7, type: 1, face: 1, offsetX: 64, offsetY: 32, offsetZ: 0, name: "Punta P D8 L73 F1", d: 8, tip: "P", len: 73, usefulLen: 30 },
    { index: 8, type: 1, face: 1, offsetX: 96, offsetY: 32, offsetZ: 0, name: "Punta P D14 L35 L76", d: 14, tip: "P", len: 74, usefulLen: 35 },
    { index: 9, type: 1, face: 1, offsetX: 128, offsetY: 32, offsetZ: 0, name: "Punta P D6 L74 F1", d: 6, tip: "P", len: 74, usefulLen: 30 },
    { index: 10, type: 1, face: 1, offsetX: 160, offsetY: 32, offsetZ: 0, name: "Punta P D6 L74 F1", d: 6, tip: "P", len: 74, usefulLen: 30 },
    { index: 11, type: 1, face: 1, offsetX: 192, offsetY: 32, offsetZ: 0, name: "Punta P D6 L74 F1", d: 6, tip: "P", len: 74, usefulLen: 30 },
    { index: 12, type: 1, face: 1, offsetX: 224, offsetY: 32, offsetZ: 0, name: "Punta P D6 L74 F1", d: 6, tip: "P", len: 74, usefulLen: 30 },
    { index: 58, type: 1, face: 4, offsetX: -31.8, offsetY: 88.2, offsetZ: -65.75, name: "Punta P D8 L55 F4F5", d: 8, tip: "P", len: 55, usefulLen: 30 },
    { index: 59, type: 1, face: 5, offsetX: -31.9, offsetY: 32.5, offsetZ: -65.8, name: "Punta P D8 L55 F4F5", d: 8, tip: "P", len: 55, usefulLen: 30 },
    { index: 60, type: 1, face: 2, offsetX: 136.1, offsetY: -0.1, offsetZ: -65.97, name: "Punta P D8 L55 F2F3", d: 8, tip: "P", len: 55, usefulLen: 30 },
    { index: 61, type: 1, face: 3, offsetX: 191.2, offsetY: -0.05, offsetZ: -66.1, name: "Punta P D8 L55 F2F3", d: 8, tip: "P", len: 55, usefulLen: 30 },
    { index: 62, type: 1, face: 2, offsetX: 136.1, offsetY: 63.9, offsetZ: -65.97, name: "Punta P D8 L55 F2F3", d: 8, tip: "P", len: 55, usefulLen: 30 },
    { index: 63, type: 1, face: 3, offsetX: 191.2, offsetY: 63.95, offsetZ: -66.1, name: "Punta P D8 L55 F2F3", d: 8, tip: "P", len: 55, usefulLen: 30 },
    { index: 82, type: 3, face: 1, offsetX: 160, offsetY: 176.75, offsetZ: -21.8, name: "Disco integrata", d: 120, tip: "LAMA", len: 12, usefulLen: 12 },
  ];

  const STORAGE_KEY = "cyflex_head_notes_v1";

  function loadNotes() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveNotes(notes) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {}
  }

  function colorForSpindle(sp) {
    if (sp.type === 3) return "#94a3b8";
    if (sp.face !== 1) return "#60a5fa";
    if (sp.d === 10 && sp.tip === "L") return "#38bdf8";
    if (sp.d === 14) return "#f472b6";
    if (sp.d === 8) return "#fbbf24";
    if (sp.d === 6) return "#34d399";
    if (sp.d === 4.5) return "#fb7185";
    return "#cbd5e1";
  }

  function fmtD(d) {
    return Number.isInteger(d) ? String(d) : Number(d).toFixed(1);
  }

  // Transform machine offset (OffsetX, OffsetY) -> SVG coord inside viewBox (-78, -50, 355, 295)
  // Y up in machine => Y down in SVG (flip around 220)
  function toSvg(ox, oy) {
    return { x: ox, y: 205 - oy };
  }

  function buildSchematicSvg(spindles, selectedIdx, notes, holeCountsByTool, flipX) {
    const items = [];
    // Background phenolic dust hood silhouette (approximating the real brown SCM cover)
    items.push(`<rect x="-66" y="-36" width="330" height="270" rx="10" fill="#4b2e22" stroke="#855842" stroke-width="2.2"/>`);
    // Subtle dark cutouts matching photo windows
    items.push(`<rect x="-49" y="88" width="34" height="106" rx="5" fill="#1b1512" stroke="#2c201b" stroke-width="1"/>`);
    items.push(`<rect x="108" y="-26" width="104" height="84" rx="6" fill="#1b1512" stroke="#2c201b" stroke-width="1"/>`);
    items.push(`<rect x="52" y="114" width="194" height="114" rx="7" fill="#1b1512" stroke="#2c201b" stroke-width="1"/>`);

    // 32mm grid guides (faint)
    for (let gx = 0; gx <= 224; gx += 32) {
      items.push(`<line x1="${gx}" y1="62" x2="${gx}" y2="215" stroke="rgba(255,255,255,0.08)" stroke-width="0.6" stroke-dasharray="3 3"/>`);
    }
    for (let gy = 0; gy <= 128; gy += 32) {
      const sy = toSvg(0, gy).y;
      items.push(`<line x1="-15" y1="${sy}" x2="236" y2="${sy}" stroke="rgba(255,255,255,0.08)" stroke-width="0.6" stroke-dasharray="3 3"/>`);
    }

    // Aluminum dual horizontal boring blocks
    // Left vertical block: T=58 (F=4 up) / T=59 (F=5 down)
    const p58 = toSvg(-31.8, 88.2);
    const p59 = toSvg(-31.9, 32.5);
    items.push(`<rect x="-44" y="${(p58.y + p59.y) * 0.5 - 16}" width="24" height="32" rx="3" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>`);
    items.push(`<line x1="-32" y1="${(p58.y + p59.y) * 0.5 - 16}" x2="-32" y2="${p58.y}" stroke="#93c5fd" stroke-width="4.5" stroke-linecap="round"/>`);
    items.push(`<line x1="-32" y1="${(p58.y + p59.y) * 0.5 + 16}" x2="-32" y2="${p59.y}" stroke="#93c5fd" stroke-width="4.5" stroke-linecap="round"/>`);

    // Lower right horizontal block: T=60/61 (Y≈0)
    const p60 = toSvg(136.1, -0.1);
    const p61 = toSvg(191.2, -0.05);
    items.push(`<rect x="148" y="${p60.y - 10}" width="32" height="20" rx="2.5" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>`);
    items.push(`<line x1="148" y1="${p60.y}" x2="${p60.x - 16}" y2="${p60.y}" stroke="#93c5fd" stroke-width="4.5" stroke-linecap="round"/>`);
    items.push(`<line x1="180" y1="${p61.y}" x2="${p61.x + 16}" y2="${p61.y}" stroke="#93c5fd" stroke-width="4.5" stroke-linecap="round"/>`);

    // Upper right horizontal block: T=62/63 (Y≈64)
    const p62 = toSvg(136.1, 63.9);
    const p63 = toSvg(191.2, 63.95);
    items.push(`<rect x="148" y="${p62.y - 10}" width="32" height="20" rx="2.5" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>`);
    items.push(`<line x1="148" y1="${p62.y}" x2="${p62.x - 16}" y2="${p62.y}" stroke="#93c5fd" stroke-width="4.5" stroke-linecap="round"/>`);
    items.push(`<line x1="180" y1="${p63.y}" x2="${p63.x + 16}" y2="${p63.y}" stroke="#93c5fd" stroke-width="4.5" stroke-linecap="round"/>`);

    // Saw blade T=82 (drawn behind label, realistic toothed silhouette)
    const saw = spindles.find((s) => s.type === 3);
    if (saw) {
      const ps = toSvg(saw.offsetX, saw.offsetY);
      const isSel = selectedIdx === saw.index;
      // Draw horizontal blade strip (since it cuts along X, visible edge-on OR stylized disc preview matching photo!)
      const teeth = [];
      for (let i = 0; i < 20; i++) {
        const a0 = (i / 20) * Math.PI * 2;
        const a1 = ((i + 0.5) / 20) * Math.PI * 2;
        teeth.push(`${(ps.x + Math.cos(a0) * 34).toFixed(1)},${(ps.y + Math.sin(a0) * 14).toFixed(1)}`);
        teeth.push(`${(ps.x + Math.cos(a1) * 40).toFixed(1)},${(ps.y + Math.sin(a1) * 17).toFixed(1)}`);
      }
      items.push(
        `<g class="hm-spindle" data-idx="${saw.index}" style="cursor:pointer">` +
          `<polygon points="${teeth.join(" ")}" fill="#64748b" stroke="${isSel ? "#f59e0b" : "#e2e8f0"}" stroke-width="${isSel ? 2.4 : 1.1}"/>` +
          `<rect x="${ps.x - 55}" y="${ps.y - 2.2}" width="110" height="4.4" rx="1" fill="#e2e8f0" fill-opacity="0.72"/>` +
          `<text x="${ps.x}" y="${ps.y + 4}" font-size="10" font-weight="bold" fill="#0f172a" text-anchor="middle">T82 LAMA Ø120</text>` +
          `</g>`
      );
    }

    // All drill spindles (F=1 vertical + F=2..5 horizontal endpoints)
    for (const sp of spindles) {
      if (sp.type === 3) continue;
      const p = toSvg(sp.offsetX, sp.offsetY);
      const col = colorForSpindle(sp);
      const isSel = selectedIdx === sp.index;
      const note = notes[sp.index] || {};
      const rVis = sp.face === 1 ? Math.max(9.5, Math.min(14.5, sp.d * 0.95 + 5)) : 9.5;
      const key = `D${fmtD(sp.d)}_${sp.tip}`;
      const usedCount = sp.face === 1 ? holeCountsByTool[key] || 0 : 0;
      const statusRing =
        note.status === "missing"
          ? "#ef4444"
          : note.status === "ok"
          ? "#22c55e"
          : isSel
          ? "#f59e0b"
          : "#0f172a";
      const lblD = sp.face === 1 ? `Ø${fmtD(sp.d)}${sp.tip}` : `F${sp.face}`;

      const badge =
        note.status === "missing"
          ? `<circle cx="${p.x + rVis - 1}" cy="${p.y - rVis + 1}" r="4.5" fill="#ef4444" stroke="#fff" stroke-width="0.9"/>`
          : note.status === "ok"
          ? `<circle cx="${p.x + rVis - 1}" cy="${p.y - rVis + 1}" r="4.5" fill="#22c55e" stroke="#fff" stroke-width="0.9"/>`
          : "";

      const activeGlow =
        usedCount > 0 && sp.face === 1
          ? `<circle cx="${p.x}" cy="${p.y}" r="${rVis + 3.2}" fill="none" stroke="${col}" stroke-opacity="0.55" stroke-width="1.6" stroke-dasharray="3 2"/>`
          : "";

      items.push(
        `<g class="hm-spindle" data-idx="${sp.index}" style="cursor:pointer">` +
          activeGlow +
          `<circle cx="${p.x}" cy="${p.y}" r="${rVis}" fill="${col}" fill-opacity="${note.status === "missing" ? "0.45" : "0.92"}" stroke="${statusRing}" stroke-width="${isSel ? 3 : 1.8}"/>` +
          `<text x="${p.x}" y="${p.y - 1.5}" font-size="8.2" font-weight="800" fill="#0f172a" text-anchor="middle">T${sp.index}</text>` +
          `<text x="${p.x}" y="${p.y + 6.5}" font-size="6.4" font-weight="700" fill="#0f172a" text-anchor="middle">${lblD}</text>` +
          badge +
          `</g>`
      );
    }

    // Orientation labels (un-mirrored text so it stays readable)
    const transformAttr = flipX ? `transform="translate(198,0) scale(-1,1)"` : "";
    return `<svg id="hmSvg" xmlns="http://www.w3.org/2000/svg" viewBox="-78 -50 355 296" style="width:100%;height:auto;border-radius:8px;background:#0e1217;display:block;">
  <g ${transformAttr}>
    ${items.join("\n    ")}
  </g>
  <text x="-70" y="-39" font-size="8.5" fill="#cbd5e1" font-family="Consolas,monospace">${flipX ? "VISTA SPECCHIATA X (retro pannello)" : "VISTA FRONTALE TESTA = XILOG PLUS"} | Passo 32 mm</text>
  <text x="-70" y="241" font-size="7.5" fill="#94a3b8" font-family="Consolas,monospace">Blu=Ø10 L | Rosa=Ø14 P | Ambra=Ø8 P | Verde=Ø6 P | Corallo=Ø4.5 P | Azzurro=Orizz. F2..F5 Ø8 P</text>
</svg>`;
  }

  function open(opts) {
    const machine = opts.machine || {};
    const spindles = Array.isArray(machine.spindles) && machine.spindles.length ? machine.spindles : FALLBACK_SPINDLES;
    const holeCountsByTool = opts.holeCountsByTool || {};
    let selectedIdx = 1;
    let viewMode = "side"; // side | overlay | schema
    let overlayAlpha = 50;
    let flipX = false;
    const notes = loadNotes();

    const modal = document.getElementById("headMapModal");
    const body = document.getElementById("headMapBody");

    function render() {
      const sel = spindles.find((s) => s.index === selectedIdx) || spindles[0];
      const n = notes[sel.index] || { status: "", text: "" };
      const key = `D${fmtD(sel.d)}_${sel.tip}`;
      const used = sel.face === 1 && sel.type === 1 ? holeCountsByTool[key] || 0 : 0;

      const svgHtml = buildSchematicSvg(spindles, selectedIdx, notes, holeCountsByTool, flipX);
      let visualHtml = "";
      if (viewMode === "side") {
        visualHtml = `<div class="hm-grid">
          <div class="hm-pane">
            <div class="hm-pane-lbl">Schema esatto SPINDLES.CFG + def.tlg (clicca un mandrino)</div>
            ${svgHtml}
          </div>
          <div class="hm-pane">
            <div class="hm-pane-lbl">Foto reale della tua Cyflex F900 (orientamento pannello/Xilog)</div>
            <img src="assets/testa_cyflex_reale.jpg" alt="Testa foratrice Cyflex F900 reale" style="width:100%;height:auto;border-radius:8px;display:block;${flipX ? "transform:scaleX(-1);" : ""}" />
          </div>
        </div>`;
      } else if (viewMode === "overlay") {
        visualHtml = `<div class="hm-overlay-wrap">
          <img src="assets/testa_cyflex_reale.jpg" alt="Foto testa" style="width:100%;height:auto;border-radius:8px;display:block;opacity:${(overlayAlpha / 100).toFixed(2)};${flipX ? "transform:scaleX(-1);" : ""}" />
          <div class="hm-overlay-svg">${svgHtml.replace('background:#0e1217;', 'background:transparent;')}</div>
        </div>
        <div class="note" style="margin-top:6px;">Nota: la foto ha leggera prospettiva grandangolare; usa la vista <strong>Affiancati</strong> per confrontare i singoli fori con precisione.</div>`;
      } else {
        visualHtml = `<div class="hm-pane">${svgHtml}</div>`;
      }

      const statusTxt = sel.type === 3
        ? `Lama integrata • R=60 mm (Ø120) • spessore 3.2 mm • corona max 12 mm`
        : `Ø${fmtD(sel.d)} mm • ${sel.tip === "L" ? 'Lancia N="L" (passante)' : 'Piatta N="P"'} • L=${sel.len} / UL=${sel.usefulLen} mm`;

      body.innerHTML = `
        <div class="hm-toolbar">
          <div class="toolbar-group">
            <button class="btn sm ${viewMode === "side" ? "active" : ""}" data-hmview="side" type="button">Affiancati (Schema + Foto)</button>
            <button class="btn sm ${viewMode === "schema" ? "active" : ""}" data-hmview="schema" type="button">Solo Schema</button>
            <button class="btn sm ${viewMode === "overlay" ? "active" : ""}" data-hmview="overlay" type="button">Sovrapposti</button>
          </div>
          <div class="toolbar-group">
            ${viewMode === "overlay" ? `<label style="font-size:11px;display:flex;align-items:center;gap:5px;color:#cbd5e1;">Foto <input id="hmAlpha" type="range" min="10" max="100" value="${overlayAlpha}" style="width:90px;"/></label>` : ""}
            <button id="hmFlipX" class="btn sm ${flipX ? "active" : ""}" type="button">Specchia X</button>
            <button id="hmCopyNotes" class="btn sm" type="button">Copia Report</button>
          </div>
        </div>
        ${visualHtml}
        <div class="hm-detail">
          <div class="hm-detail-main">
            <div>
              <strong style="font-size:14px;color:${colorForSpindle(sel)}">Mandrino T=${sel.index}</strong>
              <span class="hm-face">F=${sel.face}</span>
              ${used > 0 ? `<span class="hm-used">${used} fori nel quadro attuale</span>` : ""}
            </div>
            <div style="font-size:12px;color:#e2e8f0;margin-top:3px;">${sel.name}</div>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">${statusTxt}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;font-family:Consolas,monospace;">SPINDLES.CFG Offset: X=${sel.offsetX} mm • Y=${sel.offsetY} mm • Z=${sel.offsetZ} mm</div>
          </div>
          <div class="hm-detail-notes">
            <label style="font-size:11px;color:#94a3b8;">Stato reale in macchina (salvato nel browser):</label>
            <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap;">
              <select id="hmNoteStatus" style="width:auto;">
                <option value="" ${n.status === "" ? "selected" : ""}>Da verificare</option>
                <option value="ok" ${n.status === "ok" ? "selected" : ""}>OK (corrisponde)</option>
                <option value="missing" ${n.status === "missing" ? "selected" : ""}>Diversa / Mancante</option>
              </select>
              <input id="hmNoteText" type="text" value="${(n.text || "").replace(/"/g, "&quot;")}" placeholder="Es. Vuoto / Montata Ø5 P" style="flex:1 1 140px;min-width:0;"/>
            </div>
          </div>
        </div>
        <div class="note warn" style="margin-top:8px;">
          <strong>Suggerimento verifica (def.tlg datato 04/03/2014):</strong> controlla soprattutto <strong>T=8</strong> (attesa <code>Ø14 P</code>), <strong>T=1</strong> (attesa <code>Ø10 L</code>) e <strong>T=5</strong> (attesa <code>Ø4.5 P</code>) col test <code>TEST_PUNTE_CYFLEX/01_SCALA_COMPLETA_14_a_4_5.pgm</code> e annota qui sopra se una punta è diversa o mancante.
        </div>`;

      // Bind SVG clicks
      body.querySelectorAll(".hm-spindle").forEach((el) => {
        el.onclick = () => {
          selectedIdx = Number(el.dataset.idx);
          render();
        };
      });
      body.querySelectorAll("[data-hmview]").forEach((btn) => {
        btn.onclick = () => {
          viewMode = btn.dataset.hmview;
          render();
        };
      });
      const alphaEl = body.querySelector("#hmAlpha");
      if (alphaEl) {
        alphaEl.oninput = () => {
          overlayAlpha = Number(alphaEl.value);
          const img = body.querySelector(".hm-overlay-wrap img");
          if (img) img.style.opacity = (overlayAlpha / 100).toFixed(2);
        };
      }
      body.querySelector("#hmFlipX").onclick = () => {
        flipX = !flipX;
        render();
      };
      body.querySelector("#hmNoteStatus").onchange = (e) => {
        notes[sel.index] = { status: e.target.value, text: body.querySelector("#hmNoteText").value };
        saveNotes(notes);
        render();
      };
      body.querySelector("#hmNoteText").oninput = (e) => {
        notes[sel.index] = { status: body.querySelector("#hmNoteStatus").value, text: e.target.value };
        saveNotes(notes);
      };
      body.querySelector("#hmCopyNotes").onclick = () => {
        const lines = ["REPORT MANDRINI CYFLEX F900:"];
        for (const sp of spindles) {
          const nt = notes[sp.index];
          const st = nt?.status ? `[${nt.status.toUpperCase()}]` : "[?]";
          const tx = nt?.text ? ` -> ${nt.text}` : "";
          lines.push(`  T=${String(sp.index).padStart(2, " ")} F=${sp.face} def.tlg=${sp.type === 3 ? "LAMA" : `D${fmtD(sp.d)}${sp.tip}`} ${st}${tx}`);
        }
        navigator.clipboard?.writeText(lines.join("\n"));
        const btn = body.querySelector("#hmCopyNotes");
        btn.textContent = "Copiato!";
        setTimeout(() => (btn.textContent = "Copia Report"), 1200);
      };
    }

    render();
    modal.classList.add("open");
  }

  return { open, FALLBACK_SPINDLES };
})();
