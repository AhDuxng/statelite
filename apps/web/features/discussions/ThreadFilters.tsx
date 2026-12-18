'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { SearchIcon } from '@/components/ui/icons';
import { quietButton } from '@/components/ui/buttonStyles';
import { useRouter } from '@/i18n/navigation';
import { threadLabels, threadQueryString, type ThreadQuery, type ThreadSort } from './lib/discussions';

const selectClass =
  'h-11 rounded-lg border border-line-strong bg-white px-3 text-[15px] text-ink outline-none hover:border-primary focus:border-primary';

export function ThreadFilters({ query }: { query: ThreadQuery }) {
  const t = useTranslations('discussions');
  const router = useRouter();
  const [text, setText] = useState(query.q);
  const go = (change: Partial<ThreadQuery>) => router.push(`/discussions${threadQueryString(query, change)}`);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    go({ q: text.trim() });
  };
  const sorts: { value: ThreadSort; label: string }[] = [
    { value: 'new', label: t('sortNew') },
    { value: 'active', label: t('sortActive') },
    { value: 'comments', label: t('sortComments') },
    { value: 'old', label: t('sortOld') },
  ];

  return (
    <div className="flex flex-wrap items-end gap-3">
      <form role="search" onSubmit={submit} className="flex min-w-[240px] flex-1 gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line-strong bg-white px-3 text-text3 transition-[border-color,box-shadow] duration-150 focus-within:border-primary focus-within:shadow-[0_0_0_3px_rgba(57,172,182,0.18)]">
          <SearchIcon />
          <input
            type="search"
            value={text}
            maxLength={100}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchLabel')}
            onChange={(event) => setText(event.target.value)}
            className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-text3"
          />
        </label>
        <button type="submit" className={quietButton}>
          {t('search')}
        </button>
      </form>
      <label className="flex flex-col gap-1 text-[13px] text-text3">
        {t('labelFilter')}
        <select value={query.label ?? ''} onChange={(event) => go({ label: (event.target.value || null) as ThreadQuery['label'] })} className={selectClass}>
          <option value="">{t('allLabels')}</option>
          {threadLabels.map((label) => (
            <option key={label} value={label}>
              {t(`labels.${label}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-text3">
        {t('sort')}
        <select value={query.sort} onChange={(event) => go({ sort: event.target.value as ThreadSort })} className={selectClass}>
          {sorts.map((sort) => (
            <option key={sort.value} value={sort.value}>
              {sort.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
