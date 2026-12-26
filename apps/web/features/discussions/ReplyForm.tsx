'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { outlineButton, primaryButton, textArea } from '@/components/ui/buttonStyles';
import { AuthDialog } from '@/features/account/AuthDialog';
import { useReturnTo } from '@/features/account/hooks/useReturnTo';
import { useAccount, useHydrated } from '@/features/account/hooks/useAccount';
import { useRouter } from '@/i18n/navigation';
import { AnonymousCheckbox, useErrorText } from './ThreadFormDialog';
import { useCreateComment } from './hooks/useThreadActions';

interface ReplyFormProps {
  threadId: number;
  locked: boolean;
  canComment: boolean;
  signedIn: boolean;
}

export function ReplyForm({ threadId, locked, canComment, signedIn: serverSignedIn }: ReplyFormProps) {
  const t = useTranslations('discussions');
  const auth = useTranslations('auth');
  const router = useRouter();
  const errorText = useErrorText();
  const account = useAccount();
  const create = useCreateComment();
  const returnTo = useReturnTo();
  const [text, setText] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const hydrated = useHydrated();
  const signedIn = hydrated && account.data ? Boolean(account.data.account) : serverSignedIn;

  if (locked && !canComment) {
    return <p className="m-0 rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-text2">{t('lockedNote')}</p>;
  }
  if (!signedIn) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-panel px-4 py-4">
        <p className="m-0 max-w-[68ch] text-[14px] leading-relaxed text-text2">{auth('publicNotice')}</p>
        <button type="button" className={outlineButton} onClick={() => setAuthOpen(true)}>
          {t('signInToReply')}
        </button>
        <AuthDialog open={authOpen} onOpenChange={setAuthOpen} returnTo={returnTo} onSignedIn={() => router.refresh()} />
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    create.mutate(
      { threadId, body: text.trim(), anonymous },
      {
        onSuccess: () => {
          setText('');
          router.refresh();
        },
        onError: (err) => setError(errorText(err)),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <textarea
        value={text}
        maxLength={5000}
        rows={4}
        aria-label={t('replyPlaceholder')}
        placeholder={t('replyPlaceholder')}
        onChange={(event) => setText(event.target.value)}
        className={textArea}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AnonymousCheckbox id="replyAnonymous" checked={anonymous} onChange={setAnonymous} />
        <button type="submit" className={primaryButton} disabled={create.isPending || text.trim().length === 0}>
          {t('replySubmit')}
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-[14px] text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
