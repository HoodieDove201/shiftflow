import { Clock } from 'lucide-react';
import {
  HOUR_OPTIONS,
  getMinuteOptionsForValue,
  parseTimeParts,
} from '../../lib/dateUtils';

interface TimeSelectProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  variant?: 'surface' | 'elevated';
  compact?: boolean;
}

export function TimeSelect({
  value,
  onChange,
  label,
  variant = 'surface',
  compact = false,
}: TimeSelectProps) {
  const { hour, minute } = parseTimeParts(value);
  const minuteOptions = getMinuteOptionsForValue(minute);

  const surfaceClasses =
    variant === 'elevated'
      ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]'
      : 'bg-[var(--bg-surface)] border-[var(--border-strong)]';

  const sizeClasses = compact ? 'h-9 px-1 text-xs' : 'h-10 px-2.5 text-sm';

  return (
    <div
      role="group"
      aria-label={label}
      className={`w-full rounded-xl border flex items-center gap-0.5 transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 ${surfaceClasses} ${sizeClasses}`}
    >
      <select
        aria-label={`${label} hour`}
        value={hour}
        onChange={(e) => onChange(`${e.target.value}:${minute}`)}
        className="appearance-none bg-transparent text-center font-semibold tabular-nums text-[var(--text-primary)] flex-1 min-w-0 h-full cursor-pointer focus:outline-none rounded-lg hover:bg-white/5"
      >
        {HOUR_OPTIONS.map((h) => (
          <option
            key={h}
            value={h}
            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            {h}
          </option>
        ))}
      </select>

      <span
        aria-hidden="true"
        className="text-[var(--text-muted)] font-bold select-none shrink-0"
      >
        :
      </span>

      <select
        aria-label={`${label} minute`}
        value={minute}
        onChange={(e) => onChange(`${hour}:${e.target.value}`)}
        className="appearance-none bg-transparent text-center font-semibold tabular-nums text-[var(--text-primary)] flex-1 min-w-0 h-full cursor-pointer focus:outline-none rounded-lg hover:bg-white/5"
      >
        {minuteOptions.map((m) => (
          <option
            key={m}
            value={m}
            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            {m}
          </option>
        ))}
      </select>

      {!compact && (
        <Clock
          aria-hidden="true"
          className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 ml-1 pointer-events-none"
        />
      )}
    </div>
  );
}
