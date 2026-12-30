/**
 * Configurazione reale SCM Cyflex F900 (def.tlg + SPINDLES.CFG + Tools.cfg),
 * preset materiali con limiti ponte anti-rottura, formattatore .XXL e .SVG 1:1.
 */
window.CyflexMachine = (function () {
  "use strict";

  const VERIFIED_FALLBACK = {
    source: "fallback_verified",
    defTlgFound: false,
    winxisoFound: false,
    maxY: 923.0,
    minYClamp: 0.0,
    clampParkingY: 125.0,
    clampWidthX: 153.0,
    clampDepthY: 64.0,
    clampOffsetX: 498.5,
    supportWidthY: 80.0,
    hasElectrospindle: false,
    verticalTools: [
      { d: 4.5, tip: "P", len: 74, usefulLen: 30, spindles: [5], name: "Punta P D4.5 L74 F1" },
      { d: 6.0, tip: "P", len: 74, usefulLen: 30, spindles: [9, 10, 11, 12], name: "Punta P D6 L74 F1" },
      { d: 8.0, tip: "P", len: 73, usefulLen: 30, spindles: [2, 3, 4, 6, 7], name: "Punta P D8 L73 F1" },
      { d: 10.0, tip: "L", len: 75, usefulLen: 40, spindles: [1], name: "Punta PL D10 L75 F1 " },
      { d: 14.0, tip: "P", len: 74, usefulLen: 35, spindles: [8], name: "Punta P D14 L35 L76" },
    ],
    sawBlade: { index: 82, radius: 60, thickness: 3.2, maxDepth: 12, name: "Disco integrata" },
  };

  // Preset materiali reali da falegnameria (valori ponte consigliati in mm)
  const MATERIALS = {
    betulla: {
      id: "betulla",
      label: "Multistrato Betulla",
      base: "#dfc399",
      grain: "#c5a06e",
      holeTint: "#3a2513",
      grainDefault: "x",
      grainFactorBlind: 1.0,
      grainFactorThrough: 1.05,
      minBridgeBlind: 3.0,
      minBridgeThrough: 4.5,
      maxSafePorosity: 34,
      minBackWall: 3.5,
      heatFactor: 1.0,
      maxConsecSingleBit: 140,
      coolPauseSec: 60,
      note: "Ottimo per quadri a fori: strati incrociati, tiene bene ponti da 3 mm (cieco) / 4.5 mm (passante).",
    },
    mdf_chiaro: {
      id: "mdf_chiaro",
      label: "MDF Grezzo",
      base: "#c8a982",
      grain: "#bc9b74",
      holeTint: "#2d1f14",
      grainDefault: "none",
      grainFactorBlind: 1.0,
      grainFactorThrough: 1.0,
      minBridgeBlind: 3.5,
      minBridgeThrough: 5.0,
      maxSafePorosity: 30,
      minBackWall: 4.0,
      heatFactor: 1.35,
      maxConsecSingleBit: 100,
      coolPauseSec: 90,
      note: "Isotropo (senza vena): ottima resa ombre, ma sbava se forato troppo vicino con ponti sotto 3.5 mm.",
    },
    mdf_nero: {
      id: "mdf_nero",
      label: "MDF Nero / Impiallacciato",
      base: "#f0ede6",
      grain: "#e3dfd6",
      holeTint: "#161618",
      grainDefault: "none",
      grainFactorBlind: 1.0,
      grainFactorThrough: 1.0,
      minBridgeBlind: 3.5,
      minBridgeThrough: 5.0,
      maxSafePorosity: 30,
      minBackWall: 4.0,
      heatFactor: 1.35,
      maxConsecSingleBit: 100,
      coolPauseSec: 90,
      note: "Contrasto massimo (rivestimento chiaro su anima nera Valchromat / MDF tinto in massa).",
    },
    rovere: {
      id: "rovere",
      label: "Rovere Massello",
      base: "#ba9060",
      grain: "#8f653b",
      holeTint: "#29180b",
      grainDefault: "x",
      grainFactorBlind: 1.35,
      grainFactorThrough: 1.55,
      minBridgeBlind: 4.0,
      minBridgeThrough: 6.0,
      maxSafePorosity: 26,
      minBackWall: 4.5,
      heatFactor: 1.4,
      maxConsecSingleBit: 95,
      coolPauseSec: 90,
      note: "Legno massello: usa protezione anisotropa lungo vena per evitare fessurazioni tra fori allineati!",
    },
    abete: {
      id: "abete",
      label: "Abete / Pino Massello",
      base: "#e6cd9f",
      grain: "#c79e65",
      holeTint: "#3c2712",
      grainDefault: "x",
      grainFactorBlind: 1.45,
      grainFactorThrough: 1.7,
      minBridgeBlind: 4.5,
      minBridgeThrough: 6.5,
      maxSafePorosity: 24,
      minBackWall: 4.5,
      heatFactor: 0.85,
      maxConsecSingleBit: 160,
      coolPauseSec: 45,
      note: "Legno tenero fibroso: ponti abbondanti soprattutto lungo vena per evitare strappi in foratura.",
    },
    noce: {
      id: "noce",
      label: "Noce Nazionale",
      base: "#8b6243",
      grain: "#5e3e27",
      holeTint: "#180f08",
      grainDefault: "x",
      grainFactorBlind: 1.3,
      grainFactorThrough: 1.5,
      minBridgeBlind: 4.0,
      minBridgeThrough: 5.5,
      maxSafePorosity: 26,
      minBackWall: 4.5,
      heatFactor: 1.35,
      maxConsecSingleBit: 100,
      coolPauseSec: 90,
      note: "Elegante contrasto scuro; proteggere i ponti lungo vena.",
    },
    nobilitato_bianco: {
      id: "nobilitato_bianco",
      label: "Nobilitato Bianco / Truciolare",
      base: "#f2f1ec",
      grain: "#ebe9e2",
      holeTint: "#4a3c2f",
      grainDefault: "none",
      grainFactorBlind: 1.0,
      grainFactorThrough: 1.0,
      minBridgeBlind: 4.5,
      minBridgeThrough: 6.5,
      maxSafePorosity: 25,
      minBackWall: 4.5,
      heatFactor: 1.3,
      maxConsecSingleBit: 100,
      coolPauseSec: 75,
      note: "Truciolare fragile: richiede ponti piu' larghi per non scheggiare la melammina tra i fori.",
    },
  };

  function fmtNum(v, dec = 2) {
    const s = Number(v).toFixed(dec);
    return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
  }

  function makeHeader(dx, dy, dz) {
    return `H DX=${Number(dx).toFixed(2)} DY=${Number(dy).toFixed(2)} DZ=${Number(dz).toFixed(2)} -B C=0 V70 T=1073741824 R=1 *MM /"def.tlg"`;
  }

  function mirrorModeFlags(mode) {
    if (mode === "mirror_x") return { mx: true, my: false, label: "Specchia X (DX-X)" };
    if (mode === "mirror_y") return { mx: false, my: true, label: "Specchia Y (DY-Y)" };
    if (mode === "mirror_xy") return { mx: true, my: true, label: "Specchia X+Y (180°, -B)" };
    return { mx: false, my: false, label: "Normale (X, Y)" };
  }

  function transformHolesForExport(holes, dx, dy, mode = "norm") {
    const { mx, my } = mirrorModeFlags(mode);
    if (!mx && !my) return holes.map((h) => ({ ...h }));
    return holes.map((h) => ({
      ...h,
      x: Number((mx ? dx - h.x : h.x).toFixed(2)),
      y: Number((my ? dy - h.y : h.y).toFixed(2)),
    }));
  }

  function formatXBO(h) {
    const dStr = fmtNum(h.d, 1);
    const tip = String(h.tip || "P").toUpperCase();
    return `XBO X=${Number(h.x).toFixed(2)} Y=${Number(h.y).toFixed(2)} Z=${Number(h.z).toFixed(2)} D=${dStr} R=1# x=0 y=0 N="${tip}" F=1 K=0 P=0`;
  }

  function buildXxlPreview(holes, dx, dy, dz, addPushOff, maxLines = 180, mirrorMode = "norm") {
    const mInfo = mirrorModeFlags(mirrorMode);
    const lines = [
      makeHeader(dx, dy, dz),
      `; CyflexStipple Studio - Anteprima codice reale SCM Cyflex F900`,
      `; Orientamento export: ${mInfo.label}`,
      `; Fori totali: ${holes.length} (suddivisione auto <= 380 fori per .PGM < 58 KB)`,
    ];
    if (addPushOff && dx > 1500) {
      lines.push("PUSH_OFF");
    }
    const slice = holes.slice(0, maxLines);
    for (const h of slice) {
      lines.push(formatXBO(h));
    }
    if (holes.length > maxLines) {
      lines.push(`; ... altri ${holes.length - maxLines} fori omessi in anteprima (esportati integralmente nei file .XXL/.PGM)`);
    }
    return lines.join("\r\n") + "\r\n";
  }

  function buildFullXxlSingle(holes, dx, dy, dz, addPushOff, mirrorMode = "norm") {
    const mInfo = mirrorModeFlags(mirrorMode);
    const lines = [
      makeHeader(dx, dy, dz),
      `; CyflexStipple Studio - SCM Cyflex F900 (completo)`,
      `; Orientamento export: ${mInfo.label}`,
      `; Fori totali: ${holes.length} | DX=${dx.toFixed(2)} DY=${dy.toFixed(2)} DZ=${dz.toFixed(2)} mm`,
    ];
    if (addPushOff && dx > 1500) {
      lines.push("PUSH_OFF");
    }
    for (const h of holes) {
      lines.push(formatXBO(h));
    }
    return lines.join("\r\n") + "\r\n";
  }

  function buildSvg1to1(holes, dx, dy, dz, opts = {}) {
    const mat = MATERIALS[opts.materialId] || MATERIALS.betulla;
    const frame = opts.frameMarginMm || 0;
    const clampY = opts.clampKeepoutY || 0;
    const circles = holes
      .map((h) => {
        const cy = (dy - h.y).toFixed(2);
        const r = (h.d * 0.5).toFixed(2);
        const col = h.tip === "L" ? "#0f172a" : "#1f1510";
        return `<circle cx="${h.x.toFixed(2)}" cy="${cy}" r="${r}" fill="${col}"/>`;
      })
      .join("\n  ");

    const guides = [];
    if (frame > 0) {
      guides.push(
        `<rect x="${frame}" y="${frame}" width="${Math.max(0, dx - 2 * frame)}" height="${Math.max(0, dy - 2 * frame)}" fill="none" stroke="#94a3b8" stroke-width="0.6" stroke-dasharray="4 4"/>`
      );
    }
    if (clampY > 0) {
      guides.push(
        `<rect x="0" y="${(dy - clampY).toFixed(2)}" width="${dx}" height="${clampY}" fill="#ef4444" fill-opacity="0.08" stroke="#dc2626" stroke-width="0.6" stroke-dasharray="3 3"/>`
      );
    }

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${dx}mm" height="${dy}mm" viewBox="0 0 ${dx} ${dy}">
  <title>CyflexStipple Studio - ${dx}x${dy}x${dz}mm (${holes.length} fori)</title>
  <rect x="0" y="0" width="${dx}" height="${dy}" fill="${mat.base}" stroke="#334155" stroke-width="1"/>
  ${guides.join("\n  ")}
  ${circles}
</svg>
`;
  }

  async function fetchLiveConfig() {
    try {
      const res = await fetch("/api/machine", { cache: "no-store" });
      if (!res.ok) return structuredClone(VERIFIED_FALLBACK);
      return await res.json();
    } catch {
      return structuredClone(VERIFIED_FALLBACK);
    }
  }

  return {
    VERIFIED_FALLBACK,
    MATERIALS,
    fmtNum,
    makeHeader,
    mirrorModeFlags,
    transformHolesForExport,
    formatXBO,
    buildXxlPreview,
    buildFullXxlSingle,
    buildSvg1to1,
    fetchLiveConfig,
  };
})();
