# SCOPE – Bekannte Einschränkungen

SCOPE 1.0.0 ist vollständig lokal und bewusst konservativ gebaut. Die folgenden
Einschränkungen sind technisch bedingt oder bewusste Designentscheidungen.

## Aufnahme

- **Full Page erfasst die Viewport-Breite**, nicht horizontalen Überlauf einer Seite.
  Seiten, die breiter als der Viewport sind, werden in der sichtbaren Breite aufgenommen.
- **Canvas-Grenzen:** Sehr lange Seiten werden entsprechend der Einstellung
  „Bildqualität“ herunterskaliert. Bei extremer Höhe erscheint eine verständliche
  Fehlermeldung statt eines Absturzes. Maximal 120 Frames pro Aufnahme.
- **Fixed-/Sticky-Heuristik:** Fixed-Elemente werden nach dem ersten Frame versteckt,
  Sticky-Elemente nur, wenn sie gerade „kleben“. Bei ungewöhnlichen Layouts können
  Elemente fehlen oder doppelt erscheinen.
- **Lazy Loading** wird durch einen Vorlauf ausgelöst und mit Timeouts abgewartet.
  Benutzerdefinierte Lazy-Loader oder unendlich ladende Seiten können unvollständig sein.
- **Dynamische Inhalte** (Animationen, Karussells, nachladende Listen) können zwischen
  den Frames wechseln und Nähte erzeugen.
- **Scroll-Hijacking / virtualisierte Listen** können das kontrollierte Durchscrollen
  erschweren; es erscheint ggf. eine Warnung an der Aufnahme.
- **Geschützte Seiten:** `chrome://`, der Chrome Web Store, Erweiterungsseiten und
  ähnliche Ziele können nicht erfasst werden. SCOPE zeigt dafür eine klare Meldung.
- PDF-Viewer und Seiten mit speziellen eingebetteten Plugins können leer oder
  eingeschränkt erscheinen.

## OCR

- Die Erkennungsgenauigkeit hängt von Bildqualität, Schriftart, Kontrast, Sprache und
  Layout ab. Tesseract liefert bei dekorativen Schriften oder sehr kleiner Schrift
  ungenauere Ergebnisse.
- Mitgeliefert sind **Deutsch und Englisch**. Weitere Sprachen benötigen zusätzliche
  `traineddata`-Dateien im Paket.
- Der lokale Core ist der **SIMD-LSTM**-Build; Chrome ≥ 116 wird vorausgesetzt.
- OCR läuft seriell pro Ergebnisseite. Mehrere gleichzeitige OCR-Läufe in verschiedenen
  Tabs sind möglich, teilen sich aber die CPU.
- Tesseract cached Sprachdaten in IndexedDB; dieser Cache ist nicht Teil der
  SCOPE-Aufnahmen und wird im Speicherkärtchen nicht separat ausgewiesen.

## Smart Layout

- Die Layout-Rekonstruktion ist eine **Heuristik** auf Basis von OCR-Koordinaten.
  Genauigkeit wird nicht garantiert.
- Mehrspaltige Layouts, verschachtelte Tabellen, Formulare und grafisch aufwendige
  Designs können falsch gruppiert werden. Der reine Text bleibt immer vollständig.
- Es wird nie Text erfunden; höchstens falsch gruppiert oder als Markdown formatiert.

## Speicherung

- **30-Tage-Bereinigung** läuft stündlich per Alarm sowie bei Browser-Start und
  Bibliotheksöffnung. Ist der Browser über den Ablauf hinaus geschlossen, werden die
  Daten beim nächsten Start entfernt – nicht exakt zu Ablaufzeitpunkt.
- **Keine Synchronisierung, kein Backup:** Die Bibliothek liegt nur in diesem
  Browserprofil. Löschen von Browserdaten löscht auch die Aufnahmen.
- **Exporte außerhalb der Erweiterung** werden nicht automatisch gelöscht.
- Bei Erschöpfung des Browser-Speichers kann das Speichern fehlschlagen; SCOPE zeigt
  dann eine verständliche Fehlermeldung.

## Bedienung

- **Tastenkürzel** können mit anderen Erweiterungen kollidieren. Chrome zeigt sie dann
  als nicht belegt; unter `chrome://extensions/shortcuts` anpassbar.
- **Copy Image** hängt von der Zwischenablage-Unterstützung des Systems ab.
- Es gibt nur die mitgelieferten Sprachen und ein festes Mint-Akzentdesign; keine
  freie Akzentwahl.
- Kein Chrome-Web-Store-Paket; Installation erfolgt als entpackte Erweiterung.
