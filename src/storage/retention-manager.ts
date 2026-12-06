import {
  RETENTION_ALARM,
  RETENTION_ALARM_PERIOD_MINUTES,
  RETENTION_MS,
} from '@/shared/constants';
import type { StorageInfo } from '@/shared/types';
import { errorMessage } from '@/shared/utils';
import { deleteExpiredCaptures, getCaptureBytes, countCaptures, reconcileCaptures } from './capture-repository';
import { deleteStalePendingCaptures, getPendingBytes } from './pending-repository';

export function computeExpiresAt(createdAt: number): number {
  return createdAt + RETENTION_MS;
}

export function isExpired(expiresAt: number, now = Date.now()): boolean {
  return expiresAt <= now;
}

export interface CleanupReport {
  capturesDeleted: number;
  pendingDeleted: number;
  reconciled: number;
  failed: number;
  errors: string[];
}

export async function runRetentionCleanup(now = Date.now()): Promise<CleanupReport> {
  const report: CleanupReport = {
    capturesDeleted: 0,
    pendingDeleted: 0,
    reconciled: 0,
    failed: 0,
    errors: [],
  };
  try {
    const deleted = await deleteExpiredCaptures(now);
    report.capturesDeleted = deleted.deleted;
    report.failed += deleted.failed;
    if (deleted.failed > 0) report.errors.push(`${deleted.failed} Aufnahme(n) konnten nicht gelöscht werden.`);
  } catch (error) {
    report.failed += 1;
    report.errors.push(`Bereinigung fehlgeschlagen: ${errorMessage(error)}`);
  }
  try {
    report.pendingDeleted = await deleteStalePendingCaptures();
  } catch (error) {
    report.failed += 1;
    report.errors.push(`Ausstehende Aufnahmen konnten nicht bereinigt werden: ${errorMessage(error)}`);
  }
  try {
    report.reconciled = await reconcileCaptures();
  } catch (error) {
    report.failed += 1;
    report.errors.push(`Datenbank-Abgleich fehlgeschlagen: ${errorMessage(error)}`);
  }
  return report;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  let captureBytes = 0;
  let pendingBytes = 0;
  let captureCount = 0;
  try {
    [captureBytes, pendingBytes, captureCount] = await Promise.all([
      getCaptureBytes(),
      getPendingBytes(),
      countCaptures(),
    ]);
  } catch (error) {
    console.warn('[SCOPE] Speicherinformationen nicht verfügbar', error);
  }
  let quotaBytes: number | undefined;
  let usageBytes: number | undefined;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      quotaBytes = estimate.quota;
      usageBytes = estimate.usage;
    }
  } catch {
    // storage estimate is best effort only
  }
  return { captureCount, captureBytes, pendingBytes, quotaBytes, usageBytes };
}

export function ensureRetentionAlarm(): void {
  if (typeof chrome === 'undefined' || !chrome.alarms) return;
  chrome.alarms.create(RETENTION_ALARM, {
    periodInMinutes: RETENTION_ALARM_PERIOD_MINUTES,
  });
}

export function installRetentionAlarmListener(): void {
  if (typeof chrome === 'undefined' || !chrome.alarms) return;
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === RETENTION_ALARM) {
      void runRetentionCleanup().then((report) => {
        if (report.capturesDeleted || report.failed) {
          console.info('[SCOPE] Aufbewahrungs-Bereinigung', report);
        }
      });
    }
  });
}
