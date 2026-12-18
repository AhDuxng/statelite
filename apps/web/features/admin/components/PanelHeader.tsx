import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { quietButton, textField } from '@/components/ui/buttonStyles';

export const listLimit = 200;

export function PanelHeader({ title, count, actionFailed, children }: { title: string; count: number | null; actionFailed: boolean; children?: ReactNode }) {
  const t = useTranslations('admin');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 id="admin-panel-title" className="m-0 text-[22px] font-medium text-deep">{title}</h2>
          {count === null ? null : (
            <span className="num text-[13px] text-text3">{count >= listLimit ? t('itemCountCapped', { count }) : t('itemCount', { count })}</span>
          )}
        </div>
        {children}
      </div>
      {actionFailed ? (
        <p role="alert" className="m-0 rounded-lg bg-danger/10 px-4 py-3 text-[14px] text-danger">
          {t('actionError')}
        </p>
      ) : null}
    </div>
  );
}

export function SearchForm({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const t = useTranslations('admin');
  const [text, setText] = useState(value);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(text.trim());
  };
  return (
    <form role="search" onSubmit={submit} className="flex w-full max-w-[420px] gap-2">
      <input
        type="search"
        value={text}
        aria-label={t('search')}
        placeholder={t('searchPlaceholder')}
        onChange={(event) => {
          setText(event.target.value);
          if (event.target.value === '' && value !== '') onSearch('');
        }}
        className={`${textField} min-w-0 flex-1`}
      />
      <button type="submit" className={quietButton}>
        {t('search')}
      </button>
    </form>
  );
}
