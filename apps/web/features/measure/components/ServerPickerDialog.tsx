'use client';

import { useTranslations } from 'next-intl';
import type { ApiNode } from '@statelite/api-client/types';
import { Dialog } from '@/components/ui/Dialog';
import { outlineButton, primaryButton } from '@/components/ui/buttonStyles';

interface ServerPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodes: ApiNode[];
  rttText: (nodeId: string) => string;
  mode: 'auto' | 'manual';
  draftId: string | null;
  onModeChange: (mode: 'auto' | 'manual') => void;
  onDraftChange: (nodeId: string) => void;
  onConfirm: () => void;
  mapNode: React.ReactNode;
}

function segClass(on: boolean): string {
  return `h-10 border-0 px-4 text-[15px] ${on ? 'bg-primary font-medium text-ink' : 'bg-white text-text2 hover:bg-select hover:text-deep'}`;
}

export function ServerPickerDialog(props: ServerPickerDialogProps) {
  const t = useTranslations('serverPicker');
  const common = useTranslations('common');
  const statusLabel = (status: ApiNode['status']) =>
    status === 'ready' ? t('statusReady') : status === 'busy' ? t('statusBusy') : t('statusSoon');
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('h1')}
      closeLabel={common('close')}
      maxWidth={880}
      headerExtra={
        <div role="group" aria-label={t('modeAria')} className="hidden overflow-hidden rounded-lg border border-primary sm:flex">
          <button type="button" aria-pressed={props.mode === 'auto'} onClick={() => props.onModeChange('auto')} className={segClass(props.mode === 'auto')}>
            {t('auto')}
          </button>
          <button type="button" aria-pressed={props.mode === 'manual'} onClick={() => props.onModeChange('manual')} className={segClass(props.mode === 'manual')}>
            {t('manual')}
          </button>
        </div>
      }
      footer={
        <>
          <button type="button" onClick={() => props.onOpenChange(false)} className={outlineButton}>
            {common('cancel')}
          </button>
          <button type="button" onClick={props.onConfirm} className={primaryButton}>
            {t('use')}
          </button>
        </>
      }
    >
      <div className="flex min-h-[420px] flex-col md:flex-row">
        <div className="flex flex-1 flex-col gap-3.5 border-line px-6 py-5 md:border-r">
          {props.mode === 'auto' ? <p className="m-0 text-[15px] text-text2">{t('autoNote')}</p> : null}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {props.nodes.map((node) => {
              const disabled = node.status === 'soon';
              const on = node.id === props.draftId;
              return (
                <li key={node.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={on}
                    onClick={() => props.onDraftChange(node.id)}
                    className={`flex min-h-16 w-full items-center justify-between gap-3 rounded-[10px] px-4 py-2.5 text-ink ${
                      disabled
                        ? 'border border-dashed border-line-strong bg-white opacity-70'
                        : on
                          ? 'border-2 border-primary bg-select'
                          : 'border border-line-strong bg-white hover:border-primary hover:bg-panel'
                    }`}
                  >
                    <span className="flex flex-col items-start text-left leading-[1.3]">
                      <span className="text-[16px] text-primary-text">{node.name}</span>
                      <span className="text-[13px] text-muted">{[node.id, node.city].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex flex-col items-end leading-[1.3]">
                      <span className="num text-[16px] text-primary-text">{props.rttText(node.id)}</span>
                      <span className="text-[13px] text-muted">{statusLabel(node.status)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="m-0 mt-auto text-[13px] text-muted">{t('rttNote')}</p>
        </div>
        <div className="relative min-h-[280px] flex-1 overflow-hidden bg-sea">{props.mapNode}</div>
      </div>
    </Dialog>
  );
}
