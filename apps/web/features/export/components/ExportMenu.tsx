'use client';

import { useId } from 'react';
import { DownloadIcon } from '@/components/ui/icons';
import { outlineButton } from '@/components/ui/buttonStyles';
import { usePopover } from '@/lib/usePopover';

export interface ExportMenuItem {
  key: string;
  label: string;
  href?: string;
  onSelect?: () => void;
}

interface ExportMenuProps {
  label: string;
  items: ExportMenuItem[];
  busy: boolean;
  error: string | null;
}

const itemClass = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[15px] text-ink hover:bg-select hover:text-deep';

export function ExportMenu({ label, items, busy, error }: ExportMenuProps) {
  const { rootRef, open, setOpen } = usePopover();
  const menuId = useId();

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={busy}
        onClick={() => setOpen(!open)}
        className={`${outlineButton} w-full sm:w-auto`}
      >
        <DownloadIcon />
        {label}
      </button>
      {open ? (
        <ul id={menuId} className="absolute left-0 top-12 sm:left-auto sm:right-0 z-20 min-w-52 rounded-lg border border-line bg-white p-1 shadow-lg">
          {items.map((item) => (
            <li key={item.key}>
              {item.href ? (
                <a href={item.href} download className={itemClass} onClick={() => setOpen(false)}>
                  {item.label}
                </a>
              ) : (
                <button
                  type="button"
                  className={itemClass}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect?.();
                  }}
                >
                  {item.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="absolute left-0 top-12 sm:left-auto sm:right-0 whitespace-nowrap text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
