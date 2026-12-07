'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { iconButton } from './buttonStyles';
import { CloseIcon } from './icons';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  closeLabel: string;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  maxWidth?: number;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, title, closeLabel, headerExtra, footer, maxWidth = 720, children }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-[rgba(11,20,24,0.55)]" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 animate-dialog-in flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_48px_-24px_rgba(11,20,24,0.5)]"
          style={{ maxWidth }}
        >
          <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-5">
            <RadixDialog.Title className="title-display m-0 text-[24px]">{title}</RadixDialog.Title>
            <div className="flex items-center gap-4">
              {headerExtra}
              <RadixDialog.Close
                aria-label={closeLabel}
                className={iconButton}
              >
                <CloseIcon />
              </RadixDialog.Close>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer ? <footer className="flex justify-end gap-3 border-t border-line px-6 py-4">{footer}</footer> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
