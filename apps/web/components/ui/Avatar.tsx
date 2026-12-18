import { PersonIcon } from './icons';

export function Avatar({ email, size = 'md' }: { email: string | null; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'h-7 w-7 text-[13px]' : 'h-9 w-9 text-[15px]';
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-select font-medium text-deep ${box}`}>
      {email ? email.charAt(0).toUpperCase() : <PersonIcon size={size === 'sm' ? 14 : 16} />}
    </span>
  );
}
