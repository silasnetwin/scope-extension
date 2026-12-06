import { Icon } from './Icons';
import { useTheme } from './ThemeProvider';

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { setting, setSetting } = useTheme();
  const next = setting === 'dark' ? 'light' : setting === 'light' ? 'system' : 'dark';
  const icon = setting === 'dark' ? 'moon' : setting === 'light' ? 'sun' : 'monitor';
  return (
    <button
      type="button"
      className={compact ? 'icon-btn' : 'btn btn-ghost btn-sm'}
      onClick={() => void setSetting(next)}
      title={`Theme: ${setting} – wechseln zu ${next}`}
      aria-label="Theme wechseln"
    >
      <Icon name={icon} size={16} />
      {!compact && <span className="capitalize">{setting}</span>}
    </button>
  );
}
