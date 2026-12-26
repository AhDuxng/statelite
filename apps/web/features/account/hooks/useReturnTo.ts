'use client';

import { usePathname, useSearchParams } from 'next/navigation';

export function useReturnTo(): string {
  const pathname = usePathname();
  const query = new URLSearchParams(useSearchParams().toString());
  query.delete('authError');
  const rest = query.toString();
  return rest ? `${pathname}?${rest}` : pathname;
}
