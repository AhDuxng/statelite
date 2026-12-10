'use client';

import { useTranslations } from 'next-intl';
import { primaryButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';
import { forgetLastResult } from '@/lib/lastResult';

export function AgainLink() {
  const t = useTranslations('result');
  return (
    <Link href="/" onClick={() => forgetLastResult()} className={primaryButton}>
      {t('again')}
    </Link>
  );
}
