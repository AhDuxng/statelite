'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { SettingsPanel } from '@/features/settings/SettingsPanel';
import { HeaderView } from './components/HeaderView';

const navRoutes = [
  { href: '/', key: 'test' },
  { href: '/map', key: 'map' },
  { href: '/reports', key: 'reports' },
  { href: '/history', key: 'history' },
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
  return (
    <>
      <HeaderView
        items={navRoutes.map((route) => ({ href: route.href, label: t(route.key), active: isActive(pathname, route.href) }))}
        homeLabel={t('home')}
        navLabel={t('main')}
        settingsLabel={t('settings')}
        languageLabel={t('language')}
        locale={locale}
        onOpenSettings={() => setSettingsOpen(true)}
        onLocaleChange={(next) => router.replace(pathname, { locale: next })}
      />
      <SettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
