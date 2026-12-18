'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePathname as useRawPathname, useSearchParams } from 'next/navigation';
import { Dialog } from '@/components/ui/Dialog';
import { CommentIcon } from '@/components/ui/icons';
import { linkButton, outlineButton, primaryButton, quietButton } from '@/components/ui/buttonStyles';
import { AuthDialog } from '@/features/account/AuthDialog';
import { AuthErrorNotice } from '@/features/account/AccountBar';
import { useAccount } from '@/features/account/hooks/useAccount';
import { useRouter } from '@/i18n/navigation';
import { parseLastResult, readLastResultRaw } from '@/lib/lastResult';
import { readStorage, storageKeys, writeStorage } from '@/lib/storage';
import { ThreadFormDialog } from './ThreadFormDialog';
import { useCreateThread } from './hooks/useThreadActions';

interface StartDiscussionProps {
  sessionId: string;
  shareId: string;
  defaultTitle: string;
}

function alreadyPrompted(shareId: string): boolean {
  if (readStorage(storageKeys.commentPromptOff) === '1') return true;
  return (readStorage(storageKeys.commentPrompted) ?? '').split(',').includes(shareId);
}

function markPrompted(shareId: string): void {
  const list = (readStorage(storageKeys.commentPrompted) ?? '').split(',').filter(Boolean);
  writeStorage(storageKeys.commentPrompted, [...list, shareId].slice(-50).join(','));
}

export function StartDiscussion({ sessionId, shareId, defaultTitle }: StartDiscussionProps) {
  const t = useTranslations('discussions');
  const router = useRouter();
  const pathname = useRawPathname();
  const params = useSearchParams();
  const account = useAccount();
  const create = useCreateThread();
  const [promptOpen, setPromptOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const signedIn = Boolean(account.data?.account);
  const wantsCompose = params.get('compose') === '1';

  useEffect(() => {
    const last = parseLastResult(readLastResultRaw());
    if (!last || last.shareId !== shareId || alreadyPrompted(shareId) || wantsCompose) return;
    const timer = window.setTimeout(() => {
      markPrompted(shareId);
      setPromptOpen(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [shareId, wantsCompose]);

  useEffect(() => {
    if (!wantsCompose || !account.isSuccess) return;
    window.history.replaceState(null, '', pathname);
    if (account.data.account) setComposeOpen(true);
  }, [wantsCompose, account.isSuccess, account.data, pathname]);

  const begin = () => {
    setPromptOpen(false);
    if (signedIn) setComposeOpen(true);
    else setAuthOpen(true);
  };

  return (
    <>
      <button type="button" onClick={begin} className={`${outlineButton} order-last basis-full sm:order-none sm:basis-auto`}>
        <CommentIcon />
        {t('startButton')}
      </button>
      {wantsCompose ? <AuthErrorNotice /> : null}
      <Dialog
        open={promptOpen}
        onOpenChange={setPromptOpen}
        title={t('promptH')}
        closeLabel={t('promptLater')}
        maxWidth={520}
        footer={
          <>
            <button type="button" className={quietButton} onClick={() => setPromptOpen(false)}>
              {t('promptLater')}
            </button>
            <button type="button" className={primaryButton} onClick={begin}>
              {t('promptYes')}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-6 py-5">
          <p className="m-0 text-[15px] leading-relaxed text-text2">{t('promptBody')}</p>
          <button
            type="button"
            className={`${linkButton} self-start`}
            onClick={() => {
              writeStorage(storageKeys.commentPromptOff, '1');
              setPromptOpen(false);
            }}
          >
            {t('promptNever')}
          </button>
        </div>
      </Dialog>
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} returnTo={`${pathname}?compose=1`} onSignedIn={() => setComposeOpen(true)} />
      {composeOpen ? (
        <ThreadFormDialog
          open
          onOpenChange={setComposeOpen}
          title={t('composeH')}
          submitLabel={t('submit')}
          initial={{ title: defaultTitle, body: '', labels: [], anonymous: false }}
          showPublishNote
          pending={create.isPending}
          onSubmit={(input) => create.mutateAsync({ ...input, sessionId }).then((id) => router.push(`/discussions/${id}`))}
        />
      ) : null}
    </>
  );
}
