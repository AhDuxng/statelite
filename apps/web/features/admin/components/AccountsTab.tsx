import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/Avatar';
import { smallButton } from '@/components/ui/buttonStyles';
import { formatDate, formatNumber } from '@/lib/format';
import { adminCalls, useAdminAccounts, useAdminAction } from '../hooks/useAdmin';
import { Actions, AdminTable, Badge, Badges, Cell, dangerButton, Email, Row, TableState } from './AdminTable';
import { PanelHeader, SearchForm } from './PanelHeader';

export function AccountsTab({ selfId }: { selfId: string }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const [q, setQ] = useState('');
  const accounts = useAdminAccounts(q, true);
  const action = useAdminAction();
  const items = accounts.data ?? [];
  const count = (value: number) => formatNumber(value, locale, 0);

  return (
    <section aria-labelledby="admin-panel-title" className="flex flex-col gap-4">
      <PanelHeader title={t('tabAccounts')} count={accounts.data ? items.length : null} actionFailed={action.isError}>
        <SearchForm value={q} onSearch={setQ} />
      </PanelHeader>
      <TableState loading={accounts.isPending} error={accounts.isError} emptyText={items.length === 0 ? (q ? t('emptySearch', { q }) : t('emptyAccounts')) : null}>
        <AdminTable
          columns={[
            { label: t('colAccount'), className: 'w-[34%]' },
                        { label: t('colPosts'), className: 'text-right' },
            { label: t('colCreated') },
            { label: t('colLastSeen') },
            { label: t('colStatus') },
            { label: t('colActions'), hidden: true },
          ]}
        >
          {items.map((account) => (
            <Row key={account.id}>
              <Cell>
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar email={account.email} size="sm" />
                  <span className="min-w-0 text-[15px] font-medium text-ink [overflow-wrap:anywhere]">
                    <Email value={account.email} />
                  </span>
                  {account.isAdmin ? <Badge tone="teal">{t('adminBadge')}</Badge> : null}
                </div>
              </Cell>
              <Cell label={t('colPosts')} className="num whitespace-nowrap text-right text-text2 max-md:text-left">
                {count(account.threads)} / {count(account.comments)}
              </Cell>
              <Cell label={t('colCreated')} className="num whitespace-nowrap text-text2">
                {formatDate(account.createdAt, locale)}
              </Cell>
              <Cell label={t('colLastSeen')} className="num whitespace-nowrap text-text2">
                {formatDate(account.lastSeenAt, locale)}
              </Cell>
              <Cell label={t('colStatus')}>
                <Badges>{account.bannedAt ? <Badge tone="danger">{t('banned')}</Badge> : <Badge>{t('active')}</Badge>}</Badges>
              </Cell>
              <Cell>
                <Actions>
                  {account.id === selfId ? null : (
                    <button
                      type="button"
                      className={account.bannedAt ? smallButton : dangerButton}
                      disabled={action.isPending}
                      onClick={() => {
                        if (account.bannedAt || window.confirm(t('banConfirm', { email: account.email }))) {
                          action.mutate(adminCalls.setAccountBanned(account.id, !account.bannedAt));
                        }
                      }}
                    >
                      {account.bannedAt ? t('unban') : t('ban')}
                    </button>
                  )}
                </Actions>
              </Cell>
            </Row>
          ))}
        </AdminTable>
      </TableState>
    </section>
  );
}
