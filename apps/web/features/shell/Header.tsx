'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { AccountMenu, AccountMenuPlaceholder } from '@/features/account/AccountMenu';
import { AuthErrorNotice } from '@/features/account/AuthErrorNotice';
import { SettingsPanel } from '@/features/settings/SettingsPanel';
import { HeaderView } from './components/HeaderView';
import { useActiveInView } from './hooks/useActiveInView';
import { useLastResult } from './hooks/useLastResult';

const navRoutes = [
  { href: '/', key: 'test' },
  { href: '/dashboard', key: 'dashboard' },
  { href: '/charts', key: 'charts' },
  { href: '/map', key: 'map' },
  { href: '/reports', key: 'reports' },
  { href: '/network', key: 'network' },
  { href: '/history', key: 'history' },
  { href: '/discussions', key: 'discussions' },
  { href: '/guide', key: 'guide' },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/' || pathname.startsWith('/result');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Header() {
  const t = useTranslations('nav');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const lastResult = useLastResult();
  const navRef = useActiveInView(pathname);
  const hrefFor = (href: string) => (href === '/' && lastResult ? `/result/${lastResult.shareId}` : href);
  return (
    <>
      <HeaderView
        navRef={navRef}
        items={navRoutes.map((route) => ({ href: hrefFor(route.href), label: t(route.key), active: isActive(pathname, route.href) }))}
        homeLabel={t('home')}
        navLabel={t('main')}
        settingsLabel={t('settings')}
        languageLabel={t('language')}
        locale={locale}
        onOpenSettings={() => setSettingsOpen(true)}
        onLocaleChange={(next) => router.replace(pathname, { locale: next })}
        account={
          <Suspense fallback={<AccountMenuPlaceholder />}>
            <AccountMenu />
          </Suspense>
        }
      />
      <Suspense fallback={null}>
        <AuthErrorNotice />
      </Suspense>
      <SettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
