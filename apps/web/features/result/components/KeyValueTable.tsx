interface KeyValueTableProps {
  title: string;
  keyHeader: string;
  valueHeader: string;
  rows: { key: string; value: string; note?: string }[];
}

export function KeyValueTable({ title, keyHeader, valueHeader, rows }: KeyValueTableProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
      <table className="w-full border-collapse text-[15px]">
        <thead>
          <tr className="text-left text-[13px] text-text3">
            <th className="border-b border-line py-2 pl-2 font-normal">{keyHeader}</th>
            <th className="border-b border-line py-2 pr-2 text-right font-normal">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="group">
              <td className="border-b border-line-soft py-3 pl-2 text-text2 transition-colors group-hover:bg-panel">
                {row.key}
                {row.note ? <span className="mt-1 block max-w-[560px] text-[13px] leading-snug text-text3">{row.note}</span> : null}
              </td>
              <td className="num border-b border-line-soft py-3 pr-2 text-right align-top text-primary-text transition-colors group-hover:bg-panel">{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
