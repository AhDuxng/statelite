import { SearchIcon } from '@/components/ui/icons';

interface SearchBoxProps {
  label: string;
  noResults: string;
  value: string;
  results: { key: string; label: string; meta: string }[];
  onChange: (value: string) => void;
  onFocus: () => void;
  onPick: (key: string) => void;
}

export function SearchBox({ label, noResults, value, results, onChange, onFocus, onPick }: SearchBoxProps) {
  return (
    <div className="relative w-full max-w-[340px]">
      <label className="flex h-11 items-center gap-2 rounded-lg border border-line bg-white px-3 text-text3 shadow-sm transition-[border-color,box-shadow] duration-150 focus-within:border-primary focus-within:shadow-[0_0_0_3px_rgba(57,172,182,0.18)] hover:border-line-strong">
        <SearchIcon />
        <input
          type="search"
          value={value}
          placeholder={label}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
          onFocus={onFocus}
          className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none"
        />
      </label>
      {value.trim().length > 0 ? (
        <ul role="listbox" aria-label={label} className="absolute inset-x-0 top-12 z-10 m-0 animate-fade-up max-h-72 list-none overflow-y-auto rounded-lg border border-line bg-white p-1 shadow-md">
          {results.length === 0 ? <li className="px-3 py-2.5 text-[14px] text-muted">{noResults}</li> : null}
          {results.map((result) => (
            <li key={result.key} role="option" aria-selected={false}>
              <button
                type="button"
                onClick={() => onPick(result.key)}
                className="flex w-full items-center justify-between gap-3 rounded-md border-0 bg-transparent px-3 py-2.5 text-left text-[15px] text-ink hover:bg-panel"
              >
                <span>{result.label}</span>
                <span className="text-[12px] text-muted">{result.meta}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
