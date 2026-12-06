// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import type { CaptureRecord, PendingCapture } from '@/shared/types';
import { DB_NAME, RETENTION_MS } from '@/shared/constants';
import { closeDatabase } from '@/storage/database';
import {
  clearCaptures,
  deleteCapture,
  deleteExpiredCaptures,
  getCapture,
  getCaptureSummary,
  listCaptureSummaries,
  saveCapture,
  updateCapture,
} from '@/storage/capture-repository';
import {
  appendPendingFrame,
  deletePendingCapture,
  getPendingBytes,
  listPendingFrames,
  savePendingCapture,
} from '@/storage/pending-repository';

function makeRecord(overrides: Partial<CaptureRecord> = {}): CaptureRecord {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    createdAt: now,
    expiresAt: now + RETENTION_MS,
    url: 'https://example.com/page',
    title: 'Beispielseite',
    image: new Blob(['fake-image-bytes'], { type: 'image/png' }),
    imageFormat: 'png',
    width: 1200,
    height: 800,
    ocrText: 'Hallo Welt',
    editedText: null,
    smartLayout: null,
    ocrLines: [],
    ocrStatus: 'done',
    ocrLanguage: 'deu',
    mode: 'rectangle',
    metadata: {
      domain: 'example.com',
      dpr: 1,
      viewportWidth: 1200,
      viewportHeight: 800,
      scrollX: 0,
      scrollY: 0,
    },
    ...overrides,
  };
}

beforeEach(async () => {
  await closeDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
});

describe('capture repository (IndexedDB)', () => {
  it('stores and reads a capture with its metadata summary', async () => {
    const record = makeRecord();
    await saveCapture(record);
    const loaded = await getCapture(record.id);
    expect(loaded?.title).toBe('Beispielseite');
    expect(loaded?.image.size).toBe(record.image.size);
    const summary = await getCaptureSummary(record.id);
    expect(summary).toMatchObject({
      id: record.id,
      domain: 'example.com',
      mode: 'rectangle',
      hasOcrText: true,
      byteSize: record.image.size,
    });
  });

  it('keeps the original OCR text when the edited text is saved', async () => {
    const record = makeRecord();
    await saveCapture(record);
    const updated = await updateCapture(record.id, { editedText: 'Bearbeitet' });
    expect(updated?.editedText).toBe('Bearbeitet');
    expect(updated?.ocrText).toBe('Hallo Welt');
    expect(updated?.expiresAt).toBe(record.expiresAt);
  });

  it('lists captures newest first', async () => {
    const older = makeRecord({ createdAt: 1000, expiresAt: 1000 + RETENTION_MS });
    const newer = makeRecord({ createdAt: 2000, expiresAt: 2000 + RETENTION_MS });
    await saveCapture(older);
    await saveCapture(newer);
    const list = await listCaptureSummaries();
    expect(list.map((item) => item.id)).toEqual([newer.id, older.id]);
  });

  it('deletes a capture from both stores', async () => {
    const record = makeRecord();
    await saveCapture(record);
    await deleteCapture(record.id);
    expect(await getCapture(record.id)).toBeUndefined();
    expect(await getCaptureSummary(record.id)).toBeUndefined();
  });

  it('deletes only expired captures', async () => {
    const now = Date.now();
    const expired = makeRecord({ expiresAt: now - 1 });
    const alive = makeRecord({ expiresAt: now + RETENTION_MS });
    await saveCapture(expired);
    await saveCapture(alive);
    const result = await deleteExpiredCaptures(now);
    expect(result.deleted).toBe(1);
    expect(await getCapture(expired.id)).toBeUndefined();
    expect(await getCapture(alive.id)).toBeDefined();
  });

  it('clears all captures', async () => {
    await saveCapture(makeRecord());
    await saveCapture(makeRecord());
    expect(await clearCaptures()).toBe(2);
    expect(await listCaptureSummaries()).toEqual([]);
  });
});

describe('pending capture repository', () => {
  it('stores viewport frames separately and removes them with the pending capture', async () => {
    const pending: PendingCapture = {
      id: 'pending-1',
      createdAt: Date.now(),
      mode: 'fullpage',
      url: 'https://example.com',
      title: 'Lang',
      pageWidth: 800,
      pageHeight: 1600,
      viewportWidth: 800,
      viewportHeight: 800,
      dpr: 1,
      scrollX: 0,
      scrollY: 0,
    };
    await savePendingCapture(pending);
    await appendPendingFrame({
      pendingId: pending.id,
      index: 1,
      scrollY: 800,
      viewportHeight: 800,
      dpr: 1,
      blob: new Blob(['second'], { type: 'image/png' }),
    });
    await appendPendingFrame({
      pendingId: pending.id,
      index: 0,
      scrollY: 0,
      viewportHeight: 800,
      dpr: 1,
      blob: new Blob(['first'], { type: 'image/png' }),
    });
    const frames = await listPendingFrames(pending.id);
    expect(frames.map((frame) => frame.index)).toEqual([0, 1]);
    expect(await getPendingBytes()).toBeGreaterThan(0);
    await deletePendingCapture(pending.id);
    expect(await listPendingFrames(pending.id)).toEqual([]);
  });
});
