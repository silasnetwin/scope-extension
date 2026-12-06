/**
 * Real Chrome end-to-end checks for SCOPE.
 *
 * Launches the bundled Chromium (headed, because Chrome extensions are not
 * supported by the headless shell), loads the built extension from dist/ and
 * exercises popup, settings, library, OCR (offline), text editing, full page
 * stitching, rectangle cropping and freehand masking.
 *
 * Run with: npm run test:e2e
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const artifacts = path.join(root, 'tests', 'artifacts', 'e2e');
mkdirSync(artifacts, { recursive: true });

const profile = mkdtempSync(path.join(tmpdir(), 'scope-e2e-'));
const consoleErrors = [];
const pageErrors = [];
const externalRequests = [];
let step = 0;
let context;

function ok(message) {
  step += 1;
  console.log(`  ✓ ${message}`);
}

async function openPage(relative) {
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${relative}: ${message.text()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(`${relative}: ${error.message}`));
  page.on('request', (request) => {
    const url = request.url();
    if (
      !url.startsWith('chrome-extension://') &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:') &&
      !url.startsWith('about:')
    ) {
      externalRequests.push(url);
    }
  });
  await page.goto(`chrome-extension://${extensionId}/${relative}`);
  return page;
}

async function idbRecord(page, id) {
  return page.evaluate(
    (captureId) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('scope-db');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('captures', 'readonly');
          const get = tx.objectStore('captures').get(captureId);
          get.onsuccess = () => resolve(get.result ?? null);
          get.onerror = () => reject(get.error);
        };
      }),
    id,
  );
}

let extensionId = '';

try {
  console.log('[SCOPE E2E] Chromium mit Extension starten …');
  context = await chromium.launchPersistentContext(profile, {
    headless: false,
    args: [
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-features=Translate',
    ],
  });
  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  extensionId = new URL(worker.url()).host;
  ok(`Extension geladen (${extensionId})`);

  // ---- Popup -------------------------------------------------------------
  const popup = await openPage('popup.html');
  await popup.waitForSelector('text=Rechteck');
  const popupText = await popup.locator('body').innerText();
  assert.match(popupText, /Ganze Seite/);
  assert.match(popupText, /Freihand/);
  assert.match(popupText, /Bibliothek/);
  await popup.screenshot({ path: path.join(artifacts, 'popup.png') });
  ok('Popup rendert alle drei Aufnahmemodi');
  await popup.close();

  // ---- Settings / theme persistence -------------------------------------
  const settings = await openPage('settings.html');
  await settings.waitForSelector('text=Darstellung');
  await settings.locator('button', { hasText: 'Hell' }).first().click();
  await settings.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await settings.reload();
  await settings.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  const storedTheme = await settings.evaluate(async () => {
    const stored = await chrome.storage.local.get('scope:settings');
    return stored['scope:settings']?.theme ?? null;
  });
  assert.equal(storedTheme, 'light');
  await settings.screenshot({ path: path.join(artifacts, 'settings-light.png'), fullPage: true });
  await settings.locator('button', { hasText: 'Dunkel' }).first().click();
  await settings.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  ok('Theme umschalten und persistent speichern (hell → Reload → dunkel)');

  // ---- Library empty state ----------------------------------------------
  const library = await openPage('library.html');
  await library.waitForSelector('text=Noch keine Aufnahmen');
  ok('Leere Bibliothek zeigt den Leerzustand');
  await library.screenshot({ path: path.join(artifacts, 'library-empty.png') });

  // ---- Seed a synthetic capture and run OCR offline ---------------------
  const seeded = await library.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1000, 400);
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 72px Arial';
    ctx.fillText('SCOPE OCR TEST', 60, 120);
    ctx.font = '52px Arial';
    ctx.fillText('German: Grosse Aepfel', 60, 230);
    ctx.fillText('English: Hello World', 60, 330);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const id = crypto.randomUUID();
    const now = Date.now();
    const record = {
      id,
      createdAt: now,
      expiresAt: now + 30 * 86400000,
      url: 'https://example.com/test',
      title: 'Synthetic OCR',
      image: blob,
      imageFormat: 'png',
      width: 1000,
      height: 400,
      ocrText: null,
      editedText: null,
      smartLayout: null,
      ocrLines: [],
      ocrStatus: 'pending',
      ocrLanguage: '',
      mode: 'rectangle',
      metadata: { domain: 'example.com', dpr: 1, viewportWidth: 1000, viewportHeight: 400, scrollX: 0, scrollY: 0 },
    };
    const summary = {
      id,
      createdAt: now,
      expiresAt: record.expiresAt,
      url: record.url,
      title: record.title,
      domain: 'example.com',
      mode: 'rectangle',
      width: 1000,
      height: 400,
      byteSize: blob.size,
      ocrStatus: 'pending',
      hasOcrText: false,
    };
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('scope-db');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['captures', 'capture-meta'], 'readwrite');
      tx.objectStore('captures').put(record);
      tx.objectStore('capture-meta').put(summary);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return { id, expiresAt: record.expiresAt };
  });

  await context.setOffline(true);
  const results = await openPage(`results.html?captureId=${seeded.id}`);
  await results.waitForFunction(
    () => {
      const textarea = document.querySelector('textarea');
      return Boolean(textarea && textarea.value.length > 10);
    },
    { timeout: 120_000 },
  );
  const ocrText = await results.locator('textarea').inputValue();
  assert.match(ocrText, /SCOPE/);
  assert.match(ocrText, /German/);
  assert.match(ocrText, /English/);
  ok('OCR läuft offline im echten Chrome (Tesseract Worker + lokale Sprachdaten)');
  await results.screenshot({ path: path.join(artifacts, 'results-ocr.png'), fullPage: true });

  await results.getByRole('button', { name: /Smart Layout/ }).click();
  await results.waitForSelector('text=Smart Layout');
  ok('Smart-Layout-Ansicht rendert erkannte Blöcke');
  await results.screenshot({ path: path.join(artifacts, 'results-layout.png'), fullPage: true });

  await results.getByRole('button', { name: 'Text', exact: true }).click();
  await results.locator('textarea').fill(`${ocrText}\n[bearbeitet]`);
  await results.waitForTimeout(1400);
  const edited = await idbRecord(results, seeded.id);
  assert.equal(String(edited.editedText).includes('[bearbeitet]'), true);
  assert.equal(String(edited.ocrText).includes('[bearbeitet]'), false);
  assert.equal(edited.expiresAt, seeded.expiresAt);
  await results.reload();
  await results.waitForFunction(
    () => document.querySelector('textarea')?.value.includes('[bearbeitet]') ?? false,
    { timeout: 60_000 },
  );
  ok('Bearbeiteter Text wird gespeichert, ohne das OCR-Original zu überschreiben');

  // ---- All four export formats actually download ------------------------
  const downloads = mkdtempSync(path.join(tmpdir(), 'scope-downloads-'));
  const cdp = await context.newCDPSession(results);
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloads,
    eventsEnabled: true,
  });
  const waitForDownload = async (extension) => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const file = readdirSync(downloads).find((name) => name.endsWith(extension));
      if (file) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        return path.join(downloads, file);
      }
      await results.waitForTimeout(200);
    }
    throw new Error(`Download ${extension} nicht gefunden`);
  };
  const exportButton = results.getByRole('button', { name: /Exportieren/ });
  for (const [label, extension] of [
    ['TXT', '.txt'],
    ['PNG', '.png'],
    ['JPG', '.jpg'],
    ['Markdown', '.md'],
  ]) {
    await results.waitForFunction(
      () => {
        const button = [...document.querySelectorAll('button')].find((item) =>
          item.textContent?.includes('Exportieren'),
        );
        return Boolean(button && !button.disabled);
      },
      { timeout: 20_000 },
    );
    await exportButton.click();
    const menuItem = results.getByRole('menuitem', { name: new RegExp(label) });
    await menuItem.waitFor({ state: 'visible' });
    await menuItem.click({ force: true });
    const file = await waitForDownload(extension);
    const content = readFileSync(file);
    assert.ok(content.length > 20, `${label} ist leer`);
    if (label === 'TXT') assert.match(content.toString('utf8'), /\[bearbeitet\]/);
    if (label === 'Markdown') assert.match(content.toString('utf8'), /SCOPE/);
    if (label === 'PNG') assert.deepEqual([...content.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    if (label === 'JPG') assert.deepEqual([...content.subarray(0, 2)], [0xff, 0xd8]);
  }
  ok('Alle vier Exportformate (PNG, JPG, TXT, Markdown) werden heruntergeladen');
  rmSync(downloads, { recursive: true, force: true });
  await results.close();
  await context.setOffline(false);

  // ---- Full page stitching through the pending pipeline ------------------
  const pendingId = await library.evaluate(async () => {
    const id = crypto.randomUUID();
    const now = Date.now();
    const pageHeight = 1600;
    const viewportHeight = 600;
    const frames = [];
    for (let index = 0; index < 3; index += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = viewportHeight;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = index === 0 ? '#ffffff' : '#f4f4f4';
      ctx.fillRect(0, 0, 800, viewportHeight);
      ctx.fillStyle = '#111111';
      ctx.font = 'bold 64px Arial';
      ctx.fillText(`FRAME ${index + 1}`, 60, 100);
      ctx.font = '44px Arial';
      ctx.fillText(`Stitched page part ${index + 1}`, 60, 190);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      frames.push({ index, scrollY: index * 500, blob });
    }
    const pending = {
      id,
      createdAt: now,
      mode: 'fullpage',
      url: 'https://example.com/long',
      title: 'Full Page Test',
      pageWidth: 800,
      pageHeight,
      viewportWidth: 800,
      viewportHeight,
      dpr: 1,
      scrollX: 0,
      scrollY: 0,
      frames: [],
    };
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('scope-db');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['pending', 'pending-frames'], 'readwrite');
      tx.objectStore('pending').put(pending);
      for (const frame of frames) {
        tx.objectStore('pending-frames').put({
          key: `${id}:${String(frame.index).padStart(5, '0')}`,
          pendingId: id,
          index: frame.index,
          scrollY: frame.scrollY,
          viewportHeight,
          dpr: 1,
          blob: frame.blob,
        });
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return id;
  });
  const stitched = await openPage(`results.html?pending=${pendingId}`);
  await stitched.waitForSelector('img[alt="Aufnahme"]', { timeout: 60_000 });
  const stitchedSize = await stitched.evaluate(() => {
    const img = document.querySelector('img[alt="Aufnahme"]');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  assert.deepEqual(stitchedSize, { width: 800, height: 1600 });
  ok('Full-Page-Frames werden zu 800 × 1600 px zusammengesetzt');
  await stitched.close();

  // ---- Rectangle crop through the pending pipeline ----------------------
  const rectId = await library.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 600);
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 56px Arial';
    ctx.fillText('RECTANGLE CROP', 140, 230);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const id = crypto.randomUUID();
    const now = Date.now();
    const pending = {
      id,
      createdAt: now,
      mode: 'rectangle',
      url: 'https://example.com/rect',
      title: 'Rectangle Test',
      screenshot: blob,
      selection: {
        mode: 'rectangle',
        rect: { x: 100, y: 100, width: 400, height: 200 },
        viewport: { width: 800, height: 600, dpr: 1, scrollX: 0, scrollY: 0 },
      },
      pageWidth: 800,
      pageHeight: 600,
      viewportWidth: 800,
      viewportHeight: 600,
      dpr: 1,
      scrollX: 0,
      scrollY: 0,
    };
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('scope-db');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('pending', 'readwrite');
      tx.objectStore('pending').put(pending);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return id;
  });
  const rectPage = await openPage(`results.html?pending=${rectId}`);
  await rectPage.waitForSelector('img[alt="Aufnahme"]', { timeout: 60_000 });
  const rectSize = await rectPage.evaluate(() => {
    const img = document.querySelector('img[alt="Aufnahme"]');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  assert.deepEqual(rectSize, { width: 400, height: 200 });
  ok('Rechteck-Auswahl wird auf 400 × 200 px zugeschnitten');
  await rectPage.close();

  // ---- Freehand masking --------------------------------------------------
  const freehandId = await library.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#42b889';
    ctx.fillRect(0, 0, 800, 600);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const id = crypto.randomUUID();
    const now = Date.now();
    const pending = {
      id,
      createdAt: now,
      mode: 'freehand',
      url: 'https://example.com/freehand',
      title: 'Freehand Test',
      screenshot: blob,
      selection: {
        mode: 'freehand',
        points: [
          { x: 100, y: 100 },
          { x: 600, y: 100 },
          { x: 600, y: 400 },
          { x: 100, y: 400 },
        ],
        viewport: { width: 800, height: 600, dpr: 1, scrollX: 0, scrollY: 0 },
      },
      pageWidth: 800,
      pageHeight: 600,
      viewportWidth: 800,
      viewportHeight: 600,
      dpr: 1,
      scrollX: 0,
      scrollY: 0,
    };
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('scope-db');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('pending', 'readwrite');
      tx.objectStore('pending').put(pending);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return id;
  });
  const freehandPage = await openPage(`results.html?pending=${freehandId}`);
  await freehandPage.waitForSelector('img[alt="Aufnahme"]', { timeout: 60_000 });
  const alpha = await freehandPage.evaluate(async () => {
    const img = document.querySelector('img[alt="Aufnahme"]');
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return {
      corner: ctx.getImageData(0, 0, 1, 1).data[3],
      center: ctx.getImageData(400, 300, 1, 1).data[3],
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  });
  assert.equal(alpha.width, 800);
  assert.equal(alpha.height, 600);
  assert.equal(alpha.corner, 0);
  assert.equal(alpha.center, 255);
  ok('Freihand-Auswahl maskiert außerhalb transparent (Ecke α=0, Mitte α=255)');
  await freehandPage.close();

  // ---- Library search and manual delete ---------------------------------
  await library.reload();
  await library.waitForSelector('article');
  const cardsBefore = await library.locator('article').count();
  assert.ok(cardsBefore >= 4, `erwartet ≥4 Karten, erhalten ${cardsBefore}`);
  await library.locator('input[placeholder*="suchen"]').fill('Synthetic OCR');
  await library.waitForTimeout(300);
  assert.equal(await library.locator('article').count(), 1);
  await library.locator('input[placeholder*="suchen"]').fill('');
  await library.waitForTimeout(300);
  await library.screenshot({ path: path.join(artifacts, 'library-filled.png'), fullPage: true });

  const firstCard = library.locator('article').first();
  await firstCard.hover();
  await firstCard.locator('button[title="Aufnahme löschen"]').click();
  // The dialog has an entry animation; force avoids clicking the backdrop while it moves.
  await library.getByRole('button', { name: 'Löschen', exact: true }).click({ force: true });
  await library.waitForTimeout(500);
  const cardsAfter = await library.locator('article').count();
  assert.equal(cardsAfter, cardsBefore - 1);
  ok('Bibliothek: Suche filtert und manuelles Löschen entfernt die Aufnahme');

  // ---- Popup shows recent captures -------------------------------------
  const popup2 = await openPage('popup.html');
  await popup2.waitForSelector('text=Zuletzt');
  await popup2.waitForTimeout(500);
  const recentText = await popup2.locator('body').innerText();
  assert.match(recentText, /Synthetic OCR|Rectangle Test|Freehand Test|Full Page Test/);
  ok('Popup listet zuletzt gespeicherte Aufnahmen');
  await popup2.close();

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(externalRequests, []);
  assert.deepEqual(consoleErrors, []);
  ok('Keine Seitenfehler, keine externen Netzwerk-Anfragen, keine Konsolenfehler');
  console.log(`\n[SCOPE E2E] ${step} Prüfungen erfolgreich. Screenshots: tests/artifacts/e2e/`);
} catch (error) {
  console.error('\n[SCOPE E2E] FEHLGESCHLAGEN:', error);
  const pages = context?.pages() ?? [];
  if (pages[0]) {
    await pages[0]
      .screenshot({ path: path.join(artifacts, 'failure.png'), fullPage: true })
      .catch(() => undefined);
  }
  console.error('Konsolenfehler:', consoleErrors);
  console.error('Seitenfehler:', pageErrors);
  console.error('Externe Anfragen:', externalRequests);
  process.exitCode = 1;
} finally {
  await context?.close().catch(() => undefined);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // profile may still be locked briefly
  }
}
