import { ChevronIcon, SearchIcon } from '@/components/ui/icons';

interface CountryOption {
  code: string;
  name: string;
  count: string;
}

interface CountrySelectorProps {
  labels: { country: string; search: string; note: string };
  current: CountryOption;
  options: CountryOption[];
  open: boolean;
  query: string;
  onToggle: () => void;
  onQueryChange: (value: string) => void;
  onPick: (code: string) => void;
}

export function CountrySelector({ labels, current, options, open, query, onToggle, onQueryChange, onPick }: CountrySelectorProps) {
  return (
    <div className="relative flex flex-col gap-2">
      <span className="text-[14px] text-text3">{labels.country}</span>
      <button
        type="button"
        onClick={onToggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-14 items-center gap-3 rounded-lg border border-line-strong bg-white px-3 text-left hover:border-primary hover:bg-panel [&[aria-expanded=true]_svg]:rotate-180 [&_svg]:transition-transform [&_svg]:duration-200"
      >
        <span className="num w-8 text-[13px] text-text3">{current.code}</span>
        <span className="flex flex-1 flex-col leading-[1.25]">
          <span className="text-[16px] text-ink">{current.name}</span>
          <span className="text-[12px] text-muted">{current.count}</span>
        </span>
        <ChevronIcon />
      </button>
      {open ? (
        <div className="flex animate-fade-up flex-col gap-2 rounded-lg border border-line bg-white p-2 shadow-md">
          <label className="flex h-10 items-center gap-2 rounded-md border border-line px-2 text-text3">
            <SearchIcon size={16} />
            <input
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder={labels.search}
              aria-label={labels.search}
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-ink outline-none"
            />
          </label>
          <ul role="listbox" aria-label={labels.country} className="m-0 max-h-64 list-none overflow-y-auto p-0">
            {options.map((option) => (
              <li key={option.code} role="option" aria-selected={option.code === current.code}>
                <button
                  type="button"
                  onClick={() => onPick(option.code)}
                  className={`flex w-full items-center gap-3 rounded-md border-0 px-2 py-2 text-left text-[14px] ${option.code === current.code ? 'bg-select' : 'bg-transparent hover:bg-panel'}`}
                >
                  <span className="num w-8 text-[12px] text-text3">{option.code}</span>
                  <span className="flex-1 text-ink">{option.name}</span>
                  <span className="text-[12px] text-muted">{option.count}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 text-[12px] text-muted">{labels.note}</p>
        </div>
      ) : null}
    </div>
  );
}
