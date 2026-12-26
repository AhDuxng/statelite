import { Link } from '@/i18n/navigation';
import { outlineButton, primaryButton } from '@/components/ui/buttonStyles';

export interface NotStarlinkLabels {
  h1: string;
  body: string;
  detected: string;
  checkH: string;
  checks: string[];
  retry: string;
  seeMap: string;
}

interface NotStarlinkNoticeProps {
  labels: NotStarlinkLabels;
  detectedValue: string | null;
  onRetry: () => void;
}

export function NotStarlinkNotice({ labels, detectedValue, onRetry }: NotStarlinkNoticeProps) {
  return (
    <div className="flex flex-1 flex-col gap-6" role="alert">
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <circle cx="28" cy="28" r="26" stroke="#1F7F88" strokeWidth="2" />
        <path d="M18 34c4-9 14-12 20-7" stroke="#0B1418" strokeWidth="2" strokeLinecap="round" />
        <path d="M16 16l24 24" stroke="#1F7F88" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <h2 className="title-display m-0 text-[26px] leading-[1.15]">{labels.h1}</h2>
      <p className="m-0 text-text2">{labels.body}</p>
      {detectedValue ? (
        <dl className="m-0 flex justify-between gap-3 border-y border-line py-3.5 text-[15px]">
          <dt className="text-muted">{labels.detected}</dt>
          <dd className="num m-0 text-primary-text">{detectedValue}</dd>
        </dl>
      ) : null}
      <div className="flex flex-col gap-2.5">
        <h3 className="m-0 text-[16px] font-medium">{labels.checkH}</h3>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[15px] text-text2">
          {labels.checks.map((check) => (
            <li key={check}>{check}</li>
          ))}
        </ul>
      </div>
      <div className="mt-auto flex flex-col gap-2.5 sm:flex-row">
        <button type="button" onClick={onRetry} className={`${primaryButton} h-12`}>
          {labels.retry}
        </button>
        <Link href="/map" className={`${outlineButton} h-12`}>
          {labels.seeMap}
        </Link>
      </div>
    </div>
  );
}
