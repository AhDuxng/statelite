import { Avatar } from '@/components/ui/Avatar';
import { iconButton, outlineButton } from '@/components/ui/buttonStyles';
import { ChevronIcon, PersonIcon } from '@/components/ui/icons';
import { Link } from '@/i18n/navigation';
import { usePopover } from '@/lib/usePopover';

const itemClass = 'flex w-full items-center rounded-md border-0 bg-transparent px-3 py-2.5 text-left text-[15px] hover:bg-select disabled:opacity-60';

export function SignInButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <>
      <button type="button" onClick={onClick} className={`${outlineButton} text-[15px] max-sm:hidden`}>
        {label}
      </button>
      <button type="button" onClick={onClick} aria-label={label} title={label} className={`${iconButton} sm:hidden`}>
        <PersonIcon size={22} />
      </button>
    </>
  );
}

interface AccountMenuViewProps {
  email: string;
  buttonLabel: string;
  signedInLabel: string;
  adminLabel: string | null;
  signOutLabel: string;
  deleteLabel: string;
  busy: boolean;
  onSignOut: () => void;
  onDelete: () => void;
}

export function AccountMenuView(props: AccountMenuViewProps) {
  const { rootRef, open, setOpen } = usePopover();
  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={props.buttonLabel}
        title={props.buttonLabel}
        onClick={() => setOpen(!open)}
        className="flex h-11 items-center gap-1 rounded-lg border-0 bg-transparent px-1 text-primary-text hover:bg-select hover:text-deep"
      >
        <Avatar email={props.email} />
        <span className="max-sm:hidden">
          <ChevronIcon />
        </span>
      </button>
      {open ? (
        <div className="absolute right-0 top-12 z-30 w-64 rounded-lg border border-line bg-white p-1 shadow-lg">
          <p className="m-0 border-b border-line px-3 pb-2.5 pt-2 text-[13px] text-text3">
            {props.signedInLabel}
            <span className="block break-all text-[14px] text-ink">{props.email}</span>
          </p>
          <ul className="m-0 list-none p-0 pt-1">
            {props.adminLabel ? (
              <li>
                <Link href="/admin" onClick={() => setOpen(false)} className={`${itemClass} text-ink hover:text-deep`}>
                  {props.adminLabel}
                </Link>
              </li>
            ) : null}
            <li>
              <button type="button" disabled={props.busy} onClick={choose(props.onSignOut)} className={`${itemClass} text-ink hover:text-deep`}>
                {props.signOutLabel}
              </button>
            </li>
            <li className="mt-1 border-t border-line pt-1">
              <button type="button" disabled={props.busy} onClick={choose(props.onDelete)} className={`${itemClass} text-danger`}>
                {props.deleteLabel}
              </button>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
