import type { PointerEvent } from 'react';

// Lifting a finger also fires pointerleave; the value read by a tap stays until the next one.
export function onMouseLeave(leave: () => void) {
  return (event: PointerEvent) => {
    if (event.pointerType === 'mouse') leave();
  };
}
