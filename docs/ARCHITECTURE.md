# SCOPE – Architektur

## 1. Ziele und Randbedingungen

SCOPE ist eine Chrome-Erweiterung (Manifest V3) für Screenshots, lokale OCR und eine
private Aufnahmenbibliothek. Die Architektur folgt diesen Randbedingungen:

- **Lokal zuerst:** Keine Cloud, keine Analytics, keine externen Script-CDNs. Tesseract,
  WASM und Sprachdateien liegen im Paket.
- **Minimale Berechtigungen:** `activeTab` statt Host-Berechtigungen für alle Websites.
- **Kein UI-Blockieren:** OCR läuft in einem Web Worker, Bilder werden per Canvas
  verarbeitet.
- **Verlässliche Aufbewahrung:** 30-Tage-Ablauf wird nie durch Öffnen verlängert.
- **Echte Funktionen:** keine Mock-OCR, keine Fake-Buttons.

## 2. Technologie

| Bereich | Verwendung |
| --- | --- |
| Plattform | Chrome Extension Manifest V3, Chrome ≥ 116 |
| Sprache | TypeScript (strict) |
| UI | React 19, Vite 8, Tailwind CSS 4 |
| OCR | Tesseract.js 7 (LSTM, SIMD-Core) |
| Bildverarbeitung | Canvas 2D, `createImageBitmap`, `OffscreenCanvas` nicht benötigt |
| Speicherung | IndexedDB (Aufnahmen), `chrome.storage.local` (Einstellungen) |
| Hintergrundarbeit | Service Worker, `chrome.alarms`, `chrome.commands` |
| Tests | Vitest + jsdom + fake-indexeddb; Playwright-Core für echte Chrome-E2E |

## 3. Laufzeitkontexte

```
┌──────────────────────────── Chrome ────────────────────────────┐
│                                                                │
│  popup.html ──┐                                                │
│  library.html │  chrome.runtime.sendMessage                     │
│  settings.html│ ─────────────────────────┐                     │
│  results.html │                          ▼                     │
│               │                 background.js (Service Worker) │
│               │                   ├─ Capture-Orchestrierung    │
│               │                   ├─ chrome.tabs.captureVisibleTab
│               │                   └─ IndexedDB / Alarms        │
│               │                          │                     │
│               │                 chrome.tabs.sendMessage         │
│               │                          ▼                     │
│               │                 content.js (Overlay, Full Page) │
│               │                          │                     │
│               ▼                          ▼                     │
│         IndexedDB  ◄──────────  aktive Website (DOM, Scroll)    │
│                                                                │
│  results.html ──► Tesseract Web Worker ──► WASM + tessdata      │
└────────────────────────────────────────────────────────────────┘
```

- **Service Worker** (`src/background/service-worker.ts`) vermittelt Aufnahmen,
  Kommandos, Alarme und Nachrichten. Er besitzt kein DOM.
- **Content Script** (`src/capture/content-script.ts`) wird nur nach einer bewussten
  Nutzeraktion per `chrome.scripting.executeScript` injiziert. Es zeichnet das Overlay,
  scrollt die Seite und misst Dimensionen.
- **Erweiterungsseiten** (Popup, Ergebnisse, Bibliothek, Einstellungen) sind React-Apps.
- **OCR-Worker** wird von Tesseract aus `tesseract/worker.min.js` gestartet.

## 4. Modulübersicht

