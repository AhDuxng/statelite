import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { DownloadIcon } from '@/components/ui/icons';
import { linkButton, outlineButton, pageContainer, primaryButton, quietButton } from '@/components/ui/buttonStyles';

interface HistoryViewProps {
  labels: {
    h1: string;
    csv: string;
    csvNote: string;
    trend: string;
    charts: string;
    deleteAll: string;
    empty: string;
    startFirst: string;
    loadMore: string;
  };
  countText: string;
  csvHref: string;
  periodSelector: ReactNode;
  trend: ReactNode;
  table: ReactNode;
  statusText: string | null;
  empty: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onDeleteAll: () => void;
}

export function HistoryView(props: HistoryViewProps) {
  const { labels } = props;
  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-8 py-10 md:py-14`}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{labels.h1}</h1>
          <p className="m-0 text-[15px] text-text3">{props.countText}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {props.periodSelector}
          {props.empty ? null : (
            <a href={props.csvHref} download title={labels.csvNote} className={outlineButton}>
              <DownloadIcon />
              {labels.csv}
            </a>
          )}
        </div>
      </div>
      {props.statusText ? <p className="m-0 text-[15px] text-muted">{props.statusText}</p> : null}
      {props.empty ? (
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-line bg-panel/50 p-8">
          <p className="m-0 text-[17px] text-text2">{labels.empty}</p>
          <Link href="/" className={primaryButton}>
            {labels.startFirst}
          </Link>
        </div>
      ) : (
        <>
          {props.trend ? (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
                <h2 className="m-0 text-[20px] font-medium text-deep">{labels.trend}</h2>
                <Link href="/charts?s=me" className={linkButton}>
                  {labels.charts}
                </Link>
              </div>
              {props.trend}
            </section>
          ) : null}
          {props.table}
          <div className="flex flex-wrap items-center justify-between gap-4">
            {props.hasMore ? (
              <button type="button" onClick={props.onLoadMore} disabled={props.loadingMore} className={outlineButton}>
                {labels.loadMore}
              </button>
            ) : (
              <span />
            )}
            <button type="button" onClick={props.onDeleteAll} className={`${quietButton} text-danger`}>
              {labels.deleteAll}
            </button>
          </div>
          <p className="m-0 text-[13px] text-muted">{labels.csvNote}</p>
        </>
      )}
    </main>
  );
}
