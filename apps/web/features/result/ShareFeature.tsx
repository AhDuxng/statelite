'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ShareIcon } from '@/components/ui/icons';
import { outlineButton } from '@/components/ui/buttonStyles';
import { ShareDialog } from './components/ShareDialog';
import { useShareLinks } from './hooks/useShareLinks';

export function ShareFeature({ shareId }: { shareId: string }) {
  const t = useTranslations('share');
  const resultT = useTranslations('result');
  const common = useTranslations('common');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const links = useShareLinks(`/${locale}/result/${shareId}`, `/${locale}/result/${shareId}/opengraph-image`);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={outlineButton}>
        <ShareIcon />
        {resultT('share')}
      </button>
      {open ? (
        <ShareDialog
          open={open}
          onOpenChange={setOpen}
          labels={{
            title: t('h1'),
            close: common('close'),
            linkAria: t('linkAria'),
            copy: links.copied ? t('copied') : t('copy'),
            download: t('download'),
            details: t('details'),
            privacy: t('privacy'),
            previewAlt: t('previewAlt'),
            zalo: t('zalo'),
            facebook: t('facebook'),
            x: t('x'),
          }}
          url={links.url}
          imageUrl={links.imageUrl}
          imageName={`statelite-${shareId}.png`}
          facebookUrl={links.facebookUrl}
          xUrl={links.xUrl}
          onCopy={links.copy}
          onZalo={links.nativeShare}
        />
      ) : null}
    </>
  );
}