```
src/
├── background/
│   ├── service-worker.ts        Nachrichten, Kommandos, Alarme, Fehlerbadge
│   └── capture-orchestrator.ts  aktiver Tab, Injection, Screenshot, Pending-Daten
├── capture/
│   ├── content-script.ts        Auswahl-Overlay, Full-Page-Steuerung, HUD
│   ├── overlay.css              isoliertes Shadow-DOM-Design
│   ├── capture-types.ts         Frames, Stitch-Plan, Größen
│   ├── rectangle.ts             CSS→Pixel-Mapping, Validierung
│   ├── freehand.ts              Polygon-Normalisierung, Maskengeometrie
│   ├── full-page.ts            Scroll-Planung, Abdeckung, Frame-Schätzung
│   ├── image-stitcher.ts       planStitch (pur) + stitchFrames (Canvas)
│   └── canvas-render.ts        Crop, Maske, JPEG-Flatten, Resize
├── ocr/
│   ├── ocr-engine.ts            Worker-Lebenszyklus, Serialisierung, Fehler
│   ├── language-manager.ts      deu/eng, lokale Pfade, Asset-Prüfung
│   ├── parse-result.ts          Tesseract-Blöcke → Zeilen + Plain Text + Offsets
│   └── layout-reconstruction.ts Heuristik für Layout und Markdown
├── storage/
│   ├── database.ts              IndexedDB-Verbindung, Stores, Transaktionen
│   ├── capture-repository.ts    CRUD, Summary-Store, Ablaufbereinigung
│   ├── pending-repository.ts    Pending-Aufnahme + einzelne Viewport-Frames
│   ├── settings-repository.ts   chrome.storage.local + Fallback + Sanitizing
│   └── retention-manager.ts     Expiry, Cleanup, Alarm, Speicherinfo
├── export/                      png.ts, jpeg.ts, txt.ts, markdown.ts, index.ts
├── ui/
│   ├── popup/                   Aufnahmemodi, letzte Aufnahmen, Fehlerbanner
│   ├── results/                 Viewer, Editor, Smart Layout, Export, Pipeline
│   ├── library/                 Suche, Filter, Sortierung, Löschen, Speicher
│   ├── settings/                Theme, Bildqualität, OCR, Speicher, Kürzel
│   └── shared/                  Logo, Icons, ThemeProvider, Toast, Dialoge
└── shared/                      types, messages, constants, utils, theme
```

## 5. Datenmodell (IndexedDB `scope-db`)

| Store | Key | Zweck |
| --- | --- | --- |
| `captures` | `id` | vollständige Aufnahme inkl. Bild-Blob, OCR-Text, Layout, Koordinaten |
| `capture-meta` | `id` | leichte Zusammenfassung für die Bibliothek (kein Blob) |
| `pending` | `id` | Zwischenzustand einer laufenden Aufnahme (Metadaten) |
| `pending-frames` | `key` = `pendingId:index` | einzelne Viewport-Screenshots (Blob) |

Der getrennte Meta-Store verhindert, dass die Bibliothek beim Auflisten alle Bild-Blobs
laden muss. Full-Page-Frames liegen einzeln, damit eine Aufnahme nicht bei jedem Frame
komplett neu geschrieben werden muss.

`CaptureRecord` enthält unter anderem `createdAt`, `expiresAt`, `url`, `title`, `image`,
`width`, `height`, `ocrText`, `editedText`, `smartLayout`, `ocrLines`, `ocrStatus`,
`ocrLanguage`, `mode` und Metadaten (Domain, DPR, Viewport, Scroll, Warnungen).

### Aufbewahrung

`expiresAt = createdAt + 30 Tage` wird einmal beim Anlegen berechnet und nie beim Öffnen
verändert. `runRetentionCleanup()` löscht abgelaufene Aufnahmen über den `expiresAt`-Index,
bereinigt verwaiste Datensätze und entfernt veraltete Pending-Daten. Ausgelöst wird sie
durch `chrome.alarms` (stündlich), beim Browser-Start und beim Öffnen der Bibliothek.

## 6. Capture-Pipeline

### 6.1 Rechteck / Freihand

1. Popup sendet `scope:start-capture` an den Service Worker.
2. Service Worker prüft die URL, injiziert `content.js` (activeTab) und erzeugt eine Pending-ID.
3. Overlay erscheint im Shadow DOM. Nutzer wählt per Pointer aus; `Enter` bestätigt.
4. Overlay entfernt sich, wartet zwei Frames und sendet `scope:selection-complete`.
5. Service Worker ruft `chrome.tabs.captureVisibleTab` auf und speichert Screenshot +
   Auswahl + Viewport-Metriken in `pending`.
6. Ergebnisseite (`results.html?pending=…`) schneidet zu bzw. maskiert, speichert den
   `CaptureRecord` und startet OCR.

Das Mapping auf Screenshot-Pixel erfolgt über das **tatsächliche Bildmaß** geteilt durch
die Viewport-Größe – nicht über eine Annahme zum DevicePixelRatio. Damit stimmen
Auswahl und Screenshot auch bei Zoom oder fraktionalem DPR überein.

### 6.2 Ganze Seite

