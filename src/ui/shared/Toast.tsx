import { useCallback, useRef, useState } from 'react';
import { Icon } from './Icons';

export interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const push = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    counter.current += 1;
    const id = counter.current;
    setToasts((items) => [...items, { id, message, kind }]);
    setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const element = (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[100] flex w-[min(440px,calc(100vw-32px))] -translate-x-1/2 flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[12.5px] shadow-[var(--shadow)] backdrop-blur-md animate-rise-in ${
            toast.kind === 'error'
              ? 'border-[color-mix(in_srgb,var(--danger)_40%,transparent)] bg-[var(--surface)] text-[var(--text)]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
          }`}
        >
          <Icon
            name={toast.kind === 'error' ? 'alert' : toast.kind === 'success' ? 'check' : 'sparkle'}
            size={17}
            className={
              toast.kind === 'error'
                ? 'mt-0.5 shrink-0 text-[var(--danger)]'
                : 'mt-0.5 shrink-0 text-[var(--accent)]'
            }
          />
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            className="shrink-0 text-[var(--text-faint)] hover:text-[var(--text)]"
            onClick={() => dismiss(toast.id)}
            aria-label="Meldung schließen"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );

  return { push, toasts, element };
}
