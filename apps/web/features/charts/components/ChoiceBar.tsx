import { Segmented } from '@/components/ui/Segmented';
import { textField } from '@/components/ui/buttonStyles';

interface ChoiceBarProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

// Five labels do not fit side by side on a phone, so it gets a list instead.
export function ChoiceBar<T extends string>({ label, value, options, onChange }: ChoiceBarProps<T>) {
  return (
    <>
      <div className="hidden sm:flex">
        <Segmented size="sm" label={label} value={value} options={options} onChange={onChange} />
      </div>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as T)} className={`${textField} cursor-pointer sm:hidden`}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </>
  );
}
