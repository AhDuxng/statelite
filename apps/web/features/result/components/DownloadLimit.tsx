interface LimitShare {
  label: string;
  share: number;
  valueText: string;
}

interface DownloadLimitProps {
  title: string;
  shares: [LimitShare, LimitShare, LimitShare];
}

const shareColors = ['bg-primary', 'bg-[#C98A1B]', 'bg-deep'];

export function DownloadLimit({ title, shares }: DownloadLimitProps) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 text-[16px] font-medium text-deep">{title}</h3>
      <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-panel">
        {shares.map((item, index) => (item.share >= 0.5 ? <span key={item.label} className={shareColors[index]} style={{ flexGrow: item.share, flexBasis: 0 }} /> : null))}
      </div>
      <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1.5 text-[14px]">
        {shares.map((item, index) => (
          <div key={item.label} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 flex-none rounded-full ${shareColors[index]}`} />
            <dt className="text-text2">{item.label}</dt>
            <dd className="num m-0 font-medium text-ink">{item.valueText}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
