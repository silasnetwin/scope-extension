# SCOPE – Testbericht

Stand: 6. Dezember 2026 · Version 1.0.0

## Testumgebung

- Windows, Node.js 26.13.1, npm 11.16
- Vitest 5 mit jsdom und fake-indexeddb
- Echtes Chromium (von Playwright verwaltet), sichtbarer Modus, weil Chrome-Extensions
  nicht in der Headless-Shell laufen
- Gebaute Erweiterung aus `dist/`

## 1. Unit-Tests

```bash
npm test
```

**Ergebnis: 12 Testdateien, 67 Tests, alle bestanden.**

| Datei | Prüft |
| --- | --- |
| `tests/rectangle.test.ts` | CSS→Screenshot-Pixel-Mapping, DPR, Clamping, Validierung |
| `tests/freehand.test.ts` | Polygon-Normalisierung, Fläche/Bounds, Maskenpunkte, SVG-Pfad |
| `tests/stitching.test.ts` | Überlappungsentfernung, Abdeckung, Skalierung, Lücken, Canvas-Limit |
| `tests/full-page.test.ts` | Scroll-Planung, Überlappung, Abbruch bei Stillstand, Frame-Schätzung |
| `tests/ocr-parse.test.ts` | Tesseract-Blöcke → Zeilen, Plain Text, exakte Zeilen-Offsets |
| `tests/layout.test.ts` | Überschriften, Listen, Tabellen, Spalten, Reihenfolge, kein erfundener Text, Markdown |
| `tests/export.test.ts` | TXT-Normalisierung, Markdown-Fallback/-Layout, Dateinamen |
| `tests/retention.test.ts` | Exakt 30 Tage, Ablaufgrenze, keine Verlängerung durch Öffnen, Resttage |
| `tests/database.test.ts` | IndexedDB-CRUD, Meta-Store, getrennte OCR-/Edit-Texte, Ablaufbereinigung, Pending-Frames |
| `tests/settings.test.ts` | Defaults, Theme-Persistenz, Sanitizing, Sprachfilter, Change-Listener |
| `tests/canvas.test.ts` | Crop, Clamping, Freihand-Maske, JPEG-Flatten mit Qualität, Resize, Stitching-Zeichenaufrufe |
| `tests/manifest.test.ts` | MV3, minimale Permissions, keine Host-Permissions, 4 Commands, restriktive CSP |

## 2. Chrome-E2E (Erweiterung, OCR, UI, Exporte)

```bash
npm run test:e2e
```

**Ergebnis: 14 Prüfungen bestanden.**

1. Extension lädt in Chromium (`dhlcoopipihkfbpkilmcdkcdcbcalilf` im Testprofil).
2. Popup rendert Rechteck, Freihand und Ganze Seite.
3. Theme wechselt auf Hell, bleibt nach Reload erhalten, wechselt zurück auf Dunkel.
4. Leere Bibliothek zeigt den Leerzustand.
5. **OCR läuft offline** (Netzwerk im Browser deaktiviert) mit lokalen deu/eng-Daten.
   Erkannter Text des synthetischen Bildes:
   `SCOPE OCR TEST / German: Grosse Aepfel / English: Hello World`.
6. Smart-Layout-Ansicht rendert erkannte Blöcke.
7. Bearbeiteter Text wird in `editedText` gespeichert; `ocrText` bleibt unverändert;
   `expiresAt` bleibt unverändert; der Text überlebt einen Reload.
8. **Alle vier Exporte** werden tatsächlich heruntergeladen und geprüft:
   TXT enthält den bearbeiteten Text, Markdown enthält die Struktur, PNG beginnt mit
   der PNG-Signatur, JPG mit `FF D8`.
9. Full-Page-Frames werden über die echte Pending-Pipeline zu **800 × 1600 px** gesetzt.
10. Rechteck-Pending wird auf **400 × 200 px** zugeschnitten.
11. Freihand-Maske: Ecke **α = 0**, Mitte **α = 255**.
12. Bibliothek: Suche filtert, manuelles Löschen entfernt die Aufnahme.
13. Popup listet zuletzt gespeicherte Aufnahmen.
14. Keine Seitenfehler, keine Konsolenfehler und **keine externen Netzwerkanfragen**.

## 3. Chrome-E2E (Capture-Engine)

```bash
npm run test:e2e:capture
```

Dieser Test startet eine temporäre Kopie der Erweiterung mit einer **nur für den Test**
gesetzten `<all_urls>`-Host-Berechtigung, weil sich das echte Action-Popup nicht
automatisieren lässt. Die ausgelieferte Manifest-Datei bleibt bei `activeTab`
(durch `tests/manifest.test.ts` abgesichert).

**Ergebnis: 5 Prüfungen bestanden.**

1. Test-Extension lädt.
2. **Rechteck:** echte Mausauswahl im Overlay → `captureVisibleTab` → Zuschnitt
   **300 × 200 px**.
3. **Freihand:** echte Pfadzeichnung → Maske → volle Viewportgröße, Ecke transparent.
4. **Ganze Seite:** echte Scroll-/Capture-Schleife auf einer ca. 5200 px hohen Testseite mit
   Fixed Header, Sticky Navigation und Lazy Images → Ergebnis **1280 × 5214 px**,
   Scrollposition (420 px) exakt wiederhergestellt.
5. **Abbruch:** HUD-Abbruch während einer Full-Page-Aufnahme → kein Ergebnis-Tab,
   Scrollposition wiederhergestellt, `pending`-Store leer.

## 4. Manuelle Restprüfung in Chrome (empfohlen)

Diese Punkte lassen sich nicht zuverlässig automatisieren, weil sie die Browser-Oberfläche
betreffen:

- [ ] Installation über `chrome://extensions` → „Entpackte Erweiterung laden“.
- [ ] Klick auf das SCOPE-Symbol öffnet das echte Action-Popup.
- [ ] Tastenkürzel `Alt+Shift+S/A/F/P` in einer normalen Chrome-Sitzung.
- [ ] „Copy Text“ und „Copy Image“ in die Zwischenablage.
- [ ] Klick auf „Website“ öffnet die Original-URL.
- [ ] Ablauf nach 30 Tagen (Stempel in die Vergangenheit setzen und Bibliothek öffnen).
- [ ] Kürzelkonflikt mit einer anderen Erweiterung → Anpassung unter
      `chrome://extensions/shortcuts`.

## 5. Bekannte Testlücken

- Action-Popup und Chrome-interne Tastaturkommandos werden nicht automatisiert.
- Der Ablauf über echte 30 Tage wird nicht abgewartet; die Logik wird mit Zeitstempeln
  und gefälschten Ablaufdaten getestet.
- Die Zwischenablage wird nicht in der Automatisierung geprüft.
- Branded Chrome blockiert `--load-extension` in der Automatisierung; die E2E-Tests
  nutzen daher das mit Playwright gelieferte Chromium. Die Erweiterung ist Standard-MV3
  und für die manuelle Installation in Chrome vorgesehen.
- Ein echter Trade-off: Der Capture-E2E-Test verwendet eine Testkopie mit Host-Permission.
  Die Produktionsdatei wird separat auf minimale Berechtigungen geprüft.
