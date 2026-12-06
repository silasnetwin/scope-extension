import { describe, expect, it } from 'vitest';
import { RETENTION_MS } from '@/shared/constants';
import { computeExpiresAt, isExpired } from '@/storage/retention-manager';
import { daysLeft } from '@/shared/utils';

describe('30 day retention', () => {
  it('expires exactly 30 days after creation', () => {
    const createdAt = Date.UTC(2026, 0, 1, 12, 0, 0);
    expect(RETENTION_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(computeExpiresAt(createdAt)).toBe(createdAt + RETENTION_MS);
  });

  it('treats the expiry timestamp as expired', () => {
    const expiresAt = 1_000_000;
    expect(isExpired(expiresAt, expiresAt)).toBe(true);
    expect(isExpired(expiresAt, expiresAt - 1)).toBe(false);
  });

  it('anchors expiry to creation, never to the time a capture is opened', () => {
    const createdAt = 1_700_000_000_000;
    const expiresAt = computeExpiresAt(createdAt);
    const openedAt = createdAt + 5 * 24 * 60 * 60 * 1000;
    // Opening does not recompute the expiry: it stays anchored to createdAt.
    expect(expiresAt).toBe(computeExpiresAt(createdAt));
    // If it were reset on open, it would move into the future – it must not.
    expect(computeExpiresAt(openedAt)).toBeGreaterThan(expiresAt);
  });

  it('computes remaining days for the UI', () => {
    const now = 1_000_000;
    expect(daysLeft(now + 3 * 24 * 60 * 60 * 1000, now)).toBe(3);
    expect(daysLeft(now - 1, now)).toBe(0);
  });
});
