# CyflexStipple Studio — Quadri a Fori Artistici per SCM Cyflex F900

Generatore web locale (zero dipendenze esterne, solo Python 3 stdlib) per trasformare qualsiasi foto in un quadro artistico di chiaroscuro realizzato con i **soli fori delle punte realmente montate in `def.tlg`** sulla tua **SCM Cyflex F900**, con protezione strutturale anti-rottura e compilazione automatica `.XXL -> .PGM` via `WinXiso.exe`.

**Demo Web Online:** https://paolopolibello.github.io/CyflexStipple-Studio/

**Download Kit Officina (.ZIP):** https://paolopolibello.github.io/CyflexStipple-Studio/downloads/KIT_CYFLEX_F900_COMPLETO.zip *(include `KIT_FACILE_CYFLEX_XP`, `TEST_PUNTE_CYFLEX` con scala 14→4.5 e tutti i `.pgm`, e `CONTESTO_CYFLEX_F900_PER_GEMINI.txt`)*

*(Dalla demo online puoi progettare, controllare la sicurezza e scaricare in 1 click uno `.ZIP` con tutti i `.XXL` già divisi `<= 380` fori, `SVG 1:1`, `REPORT.txt` e `COMPILA_TUTTI_IN_PGM.bat` compatibile Windows XP/7/10/11 per convertirli sul PC della macchina; in locale con `AVVIA_CYFLEX_STIPPLE.bat` hai lettura live di `def.tlg` e compilazione `.PGM` diretta.)*

## Avvio rapido
Doppio click su `AVVIA_CYFLEX_STIPPLE.bat` (apre `http://127.0.0.1:8772`).

## Caratteristiche principali
- **100% punte reali da `def.tlg` (caricate live all'avvio):**
  - `Ø4.5` (`N="P"`, piatta, mandrino 5)
  - `Ø6` (`N="P"`, piatta, mandrini 9–12)
  - `Ø8` (`N="P"`, piatta, mandrini 2–4, 6–7)
  - `Ø10` (`N="L"`, lancia passante, mandrino 1)
  - `Ø14` (`N="P"`, piatta, mandrino 8)
- **Sintassi `.XXL` reale Cyflex F900:** `XBO X=... Y=... Z=... D=... R=1# x=0 y=0 N="P"|"L" F=1 K=0 P=0` con suddivisione automatica garantita `< 58 KB` per ogni `.PGM` (limite XILK 64 KB di Xilog Plus).
- **Algoritmi artistici (NON griglia halftone):**
  - *Weighted Voronoi / Lloyd Stippling* organico sulle ombre
  - *Flow-Field Contour Stippling* (fori adagiati lungo le linee di contorno/isofote delle ombre)
  - *Blue-Noise Poisson Multi-Raggio* (velocissimo per regolazione in tempo reale)
- **Guardia Strutturale Anti-Rottura:**
  - Ponte minimo di legno rigido tra ogni coppia di fori (`dist >= r1 + r2 + minBridge`), anche anisotropo **lungo vena** per legno massello
  - Ridimensionamento automatico (`14 → 10 → 8 → 6 → 4.5`) invece di sovrapporre o spezzare i ponti
  - Mappa di calore sicurezza locale (porosità % e volume residuo legno), calibro ponte minimo, avviso linee di perforazione ("effetto francobollo"), cornice perimetrale e zona pinza `153 × 64 mm`
  - Ottimizzazione ordine foratura: *piccoli → grandi Ø* (con TSP Nearest-Neighbor) oppure *scacchiera anti-vibrazione*
- **Editor interattivo su tavola:** sposta/zoom foto, aggiungi/cancella/sposta singoli fori con controllo ponte live, luci radenti sul legno, modalità LED retroilluminato, percorso utensile animato, export `.PGM` + `.XXL` + `.SVG` 1:1 + `_REPORT.txt`.
