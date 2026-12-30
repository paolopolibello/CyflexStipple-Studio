"""CyflexStipple Studio - Server locale, verifica live def.tlg e compilatore .XXL -> .PGM (WinXiso).

Avvio: python server.py [porta]   (default: 8772)
Zero dipendenze esterne: solo libreria standard Python 3.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
EXPORT_DIR = BASE_DIR / "export"

SCM_ROOT = Path(r"C:\Scm Group\Xilog Plus")
WINXISO_PATH = SCM_ROOT / "Bin" / "WinXiso.exe"
DEF_TLG_PATH = SCM_ROOT / "Job" / "def.tlg"
SPINDLES_CFG_PATH = SCM_ROOT / "Cfg" / "SPINDLES.CFG"
TOOLS_CFG_PATH = SCM_ROOT / "Cfg" / "Tools.cfg"
TESTE_CFG_PATH = SCM_ROOT / "Cfg" / "Plc" / "teste.cfg"
CYFLEX_CFG_PATH = SCM_ROOT / "Cfg" / "Plc" / "cyflex.cfg"
PINZE_CFG_PATH = SCM_ROOT / "Cfg" / "Plc" / "pinze.cfg"

# Soglia sicura sotto il limite binario XILK=64KB (65536 B) di Xilog Plus.
# Misurato con WinXiso.exe: ~138 B per istruzione XBO + ~400 B header => 380 XBO ~ 53 KB.
MAX_PGM_BYTES = 58_000
DEFAULT_CHUNK_LINES = 380

# Snapshot reale verificato su C:\Scm Group\Xilog Plus (usato come fallback se i file SCM mancano)
FALLBACK_MACHINE = {
    "source": "fallback_verified",
    "defTlgFound": False,
    "winxisoFound": False,
    "maxY": 923.0,
    "minYClamp": 0.0,
    "clampParkingY": 125.0,
    "clampWidthX": 153.0,
    "clampDepthY": 64.0,
    "clampOffsetX": 498.5,
    "supportWidthY": 80.0,
    "hasElectrospindle": False,
    "verticalTools": [
        {"d": 4.5, "tip": "P", "len": 74.0, "usefulLen": 30.0, "spindles": [5], "name": "Punta P D4.5 L74 F1"},
        {"d": 6.0, "tip": "P", "len": 74.0, "usefulLen": 30.0, "spindles": [9, 10, 11, 12], "name": "Punta P D6 L74 F1"},
        {"d": 8.0, "tip": "P", "len": 73.0, "usefulLen": 30.0, "spindles": [2, 3, 4, 6, 7], "name": "Punta P D8 L73 F1"},
        {"d": 10.0, "tip": "L", "len": 75.0, "usefulLen": 40.0, "spindles": [1], "name": "Punta PL D10 L75 F1 "},
        {"d": 14.0, "tip": "P", "len": 74.0, "usefulLen": 35.0, "spindles": [8], "name": "Punta P D14 L35 L76"},
    ],
    "horizontalTools": [
        {"d": 8.0, "tip": "P", "len": 55.0, "usefulLen": 30.0, "faces": [2, 3], "spindles": [60, 62, 61, 63], "name": "Punta P D8 L55 F2F3"},
        {"d": 8.0, "tip": "P", "len": 55.0, "usefulLen": 30.0, "faces": [4, 5], "spindles": [58, 59], "name": "Punta P D8 L55 F4F5"},
    ],
    "sawBlade": {"index": 82, "radius": 60.0, "thickness": 3.2, "maxDepth": 12.0, "name": "Disco integrata"},
}


def _read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def _attr(line: str, name: str, default: str = "") -> str:
    m = re.search(rf'\b{re.escape(name)}="([^"]*)"', line)
    return m.group(1) if m else default


def _attr_float(line: str, name: str, default: float = 0.0) -> float:
    raw = _attr(line, name, "")
    if not raw:
        return default
    try:
        return float(raw.replace(",", "."))
    except ValueError:
        return default


def load_real_machine_config() -> dict[str, Any]:
    """Legge live def.tlg, SPINDLES.CFG, Tools.cfg e file PLC reali dalla macchina."""
    cfg = json.loads(json.dumps(FALLBACK_MACHINE))
    cfg["winxisoFound"] = WINXISO_PATH.exists()

    if not (DEF_TLG_PATH.exists() and SPINDLES_CFG_PATH.exists() and TOOLS_CFG_PATH.exists()):
        return cfg

    try:
        # 1. Catalogo utensili da Tools.cfg (usa regex perche' XML SCM contiene nomi attributo '-- ...:=')
        tools_catalog: dict[str, dict[str, Any]] = {}
        cur_table = ""
        for line in _read_text(TOOLS_CFG_PATH).splitlines():
            mt = re.search(r'<Table Name="([^"]+)"', line)
            if mt:
                cur_table = mt.group(1)
            if "<Record " not in line:
                continue
            tname = _attr(line, "ToolName")
            if not tname:
                continue
            if cur_table == "P":
                sub = _attr(line, "shSubType", "2")
                # shSubType: 1 = Lancia (L), 2 = Piatta (P)
                tip = "L" if sub == "1" else "P"
                tools_catalog[tname] = {
                    "table": "P",
                    "d": round(_attr_float(line, "fDiaSpindle"), 3),
                    "len": round(_attr_float(line, "fLenSpindle"), 2),
                    "usefulLen": round(_attr_float(line, "fULenSpindle"), 2),
                    "tip": tip,
                    "name": tname,
                }
            elif cur_table == "D":
                tools_catalog[tname] = {
                    "table": "D",
                    "radius": round(_attr_float(line, "fRaggioDisco"), 2),
                    "thickness": round(_attr_float(line, "fSpessoreLama"), 2),
                    "maxDepth": round(_attr_float(line, "fCoronaUtile"), 2),
                    "name": tname,
                }

        # 2. Mandrini attivi da SPINDLES.CFG
        active_spindles: dict[int, dict[str, Any]] = {}
        has_electro = False
        for line in _read_text(SPINDLES_CFG_PATH).splitlines():
            if "<Record " not in line:
                continue
            idx_s = _attr(line, "Index")
            if not idx_s:
                continue
            idx = int(idx_s)
            stype = int(_attr_float(line, "Type", 0))
            if stype == 2:
                has_electro = True
            if stype != 0:
                active_spindles[idx] = {
                    "index": idx,
                    "type": stype,
                    "face": int(_attr_float(line, "FaceToWork", 0)),
                    "offsetX": round(_attr_float(line, "OffsetX"), 2),
                    "offsetY": round(_attr_float(line, "OffsetY"), 2),
                    "offsetZ": round(_attr_float(line, "OffsetZ"), 2),
                }

        # 3. Assegnazioni reali da def.tlg (prima tabella ToolsFix)
        root = ET.fromstring(_read_text(DEF_TLG_PATH))
        first_table = root.find("Table")
        vert_map: dict[tuple[float, str], dict[str, Any]] = {}
        horiz_map: dict[tuple[float, str, tuple[int, ...]], dict[str, Any]] = {}
        spindles_detail: list[dict[str, Any]] = []
        saw = cfg["sawBlade"]

        if first_table is not None:
            for rec in first_table.findall("Record"):
                idx = int(rec.attrib.get("Index", "0"))
                tname = rec.attrib.get("ToolName", "")
                if not tname or idx not in active_spindles:
                    continue
                sp = active_spindles[idx]
                tinfo = tools_catalog.get(tname)
                if not tinfo:
                    continue
                if sp["type"] == 1 and tinfo["table"] == "P":
                    spindles_detail.append(
                        {
                            "index": idx,
                            "type": 1,
                            "face": sp["face"],
                            "offsetX": sp["offsetX"],
                            "offsetY": sp["offsetY"],
                            "offsetZ": sp["offsetZ"],
                            "name": tname,
                            "d": tinfo["d"],
                            "tip": tinfo["tip"],
                            "len": tinfo["len"],
                            "usefulLen": tinfo["usefulLen"],
                        }
                    )
                    if sp["face"] == 1:
                        key = (tinfo["d"], tinfo["tip"])
                        if key not in vert_map:
                            vert_map[key] = {
                                "d": tinfo["d"],
                                "tip": tinfo["tip"],
                                "len": tinfo["len"],
                                "usefulLen": tinfo["usefulLen"],
                                "spindles": [],
                                "name": tname,
                            }
                        vert_map[key]["spindles"].append(idx)
                    elif sp["face"] in (2, 3, 4, 5):
                        fgrp = (2, 3) if sp["face"] in (2, 3) else (4, 5)
                        key = (tinfo["d"], tinfo["tip"], fgrp)
                        if key not in horiz_map:
                            horiz_map[key] = {
                                "d": tinfo["d"],
                                "tip": tinfo["tip"],
                                "len": tinfo["len"],
                                "usefulLen": tinfo["usefulLen"],
                                "faces": list(fgrp),
                                "spindles": [],
                                "name": tname,
                            }
                        horiz_map[key]["spindles"].append(idx)
                elif sp["type"] == 3 and tinfo["table"] == "D":
                    saw = {
                        "index": idx,
                        "radius": tinfo["radius"],
                        "thickness": tinfo["thickness"],
                        "maxDepth": tinfo["maxDepth"],
                        "name": tname,
                    }
                    spindles_detail.append(
                        {
                            "index": idx,
                            "type": 3,
                            "face": sp["face"],
                            "offsetX": sp["offsetX"],
                            "offsetY": sp["offsetY"],
                            "offsetZ": sp["offsetZ"],
                            "name": tname,
                            "d": round(tinfo["radius"] * 2.0, 2),
                            "tip": "LAMA",
                            "len": tinfo["maxDepth"],
                            "usefulLen": tinfo["maxDepth"],
                        }
                    )

        # 4. Limiti reali PLC (se disponibili)
        if TESTE_CFG_PATH.exists():
            txt = _read_text(TESTE_CFG_PATH)
            v = _attr_float(txt, "LimY+", cfg["maxY"])
            if v > 100:
                cfg["maxY"] = round(v, 2)
        if CYFLEX_CFG_PATH.exists():
            txt = _read_text(CYFLEX_CFG_PATH)
            cfg["clampParkingY"] = round(_attr_float(txt, "Quota_parcheggio_asse_Y", 125.0), 2)
            cfg["supportWidthY"] = round(_attr_float(txt, "Ingombro_pianetti", 80.0), 2)
        if PINZE_CFG_PATH.exists():
            txt = _read_text(PINZE_CFG_PATH)
            cfg["clampWidthX"] = round(_attr_float(txt, "DimX", 153.0), 2)
            y1 = _attr_float(txt, "DimY1", 32.0)
            y2 = _attr_float(txt, "DimY2", 32.0)
            cfg["clampDepthY"] = round(y1 + y2, 2)
            cfg["clampOffsetX"] = round(_attr_float(txt, "dOffsetsx", 498.5), 2)

        vert_list = sorted(vert_map.values(), key=lambda t: (t["d"], t["tip"]))
        horiz_list = sorted(horiz_map.values(), key=lambda t: (t["faces"][0], t["d"]))

        cfg.update(
            {
                "source": "live_scm_cfg",
                "defTlgFound": True,
                "hasElectrospindle": has_electro,
                "verticalTools": vert_list or cfg["verticalTools"],
                "horizontalTools": horiz_list or cfg["horizontalTools"],
                "sawBlade": saw,
                "spindles": sorted(spindles_detail, key=lambda x: x["index"]),
                "defTlgPath": str(DEF_TLG_PATH),
                "winxisoPath": str(WINXISO_PATH),
            }
        )
    except Exception as exc:
        cfg["parseError"] = str(exc)

    return cfg


def safe_stem(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_\-]", "_", name or "stipple_cyflex").strip("_")
    return cleaned[:48] or "stipple_cyflex"


def fmt_num(v: float, dec: int = 2) -> str:
    s = f"{v:.{dec}f}"
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s or "0"


def validate_holes(
    holes: list[dict[str, Any]],
    dx: float,
    dy: float,
    dz: float,
    machine: dict[str, Any],
    min_bridge_mm: float,
    clamp_keepout_y: float,
    frame_margin_mm: float,
) -> dict[str, Any]:
    """Verifica rigida lato server contro def.tlg reale, limiti assi e ponti di legno."""
    errors: list[str] = []
    warnings: list[str] = []

    if dx <= 0 or dy <= 0 or dz <= 0:
        errors.append(f"Dimensioni pannello non valide: {dx} x {dy} x {dz} mm.")
    if dy > machine["maxY"]:
        errors.append(
            f"DY={dy:.1f} mm supera il limite reale asse Y della Cyflex F900 ({machine['maxY']:.1f} mm)!"
        )
    if dz < 4.0:
        errors.append(f"Spessore DZ={dz:.1f} mm troppo sottile per la foratura CNC.")

    tool_lookup = {(round(float(t["d"]), 3), str(t["tip"]).upper()): t for t in machine["verticalTools"]}
    valid_ds = sorted({t["d"] for t in machine["verticalTools"]})

    # Verifica ogni foro
    bad_tools: dict[str, int] = {}
    out_of_bounds = 0
    in_clamp = 0
    in_frame = 0
    depth_over_ul = 0
    through_flat_tip = 0

    for i, h in enumerate(holes):
        x = float(h["x"])
        y = float(h["y"])
        z = float(h["z"])
        d = round(float(h["d"]), 3)
        tip = str(h.get("tip", "P")).upper()
        t = tool_lookup.get((d, tip))
        if t is None:
            key = f'D={fmt_num(d)} N="{tip}"'
            bad_tools[key] = bad_tools.get(key, 0) + 1
            continue
        if x < d * 0.5 or x > dx - d * 0.5 or y < d * 0.5 or y > dy - d * 0.5:
            out_of_bounds += 1
        elif x - d * 0.5 < frame_margin_mm - 0.1 or x + d * 0.5 > dx - frame_margin_mm + 0.1 or y - d * 0.5 < frame_margin_mm - 0.1 or y + d * 0.5 > dy - frame_margin_mm + 0.1:
            in_frame += 1
        if clamp_keepout_y > 0 and y - d * 0.5 < clamp_keepout_y - 0.05:
            in_clamp += 1
        if z <= 0.1:
            errors.append(f"Foro #{i + 1}: profondita' Z={z:.2f} mm non valida.")
        if z > t["usefulLen"]:
            depth_over_ul += 1
        if z > dz and tip == "P":
            through_flat_tip += 1

    if bad_tools:
        detail = ", ".join(f"{k} ({cnt}x)" for k, cnt in bad_tools.items())
        avail = ", ".join(f'D={fmt_num(t["d"])} N="{t["tip"]}"' for t in machine["verticalTools"])
        errors.append(f"Utensili NON montati in def.tlg: {detail}. Disponibili su F=1: {avail}.")
    if out_of_bounds:
        errors.append(f"{out_of_bounds} fori escono dai bordi fisici del pannello (DX={dx:.1f} x DY={dy:.1f}).")
    if in_clamp:
        errors.append(f"{in_clamp} fori invadono la zona di sicurezza pinza (Y < {clamp_keepout_y:.1f} mm).")
    if depth_over_ul:
        errors.append(f"{depth_over_ul} fori superano la lunghezza utile (UL) della punta montata.")
    if in_frame:
        warnings.append(f"{in_frame} fori sono dentro la cornice perimetrale di {frame_margin_mm:.1f} mm (controllare rigidita' bordo).")
    if through_flat_tip:
        warnings.append(
            f"{through_flat_tip} fori passanti usano punte piatte N=\"P\" (in def.tlg solo D=10 e' lancia N=\"L\"): attenzione a possibili scheggiature in uscita sul retro!"
        )
    if dx > 1500:
        warnings.append(f"Pannello lungo (DX={dx:.1f} mm > 1500 mm): valutare uso macro PUSH_OFF / supporto rulliera.")

    # Calcolo esatto del ponte minimo tramite spatial hash (O(N))
    max_d = max((float(h["d"]) for h in holes), default=14.0)
    cell_size = max(12.0, max_d + max(min_bridge_mm, 8.0) + 2.0)
    grid: dict[tuple[int, int], list[int]] = {}
    min_bridge = math.inf
    min_pair = None
    violating_pairs = 0
    overlap_pairs = 0

    for i, h in enumerate(holes):
        cx = int(math.floor(float(h["x"]) / cell_size))
        cy = int(math.floor(float(h["y"]) / cell_size))
        xi, yi, ri = float(h["x"]), float(h["y"]), float(h["d"]) * 0.5
        for gx in range(cx - 1, cx + 2):
            for gy in range(cy - 1, cy + 2):
                bucket = grid.get((gx, gy))
                if not bucket:
                    continue
                for j in bucket:
                    hj = holes[j]
                    dist = math.hypot(xi - float(hj["x"]), yi - float(hj["y"]))
                    bridge = dist - (ri + float(hj["d"]) * 0.5)
                    if bridge < min_bridge:
                        min_bridge = bridge
                        min_pair = (i, j)
                    if bridge <= 0.0:
                        overlap_pairs += 1
                    elif bridge < min_bridge_mm - 0.05:
                        violating_pairs += 1
        grid.setdefault((cx, cy), []).append(i)

    if overlap_pairs > 0:
        errors.append(f"{overlap_pairs} coppie di fori SI SOVRAPPONGONO (ponte <= 0 mm)! Export bloccato.")
    elif violating_pairs > 0:
        warnings.append(
            f"{violating_pairs} coppie hanno un ponte inferiore alla soglia impostata di {min_bridge_mm:.1f} mm (minimo reale: {min_bridge:.2f} mm)."
        )

    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "holeCount": len(holes),
        "validDiameters": valid_ds,
        "minBridgeMm": round(min_bridge, 3) if math.isfinite(min_bridge) else None,
        "minPair": min_pair,
        "violatingPairs": violating_pairs,
        "overlapPairs": overlap_pairs,
    }


def make_header(dx: float, dy: float, dz: float) -> str:
    return f'H DX={dx:.2f} DY={dy:.2f} DZ={dz:.2f} -B C=0 V70 T=1073741824 R=1 *MM /"def.tlg"'


def format_xbo(h: dict[str, Any]) -> str:
    x = float(h["x"])
    y = float(h["y"])
    z = float(h["z"])
    d = float(h["d"])
    tip = str(h.get("tip", "P")).upper()
    return f'XBO X={x:.2f} Y={y:.2f} Z={z:.2f} D={fmt_num(d, 1)} R=1# x=0 y=0 N="{tip}" F=1 K=0 P=0'


def compile_chunk(
    chunk_holes: list[dict[str, Any]],
    xxl_path: Path,
    pgm_path: Path,
    header: str,
    comment_lines: list[str],
    add_push_off: bool,
) -> tuple[bool, int, str]:
    lines = [header] + comment_lines
    if add_push_off:
        lines.append("PUSH_OFF")
    for h in chunk_holes:
        lines.append(format_xbo(h))
    text = "\r\n".join(lines) + "\r\n"
    xxl_path.write_text(text, encoding="ascii", errors="replace", newline="")

    if not WINXISO_PATH.exists():
        return False, 0, f"WinXiso.exe non trovato in {WINXISO_PATH}"

    if pgm_path.exists():
        pgm_path.unlink()

    proc = subprocess.run(
        [str(WINXISO_PATH), str(xxl_path), "-s"],
        cwd=str(WINXISO_PATH.parent),
        capture_output=True,
        text=True,
        timeout=25,
    )
    if proc.returncode == 0 and pgm_path.exists() and pgm_path.stat().st_size > 0:
        return True, pgm_path.stat().st_size, ""
    return False, 0, f"WinXiso exit={proc.returncode} {proc.stderr.strip()}"


def split_and_compile(
    groups: list[tuple[str, list[dict[str, Any]]]],
    job_dir: Path,
    stem: str,
    dx: float,
    dy: float,
    dz: float,
    add_push_off: bool,
    mirror_label: str = "Normale (X, Y)",
) -> tuple[list[dict[str, Any]], list[str]]:
    """Genera file .XXL e li compila in .PGM garantendo ogni singolo .PGM < MAX_PGM_BYTES (64KB limit)."""
    header = make_header(dx, dy, dz)
    outputs: list[dict[str, Any]] = []
    errors: list[str] = []

    def emit_recursive(label: str, items: list[dict[str, Any]], part_tag: str) -> None:
        if not items:
            return
        if len(items) > DEFAULT_CHUNK_LINES:
            chunks = [items[i : i + DEFAULT_CHUNK_LINES] for i in range(0, len(items), DEFAULT_CHUNK_LINES)]
            for idx, ch in enumerate(chunks, start=1):
                tag = f"{part_tag}_p{idx}" if len(chunks) > 1 else part_tag
                emit_recursive(label, ch, tag)
            return

        base_name = f"{stem}{part_tag}"
        xxl_path = job_dir / f"{base_name}.xxl"
        pgm_path = job_dir / f"{base_name}.pgm"
        comments = [
            f"; CyflexStipple Studio - SCM Cyflex F900 ({label})",
            f"; Orientamento export: {mirror_label}",
            f"; Fori in questa parte: {len(items)} | DX={dx:.2f} DY={dy:.2f} DZ={dz:.2f} mm",
        ]
        ok, pgm_size, err = compile_chunk(items, xxl_path, pgm_path, header, comments, add_push_off)
        if ok and pgm_size > MAX_PGM_BYTES and len(items) > 1:
            # Sicurezza assoluta: suddivide ricorsivamente finche' ogni .PGM sta sotto il limite 64 KB
            xxl_path.unlink(missing_ok=True)
            pgm_path.unlink(missing_ok=True)
            mid = len(items) // 2
            emit_recursive(label, items[:mid], f"{part_tag}a")
            emit_recursive(label, items[mid:], f"{part_tag}b")
            return

        if not ok:
            errors.append(f"{base_name}: {err}")
        outputs.append(
            {
                "name": base_name,
                "label": label,
                "holes": len(items),
                "xxlPath": str(xxl_path),
                "xxlBytes": xxl_path.stat().st_size if xxl_path.exists() else 0,
                "pgmPath": str(pgm_path) if ok else "",
                "pgmBytes": pgm_size,
                "compiled": ok,
                "under64k": ok and pgm_size < 65536,
            }
        )

    for grp_tag, grp_holes in groups:
        emit_recursive(grp_tag.strip("_") or "completo", grp_holes, grp_tag)

    return outputs, errors


def build_report_text(
    stem: str,
    dx: float,
    dy: float,
    dz: float,
    machine: dict[str, Any],
    holes: list[dict[str, Any]],
    validation: dict[str, Any],
    outputs: list[dict[str, Any]],
    meta: dict[str, Any],
) -> str:
    by_tool: dict[str, int] = {}
    for h in holes:
        k = f'D={fmt_num(float(h["d"]), 1)} N="{str(h.get("tip", "P")).upper()}"'
        by_tool[k] = by_tool.get(k, 0) + 1

    lines = [
        "=============================================================",
        "  CYFLEXSTIPPLE STUDIO - REPORT PRODUZIONE SCM CYFLEX F900",
        "=============================================================",
        f"Data: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        f"Lavoro: {stem}",
        f"Pannello: DX={dx:.2f} mm x DY={dy:.2f} mm x DZ={dz:.2f} mm",
        f"Sorgente tabella utensili: {machine['source']} ({DEF_TLG_PATH if machine['defTlgFound'] else 'snapshot'})",
        f"Materiale: {meta.get('materialName', '-')}",
        f"Orientamento export: {meta.get('mirrorLabel', 'Normale (X, Y)')}",
        f"Tipo foratura: {meta.get('holeDepthMode', '-')}",
        f"Modalita' artistica: {meta.get('artMode', '-')}",
        f"Fori totali: {len(holes)}",
        f"Ponte minimo reale: {validation['minBridgeMm']} mm",
        f"Soglia ponte sicurezza: {meta.get('minBridgeMm', '-')} mm",
        f"Porosita' massima locale: {meta.get('maxPorosityPct', '-')}%",
        f"Volume residuo pannello: {meta.get('residualVolPct', '-')}%",
        f"Tempo stimato: {meta.get('estimatedTime', '-')}",
        "",
        "--- CONTEGGIO FORI PER PUNTA REALE (def.tlg) ---",
    ]
    for k in sorted(by_tool.keys()):
        lines.append(f"  {k:18s}: {by_tool[k]} fori")

    if validation["warnings"]:
        lines.append("")
        lines.append("--- AVVISI ---")
        for w in validation["warnings"]:
            lines.append(f"  [!] {w}")

    if validation["errors"]:
        lines.append("")
        lines.append("--- ERRORI ---")
        for e in validation["errors"]:
            lines.append(f"  [X] {e}")

    lines.append("")
    lines.append("--- FILE GENERATI (.XXL / .PGM) ---")
    for o in outputs:
        st = "OK" if o["compiled"] else "ERRORE"
        sz = f"{o['pgmBytes']} B" if o["compiled"] else "-"
        lines.append(f"  {o['name']}.pgm | {o['holes']} fori | {sz} | {st}")

    lines.append("")
    lines.append("NOTA SICUREZZA:")
    lines.append("  Controllare sempre il posizionamento della pinza, la battuta -B (X=0, Y=0)")
    lines.append("  e fare una prima prova visiva in Xilog Plus prima dell'avvio ciclo.")
    return "\r\n".join(lines) + "\r\n"


class StippleHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format: str, *args) -> None:
        # Log compatto
        sys.stdout.write(f"[{datetime.now().strftime('%H:%M:%S')}] {format % args}\n")
        sys.stdout.flush()

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self) -> None:
        if self.path.split("?")[0] == "/api/machine":
            self._send_json(200, load_real_machine_config())
            return
        if self.path.split("?")[0] == "/api/exports":
            EXPORT_DIR.mkdir(parents=True, exist_ok=True)
            jobs = sorted(
                [p.name for p in EXPORT_DIR.iterdir() if p.is_dir()],
                reverse=True,
            )[:20]
            self._send_json(200, {"exportDir": str(EXPORT_DIR), "jobs": jobs})
            return
        super().do_GET()

    def do_POST(self) -> None:
        path = self.path.split("?")[0]
        if path != "/api/export":
            self.send_error(404, "Endpoint sconosciuto")
            return

        length = int(self.headers.get("Content-Length", "0"))
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception as exc:
            self._send_json(400, {"ok": False, "message": f"JSON non valido: {exc}"})
            return

        stem = safe_stem(payload.get("name", "quadro_cyflex"))
        dx = float(payload.get("dx", 0))
        dy = float(payload.get("dy", 0))
        dz = float(payload.get("dz", 18))
        holes = payload.get("holes", [])
        split_mode = str(payload.get("splitMode", "sequential"))  # sequential | by_tool
        add_push_off = bool(payload.get("addPushOff", False))
        min_bridge_mm = float(payload.get("minBridgeMm", 3.5))
        clamp_keepout_y = float(payload.get("clampKeepoutY", 64.0))
        frame_margin_mm = float(payload.get("frameMarginMm", 30.0))
        force_warn = bool(payload.get("allowBridgeWarning", True))
        svg_text = payload.get("svg", "")
        meta = payload.get("meta", {})

        if not holes:
            self._send_json(400, {"ok": False, "message": "Nessun foro da esportare."})
            return

        machine = load_real_machine_config()
        validation = validate_holes(
            holes, dx, dy, dz, machine, min_bridge_mm, clamp_keepout_y, frame_margin_mm
        )
        if not validation["ok"]:
            self._send_json(
                422,
                {
                    "ok": False,
                    "message": "Verifica sicurezza fallita: " + " | ".join(validation["errors"]),
                    "validation": validation,
                },
            )
            return

        if not force_warn and validation["violatingPairs"] > 0:
            self._send_json(
                422,
                {
                    "ok": False,
                    "message": "Ponti sotto soglia presenti: correggi prima di esportare.",
                    "validation": validation,
                },
            )
            return

        # Crea sottocartella dedicata al lavoro con timestamp per evitare sovrascritture accidentali
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        job_dir = EXPORT_DIR / f"{stem}_{stamp}"
        job_dir.mkdir(parents=True, exist_ok=True)

        # Raggruppamento per export
        if split_mode == "by_tool":
            buckets: dict[float, list[dict[str, Any]]] = {}
            for h in holes:
                d = round(float(h["d"]), 2)
                buckets.setdefault(d, []).append(h)
            groups = [(f"_D{fmt_num(d, 1).replace('.', '_')}", buckets[d]) for d in sorted(buckets.keys())]
        else:
            groups = [("", holes)]

        outputs, compile_errors = split_and_compile(
            groups,
            job_dir,
            stem,
            dx,
            dy,
            dz,
            add_push_off and dx > 1500.0,
            str(meta.get("mirrorLabel", "Normale (X, Y)")),
        )

        # Salva anche anteprima SVG 1:1 e report di produzione
        svg_path = ""
        if svg_text:
            sp = job_dir / f"{stem}_scala1a1.svg"
            sp.write_text(svg_text, encoding="utf-8")
            svg_path = str(sp)

        report_path = job_dir / f"{stem}_REPORT.txt"
        report_path.write_text(
            build_report_text(stem, dx, dy, dz, machine, holes, validation, outputs, meta),
            encoding="utf-8",
            newline="",
        )

        pgm_compiled = sum(1 for o in outputs if o["compiled"])
        all_compiled = pgm_compiled == len(outputs) and len(outputs) > 0

        self._send_json(
            200,
            {
                "ok": True,
                "allCompiled": all_compiled,
                "pgmCount": pgm_compiled,
                "partCount": len(outputs),
                "jobDir": str(job_dir),
                "reportPath": str(report_path),
                "svgPath": svg_path,
                "outputs": outputs,
                "validation": validation,
                "compileErrors": compile_errors,
            },
        )

    def _send_json(self, code: int, data: dict[str, Any]) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8772
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    m = load_real_machine_config()
    print(f"CyflexStipple Studio attivo su http://127.0.0.1:{port}", flush=True)
    print(
        f"  def.tlg: {'LIVE' if m['defTlgFound'] else 'FALLBACK'} | "
        f"WinXiso: {'OK' if m['winxisoFound'] else 'NON TROVATO'} | "
        f"Punte F=1: {[t['d'] for t in m['verticalTools']]}",
        flush=True,
    )
    server = ThreadingHTTPServer(("127.0.0.1", port), StippleHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nChiusura server.", flush=True)


if __name__ == "__main__":
    main()
