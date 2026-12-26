import type { ReactNode, RefObject } from 'react';
import { Link } from '@/i18n/navigation';
import { SettingsIcon, LogoMark } from '@/components/ui/icons';
import { iconButton, pageContainer } from '@/components/ui/buttonStyles';

export interface NavItem {
  href: string;
  label: string;
  active: boolean;
}

interface HeaderViewProps {
  navRef: RefObject<HTMLElement | null>;
  items: NavItem[];
  homeLabel: string;
  navLabel: string;
  settingsLabel: string;
  languageLabel: string;
  locale: string;
  onOpenSettings: () => void;
  onLocaleChange: (locale: 'vi' | 'en') => void;
  account: ReactNode;
}

function pillClass(on: boolean): string {
  return `h-8 min-w-9 rounded-full border-0 px-2 text-[13px] sm:min-w-11 sm:px-3 font-medium tracking-[0.06em] ${
    on ? 'bg-primary text-ink' : 'bg-transparent text-muted hover:bg-select hover:text-deep'
  }`;
}

export function HeaderView(props: HeaderViewProps) {
  return (
    <header className="border-b border-line">
      <div className={`${pageContainer} flex min-h-[72px] flex-wrap items-center gap-x-2 gap-y-0 xl:gap-x-4 2xl:gap-x-10`}>
        <Link href="/" aria-label={props.homeLabel} className="flex items-center gap-2.5 text-ink hover:text-ink">
          <LogoMark />
          <span className="font-display text-[16px] font-bold tracking-[0.08em] sm:text-[18px] sm:tracking-[0.12em]">STATELITE</span>
        </Link>
        <nav ref={props.navRef} aria-label={props.navLabel} className="order-3 -mx-4 flex w-[calc(100%+2rem)] flex-auto gap-x-4 overflow-x-auto text-[15px] whitespace-nowrap px-4 [mask-image:linear-gradient(to_right,black_calc(100%-1.75rem),transparent)] [scrollbar-width:none] xl:[mask-image:none] xl:order-none xl:mx-0 xl:w-auto xl:gap-x-5 xl:overflow-visible xl:px-0 xl:text-[16px] 2xl:gap-x-7">
          {props.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={`py-3 xl:py-6 ${item.active ? 'font-medium text-ink shadow-[inset_0_-2px_0_#39ACB6]' : 'text-muted shadow-[inset_0_0_0_#39ACB6] hover:text-ink hover:shadow-[inset_0_-2px_0_#CFEDEF]'}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2 xl:ml-0">
          <button
            type="button"
            onClick={props.onOpenSettings}
            aria-label={props.settingsLabel}
            title={props.settingsLabel}
            className={iconButton}
          >
            <SettingsIcon />
          </button>
          <div role="group" aria-label={props.languageLabel} className="flex rounded-full border border-primary p-[3px]">
            <button type="button" aria-pressed={props.locale === 'vi'} onClick={() => props.onLocaleChange('vi')} className={pillClass(props.locale === 'vi')}>
              VI
            </button>
            <button type="button" aria-pressed={props.locale === 'en'} onClick={() => props.onLocaleChange('en')} className={pillClass(props.locale === 'en')}>
              EN
            </button>
          </div>
          {props.account}
        </div>
      </div>
    </header>
  );
}
