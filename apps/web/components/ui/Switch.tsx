interface SwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  labelledBy?: string;
}

export function Switch({ id, checked, onChange, labelledBy }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className={`relative h-8 w-[52px] shrink-0 rounded-full border-0 p-0 ${checked ? 'bg-primary hover:bg-primary-hover' : 'bg-line-strong hover:bg-text3/40'}`}
    >
      <span
        className="absolute top-[3px] h-[26px] w-[26px] rounded-full bg-white shadow-[0_1px_3px_rgba(11,20,24,0.3)] transition-[left] duration-200 ease-[var(--ease-out)]"
        style={{ left: checked ? 23 : 3 }}
      />
    </button>
  );
}
