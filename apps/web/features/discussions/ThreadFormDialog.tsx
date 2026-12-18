'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { ThreadLabel } from '@statelite/api-client/types';
import { Dialog } from '@/components/ui/Dialog';
import { primaryButton, quietButton, textArea, textField } from '@/components/ui/buttonStyles';
import { ApiFailure } from '@/features/account/hooks/useAccount';
import { maxLabels, threadLabels } from './lib/discussions';
import type { ThreadInput } from './hooks/useThreadActions';

interface ThreadFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  initial: ThreadInput;
  showPublishNote: boolean;
  pending: boolean;
  onSubmit: (input: ThreadInput) => Promise<unknown>;
}

export function useErrorText() {
  const t = useTranslations('discussions');
  return (err: unknown) => {
    const code = err instanceof ApiFailure ? err.code : 'internal';
    return t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.internal');
  };
}

export function AnonymousCheckbox({ id, checked, onChange }: { id: string; checked: boolean; onChange: (value: boolean) => void }) {
  const t = useTranslations('discussions');
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 text-[14px] text-text2">
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-[18px] w-[18px] accent-[#1f7f88]" />
      {t('anonymousToggle')}
    </label>
  );
}

export function ThreadFormDialog(props: ThreadFormDialogProps) {
  const t = useTranslations('discussions');
  const errorText = useErrorText();
  const [title, setTitle] = useState(props.initial.title);
  const [body, setBody] = useState(props.initial.body);
  const [labels, setLabels] = useState<ThreadLabel[]>(props.initial.labels);
  const [anonymous, setAnonymous] = useState(props.initial.anonymous);
  const [error, setError] = useState<string | null>(null);

  const toggle = (label: ThreadLabel) =>
    setLabels((current) => (current.includes(label) ? current.filter((item) => item !== label) : current.length < maxLabels ? [...current, label] : current));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    props.onSubmit({ title: title.trim(), body: body.trim(), labels, anonymous }).catch((err: unknown) => setError(errorText(err)));
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.title}
      closeLabel={t('cancel')}
      maxWidth={640}
      footer={
        <>
          <button type="button" className={quietButton} onClick={() => props.onOpenChange(false)}>
            {t('cancel')}
          </button>
          <button type="submit" form="threadForm" disabled={props.pending || title.trim().length < 3 || body.trim().length === 0} className={primaryButton}>
            {props.submitLabel}
          </button>
        </>
      }
    >
      <form id="threadForm" onSubmit={submit} className="flex flex-col gap-5 px-6 py-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="threadTitle" className="text-[14px] font-medium text-text2">
            {t('titleField')}
          </label>
          <input id="threadTitle" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} className={textField} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="threadBody" className="text-[14px] font-medium text-text2">
            {t('bodyField')}
          </label>
          <textarea
            id="threadBody"
            value={body}
            maxLength={5000}
            rows={6}
            placeholder={t('bodyPlaceholder')}
            onChange={(event) => setBody(event.target.value)}
            className={textArea}
          />
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[14px] font-medium text-text2">{t('labelsField')}</legend>
          <div className="flex flex-wrap gap-2">
            {threadLabels.map((label) => {
              const on = labels.includes(label);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(label)}
                  className={`h-9 rounded-full border px-3.5 text-[14px] ${
                    on ? 'border-primary bg-select font-medium text-deep' : 'border-line-strong bg-white text-text2 hover:border-primary hover:text-deep'
                  }`}
                >
                  {t(`labels.${label}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
        <AnonymousCheckbox id="threadAnonymous" checked={anonymous} onChange={setAnonymous} />
        {props.showPublishNote ? <p className="m-0 rounded-lg bg-select px-4 py-3 text-[14px] leading-relaxed text-deep">{t('publishNote')}</p> : null}
        {error ? (
          <p role="alert" className="m-0 text-[14px] text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