1. Service Worker legt `pending` an und sendet `scope:start-fullpage` an das Content Script.
2. Content Script misst Seite und Viewport, führt einen Lazy-Load-Vorlauf durch
   (durchscrollen, Bilder/Fonts abwarten, zurückscrollen), blendet Scrollbars aus.
3. Erster Screenshot bei `scrollY = 0`; danach werden Fixed-Elemente und gerade
   „klebende“ Sticky-Elemente versteckt, damit sie nicht in jedem Frame erscheinen.
4. Schleife: nächstes Ziel = `coveredUntil − Überlappung`, auf `maxScroll` begrenzt.
   Nach dem Scrollen wird die **tatsächliche** Position gelesen, ein Frame angefordert
   und in `pending-frames` gespeichert. Der Service Worker drosselt die Aufrufe
   (Chrome-Limit: ca. 2 Screenshots/Sekunde).
5. Abbruch per HUD-Button oder `Esc`; danach werden Scrollposition, Scrollbars und
   versteckte Elemente wiederhergestellt und die Pending-Daten gelöscht.
6. Bei Abschluss sendet das Content Script die finalen Maße; die Ergebnisseite
   setzt die Frames mit `planStitch`/`stitchFrames` zusammen.

`planStitch` ist eine pure Funktion: Sie entfernt Überlappungen, erkennt Lücken und
skaliert herunter, wenn Höhe/Breite die Canvas-Grenzen (32767 px, 180 Mio. Pixel)
überschreiten. Die Qualitätsstufe aus den Einstellungen begrenzt die Ziel-Fläche.

## 7. OCR-Pipeline

1. `verifyLanguageAssets` prüft per `HEAD`, ob `tessdata/deu.traineddata.gz` und
   `eng.traineddata.gz` vorhanden sind.
2. `createWorker('deu+eng', OEM.LSTM_ONLY, {workerPath, corePath, langPath, workerBlobURL:false})`
   startet den lokalen Worker. Der SIMD-LSTM-Core wird per `importScripts` aus dem
   Erweiterungspaket geladen; die Sprachdateien kommen aus `tessdata/`.
3. `recognize(image, {}, {text:true, blocks:true})` liefert Text und Zeilen-Boxen.
4. `parseOcrLines` extrahiert `text`, `bbox`, `confidence`, Block-/Absatzindex.
   `buildPlainText` erzeugt Absätze mit exakten Zeichen-Offsets pro Zeile.
5. `reconstructLayout` erzeugt Blöcke und Markdown; beides wird zusammen mit den
   OCR-Rohdaten gespeichert. `editedText` bleibt davon getrennt.

Die CSP der Erweiterungsseiten erlaubt `'wasm-unsafe-eval'` (für WASM) und
`worker-src 'self'` – keine externen Quellen.

## 8. Layout-Rekonstruktion

Die Heuristik arbeitet ausschließlich auf OCR-Zeilen und erfindet keinen Text:

1. Zeilen nach vertikaler Überlappung zu **Zeilenbändern** gruppieren.
2. **Tabellen** erkennen: aufeinanderfolgende Bänder mit gleicher Zellenzahl,
   ausgerichteten Spalten und (bei zwei Spalten) numerischen Zellen.
3. **Spalten** erkennen: wiederkehrende große horizontale Lücken über mindestens drei
   Bänder. Maximal drei Spalten.
4. **Blöcke** bilden: Überschriften über Zeilenhöhe relativ zum Median, Listen über
   Aufzählungszeichen, Zitate, Bildunterschriften über kleine Schrift; Absätze werden
   bei geringem vertikalem Abstand, ähnlicher Höhe und X-Überlappung zusammengeführt.
5. **Lesereihenfolge**: einspaltig nach Y; mehrspaltig spaltenweise innerhalb der
   Spaltenzone, vollbreite Kopf-/Fußbereiche bleiben an ihrer Position.
6. **Markdown** aus den Blöcken erzeugen.

Die Genauigkeit ist ausdrücklich nicht garantiert und wird in der UI kommuniziert.

## 9. Export

`buildExport` erzeugt je Format einen Blob plus Dateinamen:

- **PNG:** Original-Blob unverändert (verlustfrei, Transparenz).
- **JPG:** Canvas mit konfigurierbarem Hintergrund und Qualität neu kodiert.
- **TXT:** bearbeiteter Text, normalisierte Zeilenenden.
- **Markdown:** Smart-Layout-Markdown, sonst aus Plain Text abgeleitet.

