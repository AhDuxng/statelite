import { Link } from '@/i18n/navigation';
import { outlineButton } from '@/components/ui/buttonStyles';

export type ScanStepState = 'pending' | 'ok' | 'fail';

export interface ScanStep {
  label: string;
  value: string;
  state: ScanStepState;
}

interface ScanPanelProps {
  title: string;
  body: string;
  retrying: string | null;
  steps: ScanStep[];
  tips: string[];
  mapLabel: string | null;
  failed: boolean;
}

const stepMark: Record<ScanStepState, string> = { pending: '...', ok: '✓', fail: '✕' };
const stepMarkColor: Record<ScanStepState, string> = { pending: 'text-text3', ok: 'text-primary-text', fail: 'text-danger' };

export function ScanPanel({ title, body, retrying, steps, tips, mapLabel, failed }: ScanPanelProps) {
  return (
    <div role="status" className="flex flex-1 animate-fade-in flex-col items-center justify-center gap-6 py-4 text-center">
      <span aria-hidden="true" className="relative block h-[96px] w-[96px] rounded-full border-2 border-line bg-panel">
        <span className="absolute inset-[18px] rounded-full border border-line" />
        <span
          className={`absolute inset-[6px] rounded-full motion-safe:animate-[spin_2.4s_linear_infinite] ${
            failed
              ? 'bg-[conic-gradient(from_0deg,transparent_0deg,rgba(86,102,108,0.08)_300deg,rgba(86,102,108,0.35)_360deg)]'
              : 'bg-[conic-gradient(from_0deg,transparent_0deg,rgba(57,172,182,0.12)_300deg,rgba(57,172,182,0.7)_360deg)]'
          }`}
        />
        <span className={`absolute inset-[42px] rounded-full ${failed ? 'bg-line-strong' : 'bg-primary'}`} />
      </span>
      <h2 className="title-display m-0 text-[20px] tracking-[0.12em] md:text-[22px]">{title}</h2>
      <p className="m-0 max-w-[44ch] text-[15px] leading-relaxed text-text2">
        {body}
        {retrying ? (
          <>
            <br />
            <span className="text-text3">{retrying}</span>
          </>
        ) : null}
      </p>
      {steps.length > 0 ? (
        <dl className="m-0 grid w-full max-w-[380px] gap-2 text-left text-[14px]">
          {steps.map((step) => (
            <div key={step.label} className="flex items-center gap-3 rounded-lg border border-line bg-panel px-3.5 py-2.5">
              <span aria-hidden="true" className={`w-4 text-center font-medium ${stepMarkColor[step.state]}`}>
                {stepMark[step.state]}
              </span>
              <dt className="text-text3">{step.label}</dt>
              <dd className="num m-0 ml-auto min-w-0 truncate text-ink">{step.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {tips.length > 0 ? (
        <ul className="m-0 flex max-w-[380px] list-disc flex-col gap-1 pl-5 text-left text-[14px] text-text2">
          {tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      ) : null}
      {mapLabel ? (
        <Link href="/map" className={outlineButton}>
          {mapLabel}
        </Link>
      ) : null}
    </div>
  );
}
