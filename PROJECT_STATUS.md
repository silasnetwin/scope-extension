# SCOPE – Projektstatus

**Stand:** 6. Dezember 2026
**Version:** 1.0.0
**Phase:** 7 – QA & Release (abgeschlossen)
**Build:** `release/scope-1.0.0` (erstellt mit `npm run release`)

## Kurzfassung

SCOPE 1.0.0 ist implementiert, gebaut und in echtem Chromium getestet. Alle drei
Aufnahmemodi funktionieren, OCR läuft offline mit Deutsch und Englisch, die
Ergebnisseite erlaubt Bearbeitung und alle vier Exporte, die Bibliothek verwaltet
Aufnahmen mit 30-Tage-Ablauf, und die E2E-Tests zeigen keine externen
Netzwerkanfragen. Es ist kein Mockup und keine UI-Demonstration.

## Abgeschlossene Funktionen

### Foundation
- Manifest V3, TypeScript, React, Vite, Tailwind 4, eigenes Designsystem.
- Popup, Service Worker, vier HTML-Einstiegspunkte, drei Build-Ziele.
- Dark-/Light-Theme mit Persistenz und Systemmodus.

### Capture Engine
- Rechteck-Auswahl mit Live-Größe, Clamping, Bestätigen/Abbrechen.
- Freihand-Auswahl mit geschlossenem Polygon und transparenter Maske.
- Full Page: Lazy-Load-Vorlauf, Scrollbar-Ausblendung, Fixed-/Sticky-Behandlung,
  überlappungskorrigiertes Zusammensetzen, Fortschritt, Abbruch, Scroll-Restore.
- Canvas-Limit-Erkennung und qualitätsabhängige Skalierung.
- Verständliche Fehler bei nicht unterstützten Seiten und fehlgeschlagenen Screenshots.

### OCR
- Tesseract.js 7 im Web Worker, lokal mitgelieferter SIMD-LSTM-Core und deu/eng-Daten.
- Offline-Betrieb im echten Chrome nachgewiesen.
- Plain Text mit Zeilen-Offsets, Smart Layout mit Überschriften, Absätzen, Listen,
  Tabellen, Spalten und Markdown.

### Ergebnis-Workspace
- Screenshot-Vorschau, Zoom, klickbare OCR-Boxen, Verknüpfung Box ↔ Textzeile.
- Editierbarer Text, Autosave, Original-Wiederherstellung, OCR-Wiederholung.
- Copy Text, Copy Image, Exportmenü, Original-Website, Metadaten, Theme.

### Export
- PNG verlustfrei, JPG mit Qualität und Hintergrund, TXT, Markdown.
- Alle vier Formate im E2E-Test tatsächlich heruntergeladen und geprüft.

### Speicher & Bibliothek
- IndexedDB mit getrennten Stores für Aufnahmen, Metadaten, Pending und Frames.
- 30-Tage-Ablauf, stündlicher Alarm, Cleanup bei Start und Bibliotheksöffnung,
  manuelles Löschen, „Alle löschen“, Speicheranzeige.
- Bibliothek mit Vorschau, Suche, Filter, Sortierung, „Mehr laden“, Löschen und
  Originallink.

### Einstellungen & Shortcuts
- Theme, JPG-Qualität, JPEG-Hintergrund, Bildqualität, OCR-Sprachen, Speicher,
  Tastenkürzel-Übersicht und Datenschutzübersicht.
- Vier Chrome-Commands (`Alt+Shift+S/A/F/P`), anpassbar unter
  `chrome://extensions/shortcuts`.

## Definition of Done (18 Punkte)

