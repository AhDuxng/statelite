import { pageContainer } from '@/components/ui/buttonStyles';
import { Disclosure } from '@/components/ui/Disclosure';
import { ChevronIcon } from '@/components/ui/icons';

interface Stat {
  label: string;
  value: string;
}

export interface ChangeItem {
  key: string;
  kind: 'added' | 'removed' | 'changed';
  kindLabel: string;
  prefix: string;
  detail: string;
}

export interface PlaceRow {
  place: string;
  count: string;
  pop: string | null;
  prefixes: { prefix: string; since: string | null }[];
}

export interface ChangeDayGroup {
  day: string;
  items: ChangeItem[];
}

interface NetworkViewProps {
  labels: {
    title: string;
    lead: string;
    meta: string;
    statsAria: string;
    changesTitle: string;
    changesEmpty: string;
    changesOlder: string;
    prefixesTitle: string;
    prefixesEmpty: string;
    prefixesHint: string | null;
    note: string;
  };
  stats: Stat[];
  recentChanges: ChangeDayGroup[];
  olderChanges: ChangeDayGroup[];
  places: PlaceRow[];
}

const kindClass: Record<ChangeItem['kind'], string> = {
  added: 'bg-select text-deep',
  removed: 'bg-panel text-danger',
  changed: 'bg-panel text-text2',
};

function ChangeDays({ days }: { days: ChangeDayGroup[] }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-5 p-0">
      {days.map((group) => (
        <li key={group.day} className="flex flex-col gap-2">
          <h3 className="num m-0 text-[15px] font-medium text-ink">{group.day}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {group.items.map((item) => (
              <li key={item.key} className="flex flex-col gap-1 border-b border-line-soft py-2.5 text-[14px]">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[13px] ${kindClass[item.kind]}`}>{item.kindLabel}</span>
                  <span className="num break-all text-ink">{item.prefix}</span>
                </span>
                <span className="text-text3">{item.detail}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

export function NetworkView({ labels, stats, recentChanges, olderChanges, places }: NetworkViewProps) {
  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-10 py-10 md:py-14`}>
      <header className="flex max-w-[860px] flex-col gap-3">
        <h1 className="title-display m-0 text-[32px] md:text-[40px]">{labels.title}</h1>
        <p className="m-0 text-[17px] text-text2">{labels.lead}</p>
        <p className="m-0 text-[14px] text-text3">{labels.meta}</p>
      </header>
      <section aria-label={labels.statsAria} className="grid grid-cols-2 border-y border-line md:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className={`flex min-w-0 flex-col gap-1 py-5 pl-3 md:px-6 ${index % 2 === 1 ? 'border-l border-line pl-4' : ''} ${index > 0 ? 'md:border-l md:border-line' : ''} ${index > 1 ? 'border-t border-line md:border-t-0' : ''}`}
          >
            <span className="text-[14px] text-text3">{stat.label}</span>
            <span className="num break-words text-[32px] font-light leading-[1.15] text-primary-text">{stat.value}</span>
          </div>
        ))}
      </section>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-12">
        <section className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-[22px] font-medium text-deep">{labels.prefixesTitle}</h2>
            {labels.prefixesHint ? <p className="m-0 text-[14px] text-text3">{labels.prefixesHint}</p> : null}
          </div>
          {places.length === 0 ? (
            <p className="m-0 rounded-lg bg-panel p-4 text-[14px] text-muted">{labels.prefixesEmpty}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col border-t border-line p-0">
              {places.map((row) => (
                <li key={row.place} className="border-b border-line-soft">
                  <details className="group">
                    <summary className="flex min-h-[52px] cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 pr-2 text-[15px] hover:bg-panel [&::-webkit-details-marker]:hidden">
                      <span className="shrink-0 -rotate-90 text-primary-text transition-transform duration-200 ease-[var(--ease-out)] group-open:rotate-0">
                        <ChevronIcon />
                      </span>
                      <span className="font-medium text-ink">{row.place}</span>
                      {row.pop ? <span className="num order-last basis-full pl-7 text-[13px] text-text3 sm:order-none sm:basis-auto sm:pl-0">{row.pop}</span> : null}
                      <span className="num ml-auto text-text2">{row.count}</span>
                    </summary>
                    <ul className="m-0 grid list-none gap-x-8 pb-3 pl-7 pr-2 sm:grid-cols-2">
                      {row.prefixes.map((item) => (
                        <li key={item.prefix} className="num flex flex-wrap items-baseline justify-between gap-x-3 py-1 text-[14px] text-ink">
                          <span className="break-all">{item.prefix}</span>
                          {item.since ? <span className="text-[13px] text-text3">{item.since}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="flex min-w-0 flex-col gap-4">
          <h2 className="m-0 text-[22px] font-medium text-deep">{labels.changesTitle}</h2>
          {recentChanges.length === 0 ? (
            <p className="m-0 rounded-lg bg-panel p-4 text-[14px] text-muted">{labels.changesEmpty}</p>
          ) : (
            <ChangeDays days={recentChanges} />
          )}
          {olderChanges.length > 0 ? (
            <Disclosure label={labels.changesOlder}>
              <ChangeDays days={olderChanges} />
            </Disclosure>
          ) : null}
        </section>
      </div>
      <p className="m-0 max-w-[860px] text-[13px] text-muted">{labels.note}</p>
    </main>
  );
}
