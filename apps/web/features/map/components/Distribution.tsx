interface DistributionProps {
  p10: string;
  p50: string;
  p90: string;
  positions: [number, number, number];
}

export function Distribution({ p10, p50, p90, positions }: DistributionProps) {
  const [low, mid, high] = positions.map((value) => Math.min(100, Math.max(0, value)));
  return (
    <div className="flex flex-col gap-1.5">
      <svg viewBox="0 0 100 14" preserveAspectRatio="none" className="h-3.5 w-full" aria-hidden="true">
        <rect x="0" y="5" width="100" height="4" rx="2" fill="#EEF2F3" />
        <rect x={low} y="5" width={Math.max(1, (high ?? 0) - (low ?? 0))} height="4" rx="2" fill="#8ED0D6" />
        <rect x={(mid ?? 0) - 0.6} y="1" width="1.2" height="12" fill="#155E65" />
      </svg>
      <div className="num flex justify-between text-[12px] text-muted">
        <span>p10 {p10}</span>
        <span>p50 {p50}</span>
        <span>p90 {p90}</span>
      </div>
    </div>
  );
}
