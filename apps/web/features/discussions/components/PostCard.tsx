import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/Avatar';

export interface PostHeader {
  name: string;
  email: string | null;
  time: string;
  timeIso: string;
  edited: string | null;
  badges: string[];
}

export function PostCard({ header, actions, children }: { header: PostHeader; actions?: ReactNode; children: ReactNode }) {
  return (
    <article className="flex gap-3">
      <span className="mt-1 hidden sm:block">
        <Avatar email={header.email} />
      </span>
      <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-line">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-panel px-4 py-2.5">
          <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-text3">
            {header.email ? (
              <a href={`mailto:${header.email}`} className="break-all font-medium text-ink hover:text-deep">
                {header.name}
              </a>
            ) : (
              <span className="font-medium text-text2">{header.name}</span>
            )}
            <time dateTime={header.timeIso}>{header.time}</time>
            {header.edited ? <span>- {header.edited}</span> : null}
            {header.badges.map((badge) => (
              <span key={badge} className="rounded-full border border-line-strong px-2 text-[12px] font-medium text-text2">
                {badge}
              </span>
            ))}
          </p>
          {actions}
        </header>
        <div className="px-4 py-3.5">{children}</div>
      </div>
    </article>
  );
}

export function PostBody({ text }: { text: string }) {
  return <p className="m-0 max-w-[72ch] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink">{text}</p>;
}
