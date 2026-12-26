import { Disclosure } from '@/components/ui/Disclosure';

interface OfficialRow {
  label: string;
  measured: string;
  median: string;
  range: string;
}

interface OfficialMetricsProps {
  labels: {
    title: string;
    published: string;
    colMetric: string;
    colMeasured: string;
    colMedian: string;
    colRange: string;
    caveat: string;
    noteLabel: string;
    note: string;
    source: string;
  };
  sourceHref: string;
  rows: OfficialRow[];
}

const headCell = 'border-b border-line py-2.5 pl-2 text-right align-bottom font-normal sm:pl-4 sm:pr-3';
const bodyCell = 'num whitespace-nowrap border-b border-line-soft py-3 pl-2 text-right sm:pl-4 sm:pr-3';

export function OfficialMetrics({ labels, sourceHref, rows }: OfficialMetricsProps) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="m-0 text-[22px] font-medium text-deep">{labels.title}</h2>
        <span className="text-[14px] text-text3">{labels.published}</span>
      </div>
      <table className="w-full border-collapse text-[14px] sm:text-[15px]">
        <thead>
          <tr className="text-left text-[13px] text-text3">
            <th className="border-b border-line py-2.5 align-bottom font-normal sm:pl-3">{labels.colMetric}</th>
            <th className={headCell}>{labels.colMeasured}</th>
            <th className={headCell}>{labels.colMedian}</th>
            <th className={headCell}>{labels.colRange}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="transition-colors duration-150 hover:bg-panel">
              <td className="border-b border-line-soft py-3 text-ink sm:pl-3">{row.label}</td>
              <td className={`${bodyCell} font-medium text-deep`}>{row.measured}</td>
              <td className={`${bodyCell} text-text2`}>{row.median}</td>
              <td className={`${bodyCell} text-text2`}>{row.range}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-col">
        <p className="m-0 text-[14px] text-text2">{labels.caveat}</p>
        <Disclosure label={labels.noteLabel}>
          <p className="m-0">
            {labels.note}{' '}
            <a href={sourceHref} target="_blank" rel="noreferrer" className="text-primary-text underline">
              {labels.source}
            </a>
          </p>
        </Disclosure>
      </div>
    </section>
  );
}
