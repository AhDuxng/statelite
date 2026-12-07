import { Link } from '@/i18n/navigation';
import { outlineButton } from '@/components/ui/buttonStyles';

interface PendingViewProps {
  title: string;
  body: string;
  busy: boolean;
  linkLabel: string;
}

export function PendingView({ title, body, busy, linkLabel }: PendingViewProps) {
  return (
    <main className="mx-auto flex max-w-[640px] animate-fade-up flex-col items-center gap-5 px-4 py-24 text-center" role="status">
      {busy ? <span aria-hidden="true" className="h-12 w-12 animate-spin rounded-full border-4 border-line border-t-primary" /> : null}
      <h1 className="title-display m-0 text-[30px]">{title}</h1>
      <p className="m-0 text-[17px] text-text2">{body}</p>
      <Link href="/history" className={outlineButton}>
        {linkLabel}
      </Link>
    </main>
  );
}
