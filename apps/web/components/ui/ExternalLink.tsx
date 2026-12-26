import type { ReactNode } from 'react';
import { ExternalIcon } from './icons';

interface ExternalLinkProps {
  href: string;
  newTabLabel: string;
  className?: string;
  children: ReactNode;
}

export function ExternalLink({ href, newTabLabel, className = '', children }: ExternalLinkProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 ${className}`}>
      {children}
      <ExternalIcon />
      <span className="sr-only">{newTabLabel}</span>
    </a>
  );
}
