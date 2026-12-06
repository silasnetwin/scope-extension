export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className="text-[#42B889]"
    >
      <g stroke="currentColor" strokeWidth={9} strokeLinecap="round">
        <path d="M38 52V46a8 8 0 0 1 8-8h6" />
        <path d="M76 38h6a8 8 0 0 1 8 8v6" />
        <path d="M90 76v6a8 8 0 0 1-8 8h-6" />
        <path d="M52 90h-6a8 8 0 0 1-8-8v-6" />
      </g>
      <circle cx="64" cy="64" r="7" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`text-[15px] font-bold uppercase tracking-[0.22em] text-[var(--text)] ${className}`}
    >
      Scope
    </span>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={compact ? 22 : 26} />
      <div className="flex flex-col leading-none">
        <Wordmark />
        {!compact && (
          <span className="mt-1 text-[9.5px] font-medium uppercase tracking-[0.18em] text-[var(--text-faint)]">
            Capture · Read · Keep
          </span>
        )}
      </div>
    </div>
  );
}
