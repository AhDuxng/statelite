import type { ChartArea } from '@statelite/api-client/types';
import { textField } from '@/components/ui/buttonStyles';

interface AreaSelectProps {
  label: string;
  areas: ChartArea[];
  value: string;
  describe: (area: ChartArea) => string;
  onChange: (code: string) => void;
}

export function AreaSelect({ label, areas, value, describe, onChange }: AreaSelectProps) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className={`${textField} cursor-pointer sm:max-w-[280px]`}>
      {areas.map((area) => (
        <option key={area.code} value={area.code} disabled={area.nSessions === 0 && area.code !== value}>
          {describe(area)}
        </option>
      ))}
    </select>
  );
}
