import { createWorker, OEM, type Worker } from 'tesseract.js';
import type { OcrLanguage, OcrProgress, OcrResult } from '@/shared/types';
import { clamp, errorMessage } from '@/shared/utils';
import { languageString, verifyLanguageAssets } from './language-manager';
import { parseOcrResult } from './parse-result';

export class OcrError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'OcrError';
  }
}

let worker: Worker | null = null;
let workerLanguage = '';
let queue: Promise<unknown> = Promise.resolve();

function runtimeUrl(path: string): string {
  return chrome.runtime.getURL(path);
}

function mapProgress(message: { status: string; progress: number }): OcrProgress {
  const status = message.status ?? '';
  let label = 'OCR läuft';
  if (status.includes('loading tesseract core')) label = 'OCR-Engine wird geladen';
  else if (status.includes('initializing tesseract')) label = 'OCR-Engine wird initialisiert';
  else if (status.includes('loading language traineddata')) label = 'Sprachdaten werden geladen';
  else if (status.includes('initializing api')) label = 'Sprachmodell wird vorbereitet';
  else if (status.includes('recognizing text')) label = 'Text wird erkannt';
  return { status: label, progress: clamp(Number(message.progress) || 0, 0, 1) };
}

async function terminateWorker(): Promise<void> {
  if (!worker) return;
  const current = worker;
  worker = null;
  workerLanguage = '';
  try {
    await current.terminate();
  } catch (error) {
    console.warn('[SCOPE] OCR-Worker konnte nicht beendet werden', error);
  }
}

async function getWorker(
  languages: OcrLanguage[],
  onProgress?: (progress: OcrProgress) => void,
): Promise<Worker> {
  const language = languageString(languages);
  if (worker && workerLanguage === language) return worker;
  await terminateWorker();

  const check = await verifyLanguageAssets(languages);
  if (!check.ok) {
    throw new OcrError(
      `Sprachdatei fehlt: ${check.missing.join(', ')}. Bitte SCOPE neu installieren oder die Sprache in den Einstellungen ändern.`,
    );
  }

  try {
    const created = await createWorker(language, OEM.LSTM_ONLY, {
      workerPath: runtimeUrl('tesseract/worker.min.js'),
      corePath: runtimeUrl('tesseract/tesseract-core-simd-lstm.wasm.js'),
      langPath: runtimeUrl('tessdata'),
      workerBlobURL: false,
      logger: (message) => onProgress?.(mapProgress(message)),
    });
    await created.setParameters({ preserve_interword_spaces: '1' });
    worker = created;
    workerLanguage = language;
    return created;
  } catch (error) {
    await terminateWorker();
    throw new OcrError(
      `Die OCR-Engine konnte nicht gestartet werden: ${errorMessage(error)}`,
      { cause: error },
    );
  }
}

/**
 * Runs OCR on an image. Tesseract itself executes in a dedicated Web Worker,
 * so the UI thread never blocks. Calls are serialized.
 */
export async function recognizeImage(
  image: Blob,
  languages: OcrLanguage[],
  onProgress?: (progress: OcrProgress) => void,
): Promise<OcrResult> {
  const task = queue.then(async () => {
    const activeWorker = await getWorker(languages, onProgress);
    try {
      const result = await activeWorker.recognize(
        image,
        {},
        { text: true, blocks: true },
      );
      return parseOcrResult(
        result.data as unknown as { blocks?: unknown; confidence?: number },
        languageString(languages),
      );
    } catch (error) {
      throw new OcrError(`Die Texterkennung ist fehlgeschlagen: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  });
  queue = task.catch(() => undefined);
  return task;
}

export async function terminateOcr(): Promise<void> {
  await queue.catch(() => undefined);
  await terminateWorker();
}
