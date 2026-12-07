'use client';

import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';

const refreshMs = 2000;
const maxRefreshes = 30;

export function PendingRefresher() {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      if (count > maxRefreshes) clearInterval(timer);
      else router.refresh();
    }, refreshMs);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
