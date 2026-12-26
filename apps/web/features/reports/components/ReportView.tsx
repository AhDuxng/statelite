import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { pageContainer } from '@/components/ui/buttonStyles';
import { ChevronIcon } from '@/components/ui/icons';

interface KeyMetric {
  label: string;
  value: string;
  unit: string;
  active: boolean;
}

interface RankRow {
  code: string;
  name: string;
  devices: string;
  dl: string;
  ul: string;
  rtt: string;
}

export type RankColumn = 'dl' | 'ul' | 'rtt';

interface ReportViewProps {
  labels: {
    h1: string;
    periodAria: string;
    keyAria: string;
    rankH: string;
    metricAria: string;
    colProv: string;
    colDev: string;
    colDl: string;
    colUl: string;
    colRtt: string;
    rankNote: string;
    trendH: string;
    archiveH: string;
    noProvinces: string;
  };
  periodLine: string;
  periods: { period: string; href: string; current: boolean }[];
  keyMetrics: KeyMetric[];
  sortTabs: { key: RankColumn; label: string; href: string; current: boolean }[];
  sortKey: RankColumn;
  rows: RankRow[];
  official: ReactNode;
  trend: ReactNode;
  actions: ReactNode;
}

const columns: RankColumn[] = ['dl', 'ul', 'rtt'];
const shownPeriods = 6;

export function ReportView(props: ReportViewProps) {
  const { labels } = props;
  const hasArchive = props.periods.length > shownPeriods;
  const hasAside = props.trend !== null || hasArchive;
  const tabHref = (column: RankColumn) => props.sortTabs.find((tab) => tab.key === column)?.href ?? '';
  const columnLabel = (column: RankColumn) => (column === 'dl' ? labels.colDl : column === 'ul' ? labels.colUl : labels.colRtt);
  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-10 py-10 md:py-14`}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{labels.h1}</h1>
          <p className="m-0 text-[15px] text-text3">{props.periodLine}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          {props.periods.length > 1 ? (
            <nav aria-label={labels.periodAria} className="flex flex-wrap gap-2">
              {props.periods.slice(0, shownPeriods).map((item) => (
                <Link
                  key={item.period}
                  href={item.href}
                  aria-current={item.current ? 'page' : undefined}
                  className={`num flex h-10 items-center rounded-lg px-3.5 text-[14px] ${item.current ? 'bg-primary font-medium text-ink hover:text-ink' : 'border border-line-strong text-text2 hover:border-primary hover:bg-select hover:text-deep'}`}
                >
                  {item.period}
                </Link>
              ))}
            </nav>
          ) : null}
          {props.actions}
        </div>
      </div>
      <section aria-label={labels.keyAria} className="grid grid-cols-2 border-y border-line md:grid-cols-4">
        {props.keyMetrics.map((metric, index) => (
          <div
            key={metric.label}
            className={`flex flex-col gap-1 py-5 pl-3 transition-colors duration-200 md:px-6 ${index % 2 === 1 ? 'border-l border-line pl-4' : ''} ${index > 0 ? 'md:border-l md:border-line' : ''} ${metric.active ? 'bg-select' : ''}`}
          >
            <span className={`text-[14px] ${metric.active ? 'font-medium text-deep' : 'text-text3'}`}>{metric.label}</span>
            <span className="num text-[40px] font-light leading-[1.1] text-primary-text">{metric.value}</span>
            <span className="text-[13px] text-muted">{metric.unit}</span>
          </div>
        ))}
      </section>
      {props.official}
      <div className={hasAside ? 'grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-12' : ''}>
        <section className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="m-0 text-[22px] font-medium text-deep">{labels.rankH}</h2>
            <nav aria-label={labels.metricAria} className="flex overflow-hidden rounded-lg border border-primary">
              {props.sortTabs.map((tab) => (
                <Link
                  key={tab.key}
                  href={tab.href}
                  scroll={false}
                  aria-current={tab.current ? 'true' : undefined}
                  className={`flex h-10 items-center px-4 text-[14px] ${tab.current ? 'bg-primary font-medium text-ink hover:text-ink' : 'bg-white text-text2 hover:bg-select hover:text-deep'}`}
                >
                  {tab.label}
                </Link>
              ))}
            </nav>
          </div>
          {props.rows.length === 0 ? (
            <p className="m-0 text-muted">{labels.noProvinces}</p>
          ) : (
            <table className="w-full border-collapse text-[14px] sm:text-[15px]">
              <thead>
                <tr className="text-left text-[13px] text-text3">
                  <th className="hidden border-b border-line py-2.5 pl-3 pr-3 align-bottom font-normal sm:table-cell">#</th>
                  <th className="border-b border-line py-2.5 align-bottom font-normal">{labels.colProv}</th>
                  <th className="border-b border-line py-2.5 pr-2 text-right align-bottom font-normal sm:pr-4">{labels.colDev}</th>
                  {columns.map((column) => (
                    <th
                      key={column}
                      aria-sort={column === props.sortKey ? (column === 'rtt' ? 'ascending' : 'descending') : undefined}
                      className={`border-b px-2 py-2.5 text-right align-bottom font-normal sm:pl-4 sm:pr-3 ${column === props.sortKey ? 'border-primary bg-select font-medium text-deep' : 'border-line'}`}
                    >
                      <Link href={tabHref(column)} scroll={false} className="inline-flex items-center gap-1 text-inherit hover:text-deep">
                        {columnLabel(column)}
                        {column === props.sortKey ? (
                          <span className={column === 'rtt' ? 'rotate-180' : ''}>
                            <ChevronIcon size={14} />
                          </span>
                        ) : null}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {props.rows.map((row, index) => (
                  <tr key={row.code} className="transition-colors duration-150 hover:bg-panel">
                    <td className="num hidden border-b border-line-soft py-3 pl-3 pr-3 text-text3 sm:table-cell">{index + 1}</td>
                    <td className="border-b border-line-soft py-3 text-ink">{row.name}</td>
                    <td className="num border-b border-line-soft py-3 pr-2 text-right text-text2 sm:pr-4">{row.devices}</td>
                    {columns.map((column) => (
                      <td
                        key={column}
                        className={`num border-b border-line-soft px-2 py-3 text-right sm:pl-4 sm:pr-3 ${column === props.sortKey ? 'bg-select/60 font-medium text-deep' : 'text-text2'}`}
                      >
                        {row[column]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="m-0 text-[13px] text-muted">{labels.rankNote}</p>
        </section>
        {hasAside ? (
          <aside className="flex min-w-0 flex-col gap-8">
            {props.trend ? (
              <section className="flex flex-col gap-3">
                <h2 className="m-0 text-[22px] font-medium text-deep">{labels.trendH}</h2>
                {props.trend}
              </section>
            ) : null}
            {hasArchive ? (
              <section className="flex flex-col gap-3">
                <h2 className="m-0 text-[22px] font-medium text-deep">{labels.archiveH}</h2>
                <ul className="m-0 flex list-none flex-col p-0">
                  {props.periods.map((item) => (
                    <li key={item.period}>
                      <Link href={item.href} className="num flex items-center justify-between border-b border-line-soft py-2.5 pl-1 text-[15px] hover:bg-panel hover:pl-2">
                        {item.period}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </aside>
        ) : null}
      </div>
    </main>
  );
}
