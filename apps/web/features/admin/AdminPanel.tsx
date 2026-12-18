'use client';

import { Suspense, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AdminStats } from '@statelite/api-client/types';
import { RefreshIcon } from '@/components/ui/icons';
import { linkButton, pageContainer } from '@/components/ui/buttonStyles';
import { AccountBar } from '@/features/account/AccountBar';
import { useAccount, useHydrated } from '@/features/account/hooks/useAccount';
import { Link } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/format';
import { AccountsTab } from './components/AccountsTab';
import { ActivityPanel } from './components/ActivityPanel';
import { CommentsTab } from './components/CommentsTab';
import { ReportsTab } from './components/ReportsTab';
import { StatNav, type AdminTab } from './components/StatNav';
import { ThreadsTab } from './components/ThreadsTab';
import { useAdminRefresh, useAdminStats } from './hooks/useAdmin';

function AdminDashboard({ selfId, stats }: { selfId: string; stats: AdminStats | undefined }) {
  const [tab, setTab] = useState<AdminTab>('reports');
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2">
        <StatNav stats={stats} tab={tab} onChange={setTab} />
        <ActivityPanel days={stats?.daily} />
      </div>
      {tab === 'reports' ? <ReportsTab /> : null}
      {tab === 'threads' ? <ThreadsTab /> : null}
      {tab === 'comments' ? <CommentsTab /> : null}
      {tab === 'accounts' ? <AccountsTab selfId={selfId} /> : null}
    </>
  );
}

export function AdminPanel() {
  const t = useTranslations('admin');
  const d = useTranslations('discussions');
  const locale = useLocale();
  const account = useAccount();
  const hydrated = useHydrated();
  const me = account.data?.account ?? null;
  const isAdmin = hydrated && Boolean(me?.isAdmin);
  const stats = useAdminStats(isAdmin);
  const { fetching, refresh } = useAdminRefresh();

  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-8 py-10 md:py-14`}>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex max-w-[720px] flex-col gap-3">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{t('h1')}</h1>
          <p className="m-0 text-[15px] text-text2">{t('lead')}</p>
          {isAdmin && stats.dataUpdatedAt ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="num m-0 text-[13px] text-text3">{t('updated', { time: formatDateTime(new Date(stats.dataUpdatedAt).toISOString(), locale) })}</p>
              <button type="button" onClick={() => void refresh()} disabled={fetching} className={`${linkButton} inline-flex items-center gap-1.5 text-[13px] disabled:opacity-60`}>
                <span className={`flex ${fetching ? 'animate-spin motion-reduce:animate-none' : ''}`}>
                  <RefreshIcon size={14} />
                </span>
                {t('refresh')}
              </button>
            </div>
          ) : null}
        </div>
        <Suspense fallback={null}>
          <AccountBar />
        </Suspense>
      </div>
      {!hydrated || account.isPending ? null : !me ? (
        <p className="m-0 text-[15px] text-text2">{t('signInFirst')}</p>
      ) : !me.isAdmin ? (
        <p className="m-0 text-[15px] text-text2">{t('notAdmin')}</p>
      ) : (
        <AdminDashboard selfId={me.id} stats={stats.data} />
      )}
      <Link href="/discussions" className={`${linkButton} self-start`}>
        {d('back')}
      </Link>
    </main>
  );
}