Exportierte Dateien werden per `chrome.downloads.download` gespeichert und sind vom
Original in der Datenbank getrennt.

## 10. UI und Designsystem

- CSS-Variablen für Farben, Flächen, Rahmen und Schatten; `data-theme="dark|light"` am
  `<html>`-Element. Tailwind-Utilities plus semantische Komponentenklassen (`.btn`, `.card`,
  `.input`, `.chip`, `.kbd`).
- Akzent `#42B889`; Dark `#171B1A`, Light warmes Off-White `#F6F3EC`.
- Das Auswahl-Overlay lebt in einem Shadow Root, um Website-CSS vollständig zu isolieren.
- `prefers-reduced-motion` wird respektiert.

## 11. Nachrichtenprotokoll

Alle Nachrichten sind in `src/shared/messages.ts` als diskriminierte Union typisiert.
Kernnachrichten: `start-capture`, `start-selection`, `start-fullpage`, `selection-complete`,
`capture-frame`, `fullpage-complete`, `fullpage-cancel`, `capture-error`, `open-page`,
`ping`. Der Service Worker antwortet asynchron über `sendResponse` und hält den Kanal
mit `return true` offen.

## 12. Sicherheit und Datenschutz

- Keine Host-Berechtigungen; `activeTab` gilt nur nach Nutzeraktion.
- Keine `web_accessible_resources`, keine Content-Scripts auf allen Seiten.
- CSP ohne externe Quellen; nur lokale Skripte, Worker und WASM.
- URLs werden vor der Aufnahme geprüft (keine `chrome://`, Web-Store- oder
  Erweiterungsseiten).
- Fehlermeldungen sind verständlich; technische Details bleiben in der Konsole.
- E2E-Tests prüfen, dass während der Nutzung keine externen Netzwerkanfragen entstehen.

## 13. Build-System

Vite baut drei Ziele, weil Manifest V3 unterschiedliche Formate braucht:

1. **Pages** (`vite.config.ts`): vier HTML-Entries als ES-Module, inkl. Tailwind.
2. **Background** (`vite.background.config.ts`): ES-Modul, `inlineDynamicImports`.
3. **Content Script** (`vite.content.config.ts`): IIFE, CSS als Inline-String.

`scripts/prepare-assets.mjs` kopiert Tesseract-Worker, SIMD-LSTM-Core, WASM und die
beiden Sprachdateien nach `public/` und erzeugt bei Bedarf die Icons aus dem SVG.
`npm run release` kopiert `dist/` nach `release/scope-1.0.0`.

## 14. Fehlerbehandlung

- Capture: verständliche Meldungen bei nicht unterstützten Seiten, fehlendem Tab,
  Screenshot-Fehlern, Canvas-Limits und Abbruch.
- OCR: fehlende Sprachdatei, Worker-Startfehler und Erkennungsfehler werden als
  `OcrError` mit Retry-Möglichkeit angezeigt und in `ocrError` gespeichert.
- Storage: `ScopeStorageError` bei IndexedDB-Problemen; die Bibliothek zeigt einen
  Fehlerzustand mit Retry statt eines Stacktraces.
- Retention: fehlgeschlagene Löschvorgänge werden gezählt, protokolliert und gemeldet.
- Full Page: Lücken/ nicht erfasste Bereiche werden als Warnung an der Aufnahme gespeichert
  und in der Ergebnisseite angezeigt.

## 15. Bewusste Entscheidungen

- **Pending-Frames in IndexedDB statt in Nachrichten:** Chrome-Nachrichten sind für
  mehrere Megabyte Screenshots ungeeignet; Blobs in IDB sind robust und überleben einen
  Service-Worker-Neustart.
- **Stitching in der Ergebnisseite:** Dort gibt es DOM-Canvas und die OCR-Umgebung;
  der Service Worker bleibt schlank.
- **Meta-Store:** hält die Bibliothek auch mit vielen Aufnahmen schnell.
- **Pure Geometrie/Planung:** `planStitch`, Rect-Mapping, Polygon-Logik und Layout sind
  ohne Browser testbar; Canvas-Rendering wird getrennt mit einem Canvas-Mock geprüft.
- **Tesseract-Worker lokal, `workerBlobURL: false`:** vermeidet Blob-Worker-CSP-Probleme.
