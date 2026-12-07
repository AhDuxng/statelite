const buttonBase =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50';

export const primaryButton = `${buttonBase} border-0 bg-primary px-5 font-medium text-ink hover:bg-primary-hover hover:text-ink hover:shadow-[0_6px_16px_-8px_rgba(31,127,136,0.6)]`;
export const outlineButton = `${buttonBase} border border-primary bg-white px-[18px] text-primary-text hover:bg-select hover:text-deep`;
export const quietButton = `${buttonBase} border border-line-strong bg-white px-[18px] text-ink hover:border-primary hover:bg-panel hover:text-ink`;
export const iconButton =
  'flex h-11 w-11 items-center justify-center rounded-lg border-0 bg-transparent text-primary-text hover:bg-select hover:text-deep active:scale-95';

export const pageContainer = 'w-full px-4 md:px-8';
