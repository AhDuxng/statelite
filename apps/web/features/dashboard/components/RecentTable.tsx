import { Link } from '@/i18n/navigation';
import { ArrowIcon } from '@/components/ui/icons';

export interface RecentRow {
  shareId: string;
  time: string;
  place: string;
  server: string;
  dl: string;
  ul: string;
  rtt: string;
}

interface RecentTableProps {
  title: string;
  labels: { time: string; place: string; server: string; dl: string; ul: string; rtt: string; view: string };
  rows: RecentRow[];
  emptyText: string;
}

export function RecentTable({ title, labels, rows, emptyText }: RecentTableProps) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="m-0 text-[22px] font-medium text-deep">{title}</h2>
      {rows.length === 0 ? (
        <p className="m-0 rounded-lg bg-panel p-4 text-[14px] text-muted">{emptyText}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-[15px]">
            <thead>
              <tr className="text-left text-[13px] text-text3">
                <th className="border-b border-line py-2.5 pl-2 font-normal">{labels.time}</th>
                <th className="border-b border-line py-2.5 font-normal">{labels.place}</th>
                <th className="border-b border-line py-2.5 font-normal">{labels.server}</th>
                <th className="border-b border-line py-2.5 text-right font-normal">{labels.dl}</th>
                <th className="border-b border-line py-2.5 text-right font-normal">{labels.ul}</th>
                <th className="border-b border-line py-2.5 text-right font-normal">{labels.rtt}</th>
                <th className="border-b border-line py-2.5 pr-2 font-normal">
                  <span className="sr-only">{labels.view}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.shareId} className="group">
                  <td className="num border-b border-line-soft py-3 pl-2 text-text2 group-hover:bg-panel">{row.time}</td>
                  <td className="border-b border-line-soft py-3 text-ink group-hover:bg-panel">{row.place}</td>
                  <td className="border-b border-line-soft py-3 text-text2 group-hover:bg-panel">{row.server}</td>
                  <td className="num border-b border-line-soft py-3 text-right text-primary-text group-hover:bg-panel">{row.dl}</td>
                  <td className="num border-b border-line-soft py-3 text-right text-primary-text group-hover:bg-panel">{row.ul}</td>
                  <td className="num border-b border-line-soft py-3 text-right text-primary-text group-hover:bg-panel">{row.rtt}</td>
                  <td className="border-b border-line-soft py-3 pr-2 text-right group-hover:bg-panel">
                    <Link href={`/result/${row.shareId}`} className="inline-flex items-center gap-1.5 text-[14px] font-medium">
                      {labels.view}
                      <ArrowIcon size={14} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
