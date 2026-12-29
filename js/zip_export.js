/**
 * Generatore ZIP minimalista (metodo STORE, zero dipendenze) per esportare
 * direttamente da browser / GitHub Pages un singolo pacchetto pronto:
 *   - file .XXL gia' suddivisi <= 380 fori (ciascuno compila a .PGM < 58 KB)
 *   - anteprima SVG 1:1
 *   - REPORT.txt
 *   - COMPILA_TUTTI_IN_PGM.bat (compatibile Windows XP / 7 / 10 / 11 + WinXiso.exe)
 */
window.ZipExport = (function () {
  "use strict";

  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function encodeUtf8(str) {
    return new TextEncoder().encode(str);
  }

  function writeU16(view, off, val) {
    view.setUint16(off, val & 0xffff, true);
  }

  function writeU32(view, off, val) {
    view.setUint32(off, val >>> 0, true);
  }

  function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getFullYear());
    const dosTime =
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      ((Math.floor(date.getSeconds() / 2)) & 0x1f);
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((date.getMonth() + 1) & 0x0f) << 5) |
      (date.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  /**
   * entries: Array<{ name: string, content: string | Uint8Array }>
   * Returns Blob (application/zip)
   */
  function buildZipBlob(entries) {
    const { dosTime, dosDate } = dosDateTime();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encodeUtf8(entry.name.replace(/\\/g, "/"));
      const dataBytes =
        entry.content instanceof Uint8Array
          ? entry.content
          : encodeUtf8(String(entry.content));
      const crc = crc32(dataBytes);

      // Local file header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      writeU32(lv, 0, 0x04034b50);
      writeU16(lv, 4, 20); // version needed
      writeU16(lv, 6, 0x0800); // UTF-8 flag
      writeU16(lv, 8, 0); // STORE (no compression)
      writeU16(lv, 10, dosTime);
      writeU16(lv, 12, dosDate);
      writeU32(lv, 14, crc);
      writeU32(lv, 18, dataBytes.length);
      writeU32(lv, 22, dataBytes.length);
      writeU16(lv, 26, nameBytes.length);
      writeU16(lv, 28, 0);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central directory header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      writeU32(cv, 0, 0x02014b50);
      writeU16(cv, 4, 20);
      writeU16(cv, 6, 20);
      writeU16(cv, 8, 0x0800);
      writeU16(cv, 10, 0);
      writeU16(cv, 12, dosTime);
      writeU16(cv, 14, dosDate);
      writeU32(cv, 16, crc);
      writeU32(cv, 20, dataBytes.length);
      writeU32(cv, 24, dataBytes.length);
      writeU16(cv, 28, nameBytes.length);
      writeU16(cv, 30, 0);
      writeU16(cv, 32, 0);
      writeU16(cv, 34, 0);
      writeU16(cv, 36, 0);
      writeU32(cv, 38, 0);
      writeU32(cv, 42, offset);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const part of centralParts) centralSize += part.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    writeU32(ev, 0, 0x06054b50);
    writeU16(ev, 4, 0);
    writeU16(ev, 6, 0);
    writeU16(ev, 8, entries.length);
    writeU16(ev, 10, entries.length);
    writeU32(ev, 12, centralSize);
    writeU32(ev, 16, centralOffset);
    writeU16(ev, 20, 0);

    return new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
  }

  /**
   * Genera lo script Windows XP / 7 / 10 / 11 (CRLF ASCII) che compila tutti i .xxl
   * presenti nella stessa cartella in .pgm tramite WinXiso.exe ufficiale SCM.
   */
  function buildCompileBat() {
    const lines = [
      "@echo off",
      'set "BIN=C:\\Scm Group\\Xilog Plus\\Bin"',
      'set "WINXISO=%BIN%\\WinXiso.exe"',
      'if not exist "%WINXISO%" (',
      "    echo ERRORE: WinXiso.exe non trovato in %WINXISO%",
      "    echo Estrai questa cartella sul PC con Xilog Plus installato.",
      "    pause",
      "    exit /b 1",
      ")",
      "echo =========================================================",
      "echo  Compilazione automatica .XXL -> .PGM (SCM Cyflex F900)",
      "echo =========================================================",
      'for %%f in ("%~dp0*.xxl") do (',
      "    echo   Compilo %%~nxf ...",
      '    pushd "%BIN%"',
      '    "%WINXISO%" "%%~ff" -s',
      "    popd",
      ")",
      "echo.",
      "echo Fatto! I file .pgm sono pronti in questa stessa cartella.",
      "pause",
      "",
    ];
    return lines.join("\r\n");
  }

  /**
   * Suddivide i fori in parti sicure <= maxPerPart (default 380 -> .PGM ~55 KB < 64 KB)
   */
  function splitHoles(holes, stem, splitMode = "sequential", maxPerPart = 380) {
    const groups = [];
    if (splitMode === "by_tool") {
      const buckets = new Map();
      for (const h of holes) {
        const d = Math.round(h.d * 10) / 10;
        if (!buckets.has(d)) buckets.set(d, []);
        buckets.get(d).push(h);
      }
      const sortedDs = Array.from(buckets.keys()).sort((a, b) => a - b);
      for (const d of sortedDs) {
        const dTag = (Number.isInteger(d) ? String(d) : d.toFixed(1)).replace(".", "_");
        groups.push({ tag: `_D${dTag}`, items: buckets.get(d) });
      }
    } else {
      groups.push({ tag: "", items: holes });
    }

    const parts = [];
    for (const grp of groups) {
      const total = grp.items.length;
      if (total === 0) continue;
      const count = Math.ceil(total / maxPerPart);
      for (let i = 0; i < count; i++) {
        const slice = grp.items.slice(i * maxPerPart, (i + 1) * maxPerPart);
        const suffix = count > 1 ? `${grp.tag}_p${i + 1}` : grp.tag;
        parts.push({
          filename: `${stem}${suffix}.xxl`,
          label: (grp.tag.replace(/^_/, "") || "completo") + (count > 1 ? ` parte ${i + 1}/${count}` : ""),
          holes: slice,
        });
      }
    }
    return parts;
  }

  return { buildZipBlob, buildCompileBat, splitHoles };
})();
