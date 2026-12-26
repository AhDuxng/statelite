export interface QualityRow {
  label: string;
  idle: string;
  dl: string;
  ul: string;
}

interface QualityTableProps {
  title: string;
  columns: { metric: string; idle: string; dl: string; ul: string };
  rows: QualityRow[];
}

const headCell = 'border-b border-line px-2 py-2 text-right align-bottom font-normal';
const valueCell = 'num border-b border-line-soft px-2 py-3 text-right text-primary-text';

export function QualityTable({ title, columns, rows }: QualityTableProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
      <table className="w-full table-fixed border-collapse text-[15px]">
        <thead>
          <tr className="text-[13px] text-text3">
            <th className="w-[40%] border-b border-line py-2 pr-2 text-left align-bottom font-normal">{columns.metric}</th>
            <th className={headCell}>{columns.idle}</th>
            <th className={headCell}>{columns.dl}</th>
            <th className={headCell}>{columns.ul}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="transition-colors hover:bg-panel">
              <th scope="row" className="border-b border-line-soft py-3 pr-2 text-left font-normal text-text2">
                {row.label}
              </th>
              <td className={valueCell}>{row.idle}</td>
              <td className={valueCell}>{row.dl}</td>
              <td className={valueCell}>{row.ul}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
