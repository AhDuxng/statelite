import { useLocale, useTranslations } from 'next-intl';
import type { AdminStats } from '@statelite/api-client/types';
import { formatDate, formatDayMonth, formatNumber } from '@/lib/format';

type Day = AdminStats['daily'][number];

export const seriesColors = { threads: '#009aa6', comments: '#c9772e' };

const plotHeight = 168;

function niceTicks(max: number): number[] {
  if (max <= 4) return [0, 1, 2, 3, 4];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const ticks = [];
  for (let v = 0; v < max + step; v += step) ticks.push(v);
  return ticks;
}

function Tooltip({ day, index, total }: { day: Day; index: number; total: number }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const side = index < total / 2 ? 'left-full ml-1.5' : 'right-full mr-1.5';
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute top-1 z-10 hidden w-max min-w-[150px] flex-col gap-1.5 rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] shadow-[0_8px_24px_-12px_rgba(21,94,101,0.45)] group-hover:flex group-focus-visible:flex ${side}`}
    >
      <span className="text-text3">{formatDate(day.date, locale)}</span>
      {(['threads', 'comments'] as const).map((key) => (
        <span key={key} className="flex items-center gap-2">
          <span className="h-[3px] w-3 rounded-full" style={{ background: seriesColors[key] }} />
          <span className="num font-semibold text-ink">{formatNumber(day[key], locale, 0)}</span>
          <span className="text-text2">{key === 'threads' ? t('seriesThreads') : t('seriesComments')}</span>
        </span>
      ))}
    </div>
  );
}

export function ActivityChart({ days }: { days: Day[] }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const ticks = niceTicks(Math.max(0, ...days.map((d) => d.threads + d.comments)));
  const top = ticks[ticks.length - 1] ?? 1;
  const pct = (v: number) => `${(v / top) * 100}%`;

  return (
    <figure className="m-0 flex flex-col gap-3">
      <div className="flex gap-2">
        <div className="relative w-6 shrink-0" style={{ height: plotHeight }} aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className="num absolute right-0 translate-y-1/2 text-[12px] leading-none text-text3" style={{ bottom: pct(tick) }}>
              {formatNumber(tick, locale, 0)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height: plotHeight }}>
          {ticks.map((tick) => (
            <span key={tick} aria-hidden="true" className="absolute inset-x-0 h-px bg-line-soft" style={{ bottom: pct(tick) }} />
          ))}
          <ul aria-label={t('activityLabel')} className="absolute inset-0 m-0 flex list-none items-stretch p-0">
            {days.map((day, index) => {
              const parts = (['threads', 'comments'] as const).filter((key) => day[key] > 0);
              const label = `${formatDate(day.date, locale)}: ${day.threads} ${t('seriesThreads')}, ${day.comments} ${t('seriesComments')}`;
              return (
                <li key={day.date} tabIndex={0} aria-label={label} className="group relative flex flex-1 items-end justify-center rounded-md outline-offset-0 hover:bg-panel focus-visible:bg-panel">
                  <div className="flex w-[55%] max-w-6 flex-col-reverse gap-[2px]" style={{ height: pct(day.threads + day.comments) }}>
                    {parts.map((key, i) => (
                      <span
                        key={key}
                        className={`block transition-opacity duration-150 group-hover:opacity-85 ${i === parts.length - 1 ? 'rounded-t-[4px]' : ''}`}
                        style={{ background: seriesColors[key], flexGrow: day[key], flexBasis: 0 }}
                      />
                    ))}
                  </div>
                  <Tooltip day={day} index={index} total={days.length} />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="flex h-4 gap-2 pl-8" aria-hidden="true">
        {days.map((day, index) => {
          const edge = index === 0 ? 'left-0' : index === days.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2';
          const hiddenOnPhone = (days.length - 1 - index) % 3 === 0 ? '' : 'max-sm:hidden';
          return (
            <span key={day.date} className="relative flex-1">
              <span className={`num absolute top-0 whitespace-nowrap text-[12px] leading-4 text-text3 ${edge} ${hiddenOnPhone}`}>{formatDayMonth(day.date, locale)}</span>
            </span>
          );
        })}
      </div>
      <figcaption className="flex flex-wrap gap-5 text-[13px] text-text2">
        {(['threads', 'comments'] as const).map((key) => (
          <span key={key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: seriesColors[key] }} />
            {key === 'threads' ? t('seriesThreads') : t('seriesComments')}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
