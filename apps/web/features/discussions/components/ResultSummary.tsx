import { ArrowIcon, DownloadIcon } from '@/components/ui/icons';
import { Link } from '@/i18n/navigation';

interface ResultSummaryProps {
  title: string;
  testedAt: string;
  ariaLabel: string;
  rows: { label: string; value: string }[];
  resultHref: string | null;
  resultLabel: string;
  csvHref: string;
  csvLabel: string;
  csvNote: string;
  missing: string | null;
}

export function ResultSummary(props: ResultSummaryProps) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line p-5">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[18px] font-medium text-ink">{props.title}</h2>
        <p className="num m-0 text-[13px] text-text3">{props.testedAt}</p>
      </div>
      {props.missing ? <p className="m-0 text-[14px] text-text2">{props.missing}</p> : null}
      <dl aria-label={props.ariaLabel} className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-[14px]">
        {props.rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-text3">{row.label}</dt>
            <dd className="num m-0 text-right font-medium text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2.5 border-t border-line pt-4">
        {props.resultHref ? (
          <Link href={props.resultHref} className="flex items-center gap-1.5 text-[14px] font-medium text-primary-text hover:text-deep">
            {props.resultLabel}
            <ArrowIcon />
          </Link>
        ) : null}
        <a href={props.csvHref} download className="flex items-center gap-1.5 text-[14px] font-medium text-primary-text hover:text-deep">
          <DownloadIcon />
          {props.csvLabel}
        </a>
        <p className="m-0 text-[13px] leading-snug text-text3">{props.csvNote}</p>
      </div>
    </section>
  );
}
