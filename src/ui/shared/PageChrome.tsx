import type { ReactNode } from 'react';
import { Icon } from './Icons';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

export function TopNav({ active }: { active: 'library' | 'settings' | 'results' }) {
  const links: Array<{ id: 'library' | 'settings'; label: string; href: string; icon: 'library' | 'settings' }> = [
    { id: 'library', label: 'Bibliothek', href: 'library.html', icon: 'library' },
    { id: 'settings', label: 'Einstellungen', href: 'settings.html', icon: 'settings' },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between px-5 sm:px-8">
        <a href="library.html" className="flex items-center gap-3 no-underline">
          <Logo compact />
        </a>
        <nav className="flex items-center gap-1">
          {links.map((link) => (
            <a
              key={link.id}
              href={link.href}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium no-underline transition-colors ${
                active === link.id
                  ? 'bg-[var(--surface-2)] text-[var(--text)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]'
              }`}
            >
              <Icon name={link.icon} size={15} />
              <span className="hidden sm:inline">{link.label}</span>
            </a>
          ))}
          <div className="ml-1">
            <ThemeToggle compact />
          </div>
        </nav>
      </div>
    </header>
  );
}

export function PageContainer({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <main className={`mx-auto w-full max-w-[1280px] px-5 pb-16 pt-7 sm:px-8 ${className}`}>{children}</main>
  );
}

export function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text)]">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: 'library' | 'search' | 'alert' | 'image';
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-[var(--text-muted)]">
        <Icon name={icon} size={22} />
      </span>
      <h3 className="text-[13.5px] font-semibold text-[var(--text)]">{title}</h3>
      <p className="mt-1 max-w-[360px] text-[11.5px] leading-relaxed text-[var(--text-muted)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-10 text-[12px] text-[var(--text-muted)]">
      <span className="spinner" />
      {label ?? 'Wird geladen …'}
    </div>
  );
}
