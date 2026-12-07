'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { CheckIcon } from '@/components/ui/icons';
import type { SessionContext } from '@statelite/api-client/types';

type Purchase = NonNullable<SessionContext['purchaseChannel']>;

interface ConsentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showConsent: boolean;
  askConnection: boolean;
  askPurchase: boolean;
  connection: 'wifi' | 'ethernet' | null;
  purchase: Purchase | null;
  estimateMb: number | null;
  onConnectionChange: (value: 'wifi' | 'ethernet') => void;
  onPurchaseChange: (value: Purchase) => void;
  onAgree: () => void;
}

function chipClass(on: boolean): string {
  return `h-10 rounded-full px-3.5 text-[14px] ${on ? 'border border-primary bg-primary font-medium text-ink' : 'border border-line-strong bg-white text-text2 hover:border-primary hover:bg-select hover:text-deep'}`;
}

export function ConsentSheet(props: ConsentSheetProps) {
  const t = useTranslations('consent');
  const purchases: { value: Purchase; label: string }[] = [
    { value: 'starlink', label: t('buyStarlink') },
    { value: 'viettel', label: t('buyViettel') },
    { value: 'fpt', label: t('buyFpt') },
    { value: 'skip', label: t('buySkip') },
  ];
  return (
    <RadixDialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-[rgba(11,20,24,0.55)]" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] animate-sheet-in w-full max-w-[520px] flex-col gap-[18px] overflow-y-auto rounded-t-[20px] bg-white px-6 pb-6 pt-3 shadow-[0_-12px_32px_-12px_rgba(0,0,0,0.4)] md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:rounded-[20px]"
        >
          <span aria-hidden="true" className="h-1 w-10 self-center rounded-sm bg-[#D5DFE2]" />
          <RadixDialog.Title className="title-display m-0 text-[22px] leading-[1.2]">{t('h1')}</RadixDialog.Title>
          {props.showConsent ? (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-[15px] text-text2">
              {[t('c1'), t('c2'), t('c3')].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <span className="mt-0.5 text-primary-text">
                    <CheckIcon size={16} />
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          ) : null}
          {props.askConnection ? (
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-[15px] font-medium">{t('qConn')}</legend>
              <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-primary">
                {(['wifi', 'ethernet'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={props.connection === value}
                    onClick={() => props.onConnectionChange(value)}
                    className={`h-11 border-0 text-[15px] ${props.connection === value ? 'bg-primary font-medium text-ink' : 'bg-white text-text2 hover:bg-select hover:text-deep'}`}
                  >
                    {value === 'wifi' ? t('wifi') : t('lan')}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          {props.askPurchase ? (
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-2 p-0 text-[15px] font-medium">{t('qBuy')}</legend>
              <div className="flex flex-wrap gap-2">
                {purchases.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={props.purchase === option.value}
                    onClick={() => props.onPurchaseChange(option.value)}
                    className={chipClass(props.purchase === option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <p className="m-0 text-[14px] text-muted">
            {props.estimateMb ? t('data', { mb: Math.round(props.estimateMb) }) : t('dataUnknown')}
          </p>
          <button
            type="button"
            onClick={props.onAgree}
            className="flex h-[52px] items-center justify-center rounded-[10px] border-0 bg-primary text-[17px] font-medium text-ink"
          >
            {t('agree')}
          </button>
          <Link href="/privacy" className="self-center rounded-md px-2 py-1 text-[14px] hover:bg-select">
            {t('privacy')}
          </Link>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
