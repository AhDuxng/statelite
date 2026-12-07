import { Link } from '@/i18n/navigation';
import { outlineButton, primaryButton } from '@/components/ui/buttonStyles';

interface StatusPanelProps {
  message: string;
  busy: boolean;
  actionLabel?: string;
  onAction?: () => void;
  linkHref?: string;
  linkLabel?: string;
}

export function StatusPanel({ message, busy, actionLabel, onAction, linkHref, linkLabel }: StatusPanelProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center" role="status">
      {busy ? <span aria-hidden="true" className="h-12 w-12 animate-spin rounded-full border-4 border-line border-t-primary" /> : null}
      <p className="m-0 max-w-[40ch] text-[17px] text-text2">{message}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {actionLabel && onAction ? (
          <button type="button" onClick={onAction} className={primaryButton}>
            {actionLabel}
          </button>
        ) : null}
        {linkHref && linkLabel ? (
          <Link href={linkHref} className={outlineButton}>
            {linkLabel}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
