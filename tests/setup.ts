import 'fake-indexeddb/auto';
import { beforeEach } from 'vitest';

type Listener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  area: string,
) => void;

const memory = new Map<string, unknown>();
const listeners = new Set<Listener>();

const chromeMock = {
  storage: {
    local: {
      async get(key: string | string[] | null) {
        if (key === null) return Object.fromEntries(memory);
        const keys = Array.isArray(key) ? key : [key];
        const result: Record<string, unknown> = {};
        for (const item of keys) {
          if (memory.has(item)) result[item] = memory.get(item);
        }
        return result;
      },
      async set(items: Record<string, unknown>) {
        const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
        for (const [key, value] of Object.entries(items)) {
          changes[key] = { oldValue: memory.get(key), newValue: value };
          memory.set(key, value);
        }
        for (const listener of listeners) listener(changes, 'local');
      },
      async remove(key: string | string[]) {
        for (const item of Array.isArray(key) ? key : [key]) memory.delete(item);
      },
    },
    onChanged: {
      addListener(listener: Listener) {
        listeners.add(listener);
      },
      removeListener(listener: Listener) {
        listeners.delete(listener);
      },
    },
  },
};

(globalThis as unknown as { chrome: unknown }).chrome = chromeMock;

export function resetChromeStorage(): void {
  memory.clear();
  listeners.clear();
}

beforeEach(() => {
  resetChromeStorage();
});
