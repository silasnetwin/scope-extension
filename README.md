<div align="center">
  <img src="assets/logo.png" alt="SCOPE logo" width="128" />
  <h1>SCOPE</h1>
  <p><strong>Capture. Read. Keep.</strong></p>
  <p>A privacy-first screenshot & OCR Chrome extension. Capture any page, extract text locally, and keep everything on your device.</p>

  <p>
    <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-42B889?style=flat-square" />
    <img alt="Chrome | Edge | Brave" src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave-Compatible-4285F4?style=flat-square&logo=googlechrome&logoColor=white" />
    <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-171B1A?style=flat-square" />
    <img alt="Version" src="https://img.shields.io/badge/version-1.0.0-42B889?style=flat-square" />
  </p>
</div>

---

## Why SCOPE?

Most screenshot tools stop at the image. SCOPE goes further: it captures the exact area you care about, runs **offline OCR** (German + English) right inside the extension, reconstructs readable text/layout, and stores the result in a **private local library** that auto-expires after 30 days.

No cloud. No analytics. No tracking. No data leaves your browser.

> Fork of [silasnetwin/scope-extension](https://github.com/silasnetwin/scope-extension).

## Features

- **Three capture modes**
  - **Rectangle** - drag to select an area with a live size indicator (`Enter` to confirm, `Esc` to cancel).
  - **Freehand** - draw any shape; everything outside the selection becomes transparent.
  - **Full page** - controlled viewport-by-viewport capture with overlap correction, lazy-load pre-pass, sticky/fixed element handling, progress HUD, cancel, and scroll-position restore.
- **Local OCR (offline)**
  - Powered by [Tesseract.js](https://github.com/naptha/tesseract.js) running in a dedicated Web Worker (UI stays responsive).
  - Bundled German (`deu`) + English (`eng`) language data - works without an internet connection.
  - Produces clean plain text and a heuristic **Smart Layout** (headings, paragraphs, lists, tables, quotes, captions) from OCR coordinates.
- **Result workspace**
  - Screenshot preview with clickable OCR regions and zoom.
  - Editable extracted text (your edits never overwrite the original OCR output).
  - Click a text line to highlight its region on the screenshot (and vice versa).
  - Copy text/image, export, open the original source URL, and view capture metadata.
- **Export**
  - **PNG** - lossless, preserves transparency and original resolution.
  - **JPG** - configurable quality and background color for transparent areas.
  - **TXT** - plain text export (keeps your edits).
  - **Markdown** - reconstructed from Smart Layout.
- **Private library & retention**
  - Local gallery with preview, domain, date, mode, size, and OCR status.
  - Search, filter, sort, open source page, delete.
  - Storage usage overview (including browser quota).
  - **30-day retention**: captures get an `expiresAt` timestamp and are cleaned up automatically (alarm + startup + library open). Opening a capture never extends its lifetime.
- **Thoughtful UI**
  - Custom design with a mint accent, warm neutrals, and a polished **dark/light theme** (persistent).
  - Built with React, TypeScript, and Tailwind CSS.

## Privacy

SCOPE is built to be private by default:

- **No network requests** for OCR or analytics - Tesseract worker/core/WASM and language data are bundled inside the extension.
- **No host permissions** - SCOPE does not have access to all websites. It only accesses the active tab when *you* explicitly trigger a capture (`activeTab`).
- **No background browsing surveillance** - nothing runs on page load.
- **Local storage only** - captures and settings are stored in your browser (IndexedDB / extension storage).
- **Automatic cleanup** - captures expire after 30 days (and you can delete them anytime).

## Permissions

SCOPE requests only the permissions it needs:

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Access the current tab only after you explicitly start a capture. |
| `scripting` | Inject the selection overlay / full-page capture controller into the active tab. |
| `storage` | Save your settings (theme, OCR languages, image quality, export options). |
| `alarms` | Run periodic 30-day retention cleanup. |
| `downloads` | Save exported files (PNG/JPG/TXT/Markdown) to disk. |

> No `host_permissions`. No `<all_urls>`. No analytics.

## Installation

### Install from a release (recommended for users)

1. Download the latest `scope-v1.0.0.zip` from the [Releases](../../releases) page.
2. Unzip the archive.
3. Open `chrome://extensions` in Chrome (or `edge://extensions` in Edge / `brave://extensions` in Brave).
4. Enable **Developer mode** (top right).
5. Click **Load unpacked**.
6. Select the unzipped folder (the one containing `manifest.json`).

SCOPE will appear in your toolbar.

### Build from source (for developers)

**Prerequisites:** Node.js 20+ (tested with Node 26), npm, and Chromium 116+.

```bash
# Clone the repository
git clone https://github.com/syphon161/scope-extension.git
cd scope-extension

# Install dependencies
npm install

# Build the extension
npm run build

# Load the generated dist/ folder as an unpacked extension
```

Then open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the `dist/` folder.

## Usage

| Action | Default shortcut |
| --- | --- |
| Open SCOPE | `Alt+Shift+S` |
| Rectangle capture | `Alt+Shift+A` |
| Freehand capture | `Alt+Shift+F` |
| Full-page capture | `Alt+Shift+P` |

You can customize shortcuts at `chrome://extensions/shortcuts`.

**Typical flow:** open a page -> click the SCOPE icon -> choose a capture mode -> select/capture -> review & edit text in the result tab -> copy or export. Captures are saved to the local library and automatically removed after 30 days.

## Development

```bash
npm install          # Install dependencies
npm run dev          # Vite dev server (UI pages)
npm run build        # Prepare assets + build pages/background/content script into dist/
npm test             # Unit tests (Vitest)
npm run typecheck    # TypeScript type check
npm run release      # Build a release folder under release/scope-1.0.0
```

> Note: OCR language/worker assets are prepared by `scripts/prepare-assets.mjs` (runs automatically as `prebuild`). Icons are generated with `npm run icons`.

## Project Structure

```text
.
├── assets/                  # Repo branding (logo/icon)
├── docs/                    # Architecture, testing, limitations
├── public/                  # Extension manifest + static assets
│   ├── manifest.json        # Manifest V3 definition
│   └── icons/               # Generated extension icons (build step)
├── scripts/                 # Asset prep, icon generation, release helpers
├── src/
│   ├── background/          # Service worker & capture orchestration
│   ├── capture/             # In-page overlay, selection, full-page stitching
│   ├── export/              # PNG/JPG/TXT/Markdown export
│   ├── ocr/                 # Tesseract worker integration & layout reconstruction
│   ├── shared/              # Types, constants, messaging, utilities
│   ├── storage/             # IndexedDB repositories, settings, 30-day retention
│   ├── styles/              # Global styles / design tokens
│   └── ui/                  # Popup, Results, Library, Settings (React)
├── tests/                   # Unit tests
├── library.html             # Extension page entry
├── popup.html               # Popup entry
├── results.html             # Results entry
├── settings.html            # Settings entry
├── vite.config.ts           # UI build config
├── vite.background.config.ts
├── vite.content.config.ts
└── package.json
```

## Limitations

- Chrome/Chromium pages (`chrome://`, Web Store, extension pages) cannot be captured (browser restriction).
- Very long full-page captures may be downscaled depending on the selected image quality and canvas limits.
- OCR quality depends on font size, contrast, and page rendering.

See [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for more details.

## Contributing

Contributions are welcome. If you plan a larger change, please open an issue first to discuss the approach.

1. Fork the repo
2. Create a branch (`git checkout -b feat/my-improvement`)
3. Commit your changes
4. Open a Pull Request

## License

[MIT](LICENSE)
