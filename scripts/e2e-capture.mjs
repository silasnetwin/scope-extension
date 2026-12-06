/**
 * Real capture-engine E2E test.
 *
 * Chrome action popups cannot be driven by automation, so this test uses a
 * temporary copy of the build with a test-only <all_urls> host permission
 * (production keeps activeTab only). Everything else – overlay, selection,
 * captureVisibleTab, full page scrolling, stitching, cancel and scroll
 * restoration – is the real shipped code.
 *
 * Run with: npm run test:e2e:capture
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const artifacts = path.join(root, 'tests', 'artifacts', 'e2e');
mkdirSync(artifacts, { recursive: true });

const extensionDir = mkdtempSync(path.join(tmpdir(), 'scope-ext-'));
const profile = mkdtempSync(path.join(tmpdir(), 'scope-capture-profile-'));
let context;
let server;
let step = 0;

function ok(message) {
  step += 1;
  console.log(`  ✓ ${message}`);
}

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function testPageHtml() {
  const sections = Array.from({ length: 9 })
    .map(
      (_, index) => `
      <section>
        <h2>Abschnitt ${index + 1}</h2>
        <p>Dies ist ein längerer Testabsatz für die Full-Page-Aufnahme. SCOPE muss alle
        Viewports lückenlos zusammensetzen und dabei Sticky-Elemente nicht mehrfach einfügen.
        Abschnitt ${index + 1} enthält außerdem ein verzögert geladenes Bild.</p>
        <img loading="lazy" src="/pixel.png?i=${index}" width="160" height="90" alt="Lazy ${index}">
        <div class="spacer"></div>
      </section>`,
    )
    .join('');
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>SCOPE Capture Testseite</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; font-family: Arial, sans-serif; background:#fafafa; color:#111; }
  .fixed-header { position:fixed; top:0; left:0; right:0; height:64px; background:#171b1a; color:#fff;
    display:flex; align-items:center; padding:0 24px; font-weight:bold; letter-spacing:.08em; z-index:20; }
  .fixed-spacer { height:64px; }
  .sticky-nav { position:sticky; top:64px; z-index:10; background:#42b889; color:#082017;
    padding:12px 24px; font-weight:bold; }
  section { max-width:920px; padding:24px 32px; }
  h1 { font-size:42px; } h2 { font-size:30px; margin-top:8px; }
  p { font-size:20px; line-height:1.6; }
  .spacer { height:220px; }
</style></head>
<body>
  <div class="fixed-header">SCOPE TEST HEADER</div>
  <div class="fixed-spacer"></div>
  <div class="sticky-nav">Sticky Navigation – nur einmal im Ergebnis</div>
  <section><h1>Full Page Capture Test</h1><p>Diese Seite ist absichtlich länger als mehrere Viewports.</p></section>
  ${sections}
</body></html>`;
}

try {
  console.log('[SCOPE Capture E2E] Test-Extension und Testseite vorbereiten …');
  cpSync(dist, extensionDir, { recursive: true });
  const manifestPath = path.join(extensionDir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.host_permissions = ['<all_urls>'];
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  server = http.createServer((request, response) => {
    if (request.url?.startsWith('/pixel.png')) {
      response.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      response.end(PIXEL_PNG);
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(testPageHtml());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  context = await chromium.launchPersistentContext(profile, {
    headless: false,
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const extensionId = new URL(worker.url()).host;
  ok(`Test-Extension geladen (${extensionId})`);

  const testPage = await context.newPage();
  await testPage.goto(`http://127.0.0.1:${port}/`);
  await testPage.waitForLoadState('load');
  const viewport = await testPage.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio,
    pageHeight: document.documentElement.scrollHeight,
  }));
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  const startCapture = async (mode) => {
    await testPage.bringToFront();
    await popup.evaluate(
      (captureMode) => chrome.runtime.sendMessage({ type: 'scope:start-capture', mode: captureMode }),
      mode,
    );
  };

  const waitForResults = async (timeout = 120_000) => {
    const page = await context.waitForEvent('page', {
      predicate: (candidate) => candidate.url().includes('results.html'),
      timeout,
    });
    await page.waitForFunction(() => window.location.search.includes('captureId'), { timeout });
    await page.waitForSelector('img[alt="Aufnahme"]', { timeout });
    const captureId = await page.evaluate(() => new URLSearchParams(window.location.search).get('captureId'));
    const record = await page.evaluate(
      (id) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('scope-db');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('captures', 'readonly');
            const get = tx.objectStore('captures').get(id);
            get.onsuccess = () => {
              const value = get.result;
              resolve(
                value
                  ? { mode: value.mode, width: value.width, height: value.height, title: value.title }
                  : null,
              );
            };
            get.onerror = () => reject(get.error);
          };
        }),
      captureId,
    );
    return { page, record };
  };

  // ---- Rectangle capture -------------------------------------------------
  await testPage.evaluate(() => window.scrollTo(0, 0));
  await startCapture('rectangle');
  await testPage.waitForSelector('.scope-toolbar', { timeout: 10_000 });
  await testPage.mouse.move(120, 140);
  await testPage.mouse.down();
  await testPage.mouse.move(420, 340, { steps: 6 });
  await testPage.mouse.up();
  await testPage.screenshot({ path: path.join(artifacts, 'capture-rectangle-overlay.png') });
  const rectanglePromise = waitForResults(60_000);
  await testPage.keyboard.press('Enter');
  const rectangle = await rectanglePromise;
  assert.equal(rectangle.record.mode, 'rectangle');
  assert.ok(Math.abs(rectangle.record.width - 300 * viewport.dpr) <= 3, `Breite ${rectangle.record.width}`);
  assert.ok(Math.abs(rectangle.record.height - 200 * viewport.dpr) <= 3, `Höhe ${rectangle.record.height}`);
  ok(`Rechteck-Aufnahme erzeugt ${rectangle.record.width} × ${rectangle.record.height} px`);
  await rectangle.page.close();

  // ---- Freehand capture --------------------------------------------------
  await testPage.bringToFront();
  await startCapture('freehand');
  await testPage.waitForSelector('.scope-canvas:not(.hidden)', { timeout: 10_000 });
  await testPage.mouse.move(300, 200);
  await testPage.mouse.down();
  await testPage.mouse.move(700, 220, { steps: 8 });
  await testPage.mouse.move(680, 480, { steps: 8 });
  await testPage.mouse.move(280, 460, { steps: 8 });
  await testPage.mouse.move(300, 200, { steps: 8 });
  await testPage.mouse.up();
  await testPage.screenshot({ path: path.join(artifacts, 'capture-freehand-overlay.png') });
  const freehandPromise = waitForResults(60_000);
  await testPage.keyboard.press('Enter');
  const freehand = await freehandPromise;
  assert.equal(freehand.record.mode, 'freehand');
  assert.equal(freehand.record.width, Math.round(viewport.width * viewport.dpr));
  assert.equal(freehand.record.height, Math.round(viewport.height * viewport.dpr));
  const freehandAlpha = await freehand.page.evaluate(async () => {
    const img = document.querySelector('img[alt="Aufnahme"]');
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return {
      corner: ctx.getImageData(0, 0, 1, 1).data[3],
      center: ctx.getImageData(Math.floor(img.naturalWidth / 2), Math.floor(img.naturalHeight / 2), 1, 1)
        .data[3],
    };
  });
  assert.equal(freehandAlpha.corner, 0);
  assert.equal(freehandAlpha.center, 255);
  ok('Freihand-Aufnahme erzeugt transparente Maske (Ecke α=0)');
  await freehand.page.close();

  // ---- Full page capture -------------------------------------------------
  await testPage.bringToFront();
  await testPage.evaluate(() => window.scrollTo(0, 420));
  const scrollBefore = await testPage.evaluate(() => window.scrollY);
  await startCapture('fullpage');
  await testPage.waitForSelector('.scope-hud', { timeout: 10_000 });
  await testPage.screenshot({ path: path.join(artifacts, 'capture-fullpage-hud.png') });
  const fullpage = await waitForResults(120_000);
  assert.equal(fullpage.record.mode, 'fullpage');
  const pageHeight = await testPage.evaluate(() => document.documentElement.scrollHeight);
  assert.ok(
    Math.abs(fullpage.record.height - pageHeight) <= pageHeight * 0.12,
    `Höhe ${fullpage.record.height} vs. Seite ${pageHeight}`,
  );
  const scrollAfter = await testPage.evaluate(() => window.scrollY);
  assert.ok(Math.abs(scrollAfter - scrollBefore) <= 4, `Scroll ${scrollAfter} statt ${scrollBefore}`);
  ok(
    `Full-Page-Aufnahme: ${fullpage.record.width} × ${fullpage.record.height} px, Scrollposition wiederhergestellt`,
  );
  await fullpage.page.close();

  // ---- Cancel a full page capture ---------------------------------------
  await testPage.bringToFront();
  await testPage.evaluate(() => window.scrollTo(0, 300));
  const beforeCancel = await testPage.evaluate(() => window.scrollY);
  const resultsCountBefore = context.pages().filter((page) => page.url().includes('results.html')).length;
  await startCapture('fullpage');
  await testPage.waitForSelector('.scope-hud', { timeout: 10_000 });
  await testPage.locator('.scope-hud [data-action="cancel"]').click();
  await testPage.waitForSelector('.scope-hud', { state: 'detached', timeout: 45_000 });
  await testPage.waitForTimeout(1200);
  const resultsCountAfter = context.pages().filter((page) => page.url().includes('results.html')).length;
  assert.equal(resultsCountAfter, resultsCountBefore);
  const scrollAfterCancel = await testPage.evaluate(() => window.scrollY);
  assert.ok(Math.abs(scrollAfterCancel - beforeCancel) <= 4);
  const pendingCount = await popup.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('scope-db');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('pending', 'readonly');
          const count = tx.objectStore('pending').count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => reject(count.error);
        };
      }),
  );
  assert.equal(pendingCount, 0);
  ok('Full-Page-Aufnahme lässt sich abbrechen, Scrollposition und Speicher werden bereinigt');

  console.log(`\n[SCOPE Capture E2E] ${step} Prüfungen erfolgreich.`);
} catch (error) {
  console.error('\n[SCOPE Capture E2E] FEHLGESCHLAGEN:', error);
  process.exitCode = 1;
} finally {
  await context?.close().catch(() => undefined);
  if (server) await new Promise((resolve) => server.close(resolve));
  for (const dir of [extensionDir, profile]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // directory may still be locked briefly
    }
  }
}
