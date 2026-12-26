import { useState, type FormEvent, type ReactNode } from 'react';
import { primaryButton, textArea } from '@/components/ui/buttonStyles';

interface MorePanelProps {
  title: string;
  have: number;
  need: number;
  children: ReactNode;
}

export function MorePanel({ title, have, need, children }: MorePanelProps) {
  return (
    <section aria-labelledby="more-title" className="flex animate-fade-in flex-col gap-4 rounded-2xl border border-line bg-panel p-5 md:p-7">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h2 id="more-title" aria-live="polite" className="m-0 text-[20px] font-medium text-deep">
          {title}
        </h2>
        <span aria-hidden="true" className="flex gap-1.5">
          {Array.from({ length: need }, (_, index) => (
            <span key={index} className={`h-2.5 w-7 rounded-full ${index < have ? 'bg-primary' : 'bg-[#D5DFE2]'}`} />
          ))}
        </span>
      </div>
      {children}
    </section>
  );
}

interface RequestFormProps {
  label: string;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  onSubmit: (reason: string) => void;
}

export function RequestForm({ label, submitLabel, pending, error, onSubmit }: RequestFormProps) {
  const [reason, setReason] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(reason.trim());
  };
  return (
    <form onSubmit={submit} className="flex max-w-[560px] flex-col items-start gap-2.5">
      <label htmlFor="seriesReason" className="text-[15px] font-medium text-ink">
        {label}
      </label>
      <textarea id="seriesReason" required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} className={`${textArea} !min-h-[84px]`} />
      {error ? (
        <p role="alert" className="m-0 text-[14px] text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending || reason.trim() === ''} className={primaryButton}>
        {submitLabel}
      </button>
    </form>
  );
}
