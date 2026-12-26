import { Link } from '@/i18n/navigation';
import { DownloadIcon, TrashIcon } from '@/components/ui/icons';

export interface HistoryRow {
  sessionId: string;
  shareId: string;
  time: string;
  place: string;
  mode: string;
  placeAndMode: string;
  dl: string;
  ul: string;
  rtt: string;
  status: string | null;
  linkable: boolean;
}

interface HistoryTableProps {
  labels: {
    time: string;
    place: string;
    mode: string;
    dl: string;
    ul: string;
    rtt: string;
    actions: string;
    rowCsv: string;
    rowDelete: string;
  };
  rows: HistoryRow[];
  onDelete: (sessionId: string) => void;
}

export function HistoryTable({ labels, rows, onDelete }: HistoryTableProps) {
  return (
    <table className="w-full border-collapse text-[14px] sm:text-[15px]">
      <thead>
        <tr className="text-left text-[13px] text-text3">
          <th className="border-b border-line py-2.5 align-bottom font-normal sm:pl-3">{labels.time}</th>
          <th className="hidden border-b border-line py-2.5 align-bottom font-normal md:table-cell">{labels.place}</th>
          <th className="hidden border-b border-line py-2.5 align-bottom font-normal md:table-cell">{labels.mode}</th>
          <th className="border-b border-line py-2.5 pl-2 text-right align-bottom font-normal">{labels.dl}</th>
          <th className="border-b border-line py-2.5 pl-2 text-right align-bottom font-normal">{labels.ul}</th>
          <th className="border-b border-line py-2.5 pl-2 text-right align-bottom font-normal">{labels.rtt}</th>
          <th className="border-b border-line py-2.5 text-right align-bottom font-normal sm:pr-3">
            <span className="sr-only sm:not-sr-only">{labels.actions}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sessionId} className="transition-colors duration-150 hover:bg-panel">
            <td className="num border-b border-line-soft py-3 sm:pl-3">
              {row.linkable ? <Link href={`/result/${row.shareId}`}>{row.time}</Link> : row.time}
              {row.status ? <span className="ml-2 text-[13px] text-muted">{row.status}</span> : null}
              <span className="block text-[13px] text-text3 md:hidden">{row.placeAndMode}</span>
            </td>
            <td className="hidden border-b border-line-soft py-3 text-text2 md:table-cell">{row.place}</td>
            <td className="hidden border-b border-line-soft py-3 text-text2 md:table-cell">{row.mode}</td>
            <td className="num border-b border-line-soft py-3 pl-2 text-right text-primary-text">{row.dl}</td>
            <td className="num border-b border-line-soft py-3 pl-2 text-right text-primary-text">{row.ul}</td>
            <td className="num border-b border-line-soft py-3 pl-2 text-right text-primary-text">{row.rtt}</td>
            <td className="border-b border-line-soft py-2 sm:pr-3">
              <div className="flex justify-end sm:gap-1">
                <a
                  href={`/v1/sessions/${row.sessionId}/samples.csv`}
                  download
                  aria-label={labels.rowCsv}
                  title={labels.rowCsv}
                  className="hidden h-10 w-10 items-center justify-center rounded-lg text-primary-text sm:flex hover:bg-select hover:text-deep active:scale-95"
                >
                  <DownloadIcon />
                </a>
                <button
                  type="button"
                  onClick={() => onDelete(row.sessionId)}
                  aria-label={labels.rowDelete}
                  title={labels.rowDelete}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border-0 bg-transparent text-text3 hover:bg-[#fbf3f3] hover:text-danger active:scale-95"
                >
                  <TrashIcon />
                </button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
