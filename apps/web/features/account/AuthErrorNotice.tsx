'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { pageContainer } from '@/components/ui/buttonStyles';

export function AuthErrorNotice() {
  const t = useTranslations('auth');
  const code = useSearchParams().get('authError');
  if (!code) return null;
  return (
    <p role="alert" className={`${pageContainer} m-0 border-b border-line bg-panel py-3 text-[14px] text-danger`}>
      {t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.internal')}
    </p>
  );
}
