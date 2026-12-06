// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(
  readFileSync(path.join(process.cwd(), 'public', 'manifest.json'), 'utf8'),
) as Record<string, unknown>;

describe('extension manifest', () => {
  it('uses Manifest V3 with a module service worker', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.background).toEqual({ service_worker: 'background.js', type: 'module' });
  });

  it('requests only the documented permissions', () => {
    expect([...(manifest.permissions as string[])].sort()).toEqual(
      ['activeTab', 'alarms', 'downloads', 'scripting', 'storage'].sort(),
    );
  });

  it('never requests broad host permissions', () => {
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
  });

  it('declares the four capture commands', () => {
    const commands = manifest.commands as Record<string, unknown>;
    expect(Object.keys(commands).sort()).toEqual(
      ['capture-freehand', 'capture-fullpage', 'capture-rectangle', 'open-scope'].sort(),
    );
  });

  it('allows wasm for local OCR while keeping the CSP restrictive', () => {
    const csp = (manifest.content_security_policy as Record<string, string>).extension_pages;
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).not.toContain('http:');
    expect(csp).not.toContain('https:');
  });
});
