export function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="max-h-[360px] w-full overflow-auto rounded-lg border border-line">
      <table className="num w-full border-collapse text-[14px]">
        <thead className="sticky top-0 bg-panel text-left text-muted">
          <tr>
            {head.map((label, index) => (
              <th key={label} scope="col" className={`px-3 py-2 font-medium ${index > 0 ? 'text-right' : ''}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-t border-line-soft">
              {row.map((cell, index) => (
                <td key={index} className={`px-3 py-1.5 ${index > 0 ? 'text-right' : ''}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
