import type { ChooserMode } from '../lib/modes';

interface ModeSelectorProps {
  label: string;
  options: { value: ChooserMode; label: string }[];
  value: ChooserMode;
  disabled: boolean;
  onChange: (mode: ChooserMode) => void;
}

export function ModeSelector({ label, options, value, disabled, onChange }: ModeSelectorProps) {
  return (
    <div role="group" aria-label={label} className="flex w-full overflow-hidden rounded-lg border border-primary sm:inline-flex sm:w-auto">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`h-[38px] min-w-0 flex-1 whitespace-nowrap border-0 px-2 text-[14px] sm:flex-none sm:px-3.5 ${on ? 'bg-primary font-medium text-ink' : 'bg-white text-text2 hover:bg-select hover:text-deep'} disabled:pointer-events-none disabled:opacity-60`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