| # | Kriterium | Status | Nachweis |
| --- | --- | --- | --- |
| 1 | In Chrome installierbar | Erfüllt | Automatisiert in Chromium geladen; Anleitung für Chrome-UI in README |
| 2 | Alle drei Capture-Modi funktionieren | Erfüllt | Capture-E2E: Rechteck 300×200, Freihand, Full Page |
| 3 | Full Page setzt mehrere Viewports zusammen | Erfüllt | 1280 × 5214 px aus mehreren Frames |
| 4 | Scrollposition wird wiederhergestellt | Erfüllt | 420 px vor/nach der Aufnahme |
| 5 | Lokale OCR Deutsch + Englisch | Erfüllt | E2E mit deu+eng, kombinierter Text erkannt |
| 6 | OCR funktioniert offline | Erfüllt | E2E mit deaktiviertem Netzwerk |
| 7 | Smart Layout und Plain Text | Erfüllt | E2E-Ansicht + 7 Layout-Unit-Tests |
| 8 | Ergebnisse bearbeitbar und kopierbar | Erfüllt (Copy manuell) | Bearbeiten/Autosave/Reload E2E; Copy-Buttons implementiert |
| 9 | Alle vier Exportformate | Erfüllt | Vier echte Downloads im E2E geprüft |
| 10 | Bildqualitätseinstellungen wirken | Erfüllt | JPEG-Qualität/Hintergrund im Canvas-Test; Flächenlimit im Stitcher |
| 11 | History dauerhaft innerhalb 30 Tagen | Erfüllt | IndexedDB-Tests + Bibliotheks-E2E |
| 12 | Abgelaufene Aufnahmen werden gelöscht | Erfüllt | Cleanup-Test mit abgelaufenem Datensatz; Alarm/Start/Bibliothek |
| 13 | Dark und Light Mode | Erfüllt | Theme-E2E inkl. Reload |
| 14 | Tastenkürzel funktionieren | Implementiert, manuell zu prüfen | 4 Commands im Manifest; Browser-Shortcuts nicht automatisierbar |
| 15 | Original-Website kann geöffnet werden | Implementiert, manuell zu prüfen | Links in Ergebnis und Bibliothek vorhanden |
| 16 | Keine ungewollte Datenübertragung | Erfüllt | E2E: keine externen Netzwerkanfragen |
| 17 | Keine kritischen Fehler | Erfüllt | 67 Unit-Tests + 19 Chrome-E2E-Prüfungen, keine Konsolen-/Seitenfehler |
| 18 | Sauberer Produktionsbuild | Erfüllt | `npm run build` und `npm run release` |

## Testergebnisse

- **Unit:** 12 Dateien, **67 Tests bestanden** (`npm test`).
- **Chrome-E2E:** **14 Prüfungen bestanden** (`npm run test:e2e`).
- **Capture-E2E:** **5 Prüfungen bestanden** (`npm run test:e2e:capture`).
- Details und Testlücken: [docs/TESTING.md](docs/TESTING.md).

## Bekannte Probleme / Einschränkungen

Keine blockierenden Fehler bekannt. Wichtige Einschränkungen:

- Full Page erfasst nur die Viewport-Breite.
- Sehr lange Seiten werden ggf. herunterskaliert; maximal 120 Frames.
- Fixed-/Sticky- und Lazy-Load-Behandlung ist heuristisch.
- Smart Layout ist eine Heuristik ohne Genauigkeitsgarantie.
- Nur Deutsch und Englisch als OCR-Sprachen.
- Keine Synchronisierung; Bibliothek hängt am Browserprofil.
- Tastenkürzel und Zwischenablage wurden nicht automatisiert getestet.

Vollständige Liste: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Nächste Schritte (optional)

- Weitere OCR-Sprachen über zusätzliche `traineddata`-Dateien.
- Horizontales Full-Page-Capturing für breite Seiten.
- Virtuelle Listen und Scroll-Hijacking robuster behandeln.
- Chrome-Web-Store-Paket und Signierung.
- Manuelle Abnahme der Browser-Oberflächenpunkte (Popup-Klick, Shortcuts, Clipboard)
  in einer normalen Chrome-Installation.

## Lieferumfang

- Quellcode in `src/`, `tests/`, `scripts/`
- Produktionsbuild in `dist/` und `release/scope-1.0.0`
- [README.md](README.md) mit Installation und Benutzung
- [Architektur](docs/ARCHITECTURE.md), [Testbericht](docs/TESTING.md),
  [Einschränkungen](docs/LIMITATIONS.md)
- E2E-Screenshots unter `tests/artifacts/e2e/`
