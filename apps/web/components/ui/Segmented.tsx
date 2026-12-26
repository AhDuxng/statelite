interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  size?: 'md' | 'sm';
  stretch?: boolean;
}

export function Segmented<T extends string>({ options, value, onChange, label, size = 'md', stretch = false }: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${stretch ? 'flex' : 'inline-flex flex-wrap'} overflow-hidden rounded-lg border border-primary`}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={`${stretch ? 'min-w-0 flex-1 px-2' : size === 'md' ? 'px-4' : 'px-2.5 sm:px-3.5'} ${size === 'md' ? 'text-[15px]' : 'text-[14px]'} h-[42px] whitespace-nowrap border-0 ${
              on ? 'bg-primary font-medium text-ink' : 'bg-white text-text2 hover:bg-select hover:text-deep'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
