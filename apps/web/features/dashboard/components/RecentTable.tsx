import { Link } from '@/i18n/navigation';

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
  labels: { time: string; place: string; server: string; dl: string; ul: string; rtt: string };
  rows: RecentRow[];
  emptyText: string;
}

const numberHead = 'border-b border-line py-2.5 pl-2 text-right align-bottom font-normal sm:pl-3';
const numberCell = 'num border-b border-line-soft py-3 pl-2 text-right text-primary-text group-hover:bg-panel sm:pl-3';

export function RecentTable({ title, labels, rows, emptyText }: RecentTableProps) {
  const severalServers = new Set(rows.map((row) => row.server)).size > 1;
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="m-0 text-[22px] font-medium text-deep">{title}</h2>
      {rows.length === 0 ? (
        <p className="m-0 rounded-lg bg-panel p-4 text-[14px] text-muted">{emptyText}</p>
      ) : (
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="text-left text-[13px] text-text3">
              <th className="border-b border-line py-2.5 align-bottom font-normal sm:pl-2">{labels.time}</th>
              <th className="hidden border-b border-line py-2.5 align-bottom font-normal sm:table-cell">{labels.place}</th>
              {severalServers ? <th className="hidden border-b border-line py-2.5 align-bottom font-normal md:table-cell">{labels.server}</th> : null}
              <th className={numberHead}>{labels.dl}</th>
              <th className={numberHead}>{labels.ul}</th>
              <th className={`${numberHead} sm:pr-2`}>{labels.rtt}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.shareId} className="group">
                <td className="num border-b border-line-soft py-3 group-hover:bg-panel sm:pl-2">
                  <Link href={`/result/${row.shareId}`} className="whitespace-nowrap font-medium">
                    {row.time}
                  </Link>
                  <span className="block text-[13px] text-text3 sm:hidden">{row.place}</span>
                </td>
                <td className="hidden border-b border-line-soft py-3 text-ink group-hover:bg-panel sm:table-cell">{row.place}</td>
                {severalServers ? <td className="hidden border-b border-line-soft py-3 text-text2 group-hover:bg-panel md:table-cell">{row.server}</td> : null}
                <td className={numberCell}>{row.dl}</td>
                <td className={numberCell}>{row.ul}</td>
                <td className={`${numberCell} sm:pr-2`}>{row.rtt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
