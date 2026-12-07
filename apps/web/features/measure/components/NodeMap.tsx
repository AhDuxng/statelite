import type { RefObject } from 'react';

interface NodeMapProps {
  mapRef: RefObject<HTMLDivElement | null>;
  label: string;
}

export function NodeMap({ mapRef, label }: NodeMapProps) {
  return (
    <div className="absolute inset-0">
      <div ref={mapRef} role="img" aria-label={label} className="h-full w-full" />
    </div>
  );
}
