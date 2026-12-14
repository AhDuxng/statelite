export interface ServerItem {
  id: string;
  name: string;
  place: string;
  status: 'ready' | 'busy' | 'soon';
  statusLabel: string;
  sessions: string;
  monitored: boolean;
}

const statusDot: Record<ServerItem['status'], string> = {
  ready: 'bg-primary',
  busy: 'bg-[#C98A1B]',
  soon: 'bg-line-strong',
};

export function ServerList({ title, items, monitoringLabel }: { title: string; items: ServerItem[]; monitoringLabel: string }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="m-0 text-[22px] font-medium text-deep">{title}</h2>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-1.5 rounded-xl border border-line bg-white px-4 py-3.5 transition-colors duration-200 hover:border-primary">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-ink">{item.name}</span>
              <span className="inline-flex items-center gap-2 text-[13px] text-text2">
                <span className={`h-2 w-2 rounded-full ${statusDot[item.status]}`} aria-hidden="true" />
                {item.statusLabel}
              </span>
            </div>
            <span className="text-[13px] text-text3">{item.place}</span>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="num text-text2">{item.sessions}</span>
              {item.monitored ? <span className="rounded-full bg-select px-2.5 py-0.5 text-deep">{monitoringLabel}</span> : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
