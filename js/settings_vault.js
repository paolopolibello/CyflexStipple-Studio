/**
 * Menu seminascosto (icona ⚙ discreta nella barra in basso o Ctrl+Alt+S).
 * Decifra assets/antigravity_ctx.enc.json in memoria tramite Web Crypto API
 * (PBKDF2-SHA256 + AES-256-GCM). La password non e' scritta in chiaro in questo file.
 * Nota: per uso pratico / anti-disordine (non inserire mai credenziali o segreti reali).
 */
window.CyflexSettingsVault = (function () {
  "use strict";

  let cachedMd = null;

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function decryptPayload(password) {
    const resp = await fetch("assets/antigravity_ctx.enc.json", { cache: "no-store" });
    if (!resp.ok) throw new Error(`Impossibile caricare il pacchetto cifrato (HTTP ${resp.status}).`);
    const obj = await resp.json();
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const keyMat = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: b64ToBytes(obj.salt), iterations: obj.iter, hash: "SHA-256" },
      keyMat,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(obj.iv) },
      key,
      b64ToBytes(obj.ct)
    );
    return dec.decode(plainBuf);
  }

  function downloadBlob(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1200);
  }

  function renderLocked(body) {
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;max-width:420px;margin:6px auto;">
        <div style="color:#cbd5e1;font-size:12px;line-height:1.45;">
          Inserisci la password per sbloccare il contesto tecnico <strong>Antigravity</strong> (<code>.md</code> + pacchetto <code>.ZIP</code> di ripresa lavoro).
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="svPassInput" type="password" autocomplete="off" placeholder="Password…" style="flex:1;min-width:0;padding:8px 10px;" />
          <button id="svUnlockBtn" class="btn primary sm" type="button">Sblocca</button>
        </div>
        <div id="svErr" style="color:#fca5a5;font-size:11.5px;min-height:16px;"></div>
      </div>`;

    const input = body.querySelector("#svPassInput");
    const errEl = body.querySelector("#svErr");
    const btn = body.querySelector("#svUnlockBtn");

    const attempt = async () => {
      const pw = input.value;
      if (!pw) return;
      btn.disabled = true;
      btn.textContent = "Decifro…";
      errEl.textContent = "";
      try {
        cachedMd = await decryptPayload(pw);
        renderUnlocked(body, cachedMd);
      } catch (e) {
        errEl.textContent = e && e.name === "OperationError" ? "Password errata." : String(e.message || "Password errata o file mancante.");
        btn.disabled = false;
        btn.textContent = "Sblocca";
        input.select();
      }
    };

    btn.onclick = attempt;
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") attempt();
    });
    setTimeout(() => input.focus(), 40);
  }

  function renderUnlocked(body, mdText) {
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="note warn">
          Pacchetto sbloccato in memoria (AES-256-GCM lato browser). Ricorda: una password semplice su repo pubblico nasconde l'accesso ma non va usata per segreti bancari o chiavi API.
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button id="svCopyMd" class="btn primary sm" type="button">Copia .md per Antigravity</button>
          <button id="svDlMd" class="btn sm" type="button">Scarica .md</button>
          <button id="svDlZip" class="btn sm" type="button">Scarica Pack Antigravity (.ZIP)</button>
          <a class="btn sm" href="https://paolopolibello.github.io/CyflexWave-Studio/" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Apri CyflexWave</a>
          <a class="btn sm" href="https://github.com/paolopolibello/CyflexStipple-Studio" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Repo Stipple</a>
          <a class="btn sm" href="https://github.com/paolopolibello/CyflexWave-Studio" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Repo Wave</a>
          <button id="svLockBtn" class="btn sm" type="button" style="margin-left:auto;">Blocca</button>
        </div>
        <pre id="svMdPre" style="margin:0;padding:12px;background:#0d1117;border:1px solid var(--border);border-radius:8px;max-height:56vh;overflow:auto;font-family:Consolas,monospace;font-size:11px;line-height:1.45;white-space:pre-wrap;color:#e2e8f0;"></pre>
      </div>`;

    body.querySelector("#svMdPre").textContent = mdText;

    body.querySelector("#svCopyMd").onclick = async () => {
      const btn = body.querySelector("#svCopyMd");
      try {
        await navigator.clipboard.writeText(mdText);
        btn.textContent = "Copiato!";
        setTimeout(() => (btn.textContent = "Copia .md per Antigravity"), 1400);
      } catch {
        btn.textContent = "Copia manuale sotto";
      }
    };

    body.querySelector("#svDlMd").onclick = () => {
      downloadBlob("CONTESTO_ANTIGRAVITY_CYFLEX_F900.md", mdText, "text/markdown;charset=utf-8");
    };

    body.querySelector("#svDlZip").onclick = async () => {
      if (!window.ZipExport) {
        downloadBlob("CONTESTO_ANTIGRAVITY_CYFLEX_F900.md", mdText, "text/markdown;charset=utf-8");
        return;
      }
      const entries = [
        { name: "CONTESTO_ANTIGRAVITY_CYFLEX_F900.md", content: mdText },
        {
          name: "LEGGIMI_ALTRO_PC.txt",
          content: [
            "RIPRESA LAVORO SU ANTIGRAVITY (ALTRO COMPUTER)",
            "===============================================",
            "1) Clona i due repository pubblici:",
            "   git clone https://github.com/paolopolibello/CyflexStipple-Studio.git",
            "   git clone https://github.com/paolopolibello/CyflexWave-Studio.git",
            "2) Apri una cartella in Antigravity.",
            "3) Incolla o allega CONTESTO_ANTIGRAVITY_CYFLEX_F900.md in chat.",
            "4) Nota: per il kit XP e i test punte 14->4.5 scarica anche",
            "   https://paolopolibello.github.io/CyflexStipple-Studio/downloads/KIT_CYFLEX_F900_COMPLETO.zip",
            "",
          ].join("\r\n"),
        },
      ];
      try {
        const gResp = await fetch("CONTESTO_CYFLEX_F900_PER_GEMINI.txt", { cache: "no-store" });
        if (gResp.ok) {
          entries.push({ name: "CONTESTO_CYFLEX_F900_PER_GEMINI.txt", content: await gResp.text() });
        }
      } catch {}
      const blob = window.ZipExport.buildZipBlob(entries);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "PACK_ANTIGRAVITY_CYFLEX_F900.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    };

    body.querySelector("#svLockBtn").onclick = () => {
      cachedMd = null;
      renderLocked(body);
    };
  }

  function open() {
    const modal = document.getElementById("settingsModal");
    const body = document.getElementById("settingsModalBody");
    if (!modal || !body) return;
    if (cachedMd !== null) renderUnlocked(body, cachedMd);
    else renderLocked(body);
    modal.classList.add("open");
  }

  function bind() {
    const trigger = document.getElementById("btnHiddenSettings");
    const modal = document.getElementById("settingsModal");
    const closeBtn = document.getElementById("settingsModalClose");
    if (trigger) trigger.onclick = open;
    if (closeBtn && modal) closeBtn.onclick = () => modal.classList.remove("open");
    if (modal) {
      modal.onclick = (e) => {
        if (e.target === modal) modal.classList.remove("open");
      };
    }
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.altKey && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        open();
      }
    });
  }

  return { open, bind };
})();
