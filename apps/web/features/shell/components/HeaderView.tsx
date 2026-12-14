import { Link } from '@/i18n/navigation';
import { SettingsIcon, LogoMark } from '@/components/ui/icons';
import { iconButton, pageContainer } from '@/components/ui/buttonStyles';

export interface NavItem {
  href: string;
  label: string;
  active: boolean;
}

interface HeaderViewProps {
  items: NavItem[];
  homeLabel: string;
  navLabel: string;
  settingsLabel: string;
  languageLabel: string;
  locale: string;
  onOpenSettings: () => void;
  onLocaleChange: (locale: 'vi' | 'en') => void;
}

function pillClass(on: boolean): string {
  return `h-8 min-w-11 rounded-full border-0 px-3 text-[13px] font-medium tracking-[0.06em] ${
    on ? 'bg-primary text-ink' : 'bg-transparent text-muted hover:bg-select hover:text-deep'
  }`;
}

export function HeaderView(props: HeaderViewProps) {
  return (
    <header className="border-b border-line">
      <div className={`${pageContainer} flex min-h-[72px] flex-wrap items-center gap-x-10 gap-y-0`}>
        <Link href="/" aria-label={props.homeLabel} className="flex items-center gap-2.5 text-ink hover:text-ink">
          <LogoMark />
          <span className="font-display text-[18px] font-bold tracking-[0.12em]">STATELITE</span>
        </Link>
        <nav aria-label={props.navLabel} className="order-3 -mx-4 flex w-[calc(100%+2rem)] flex-auto gap-x-4 overflow-x-auto text-[15px] md:gap-x-7 md:text-[16px] whitespace-nowrap px-4 [scrollbar-width:none] md:order-none md:mx-0 md:w-auto md:overflow-visible md:px-0">
          {props.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={`py-3 md:py-6 ${item.active ? 'font-medium text-ink shadow-[inset_0_-2px_0_#39ACB6]' : 'text-muted shadow-[inset_0_0_0_#39ACB6] hover:text-ink hover:shadow-[inset_0_-2px_0_#CFEDEF]'}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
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
        </div>
      </div>
    </header>
  );
}
