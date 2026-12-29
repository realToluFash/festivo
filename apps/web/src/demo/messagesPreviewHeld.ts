import { useState } from 'react';

export const PREVIEW_HELD_GROUP =
  'An invitation’s preview that loads after its send check opens (sc-207882)';

export const PREVIEW_HELD_STATES = [
  {
    key: 'invitePreviewHeld',
    name: 'Every guest’s preview is held back, to let through while the send check is open',
  },
] as const;

export function isPreviewHeldState(state: string | null): boolean {
  return PREVIEW_HELD_STATES.some((one) => one.key === state);
}

export interface HeldPreview {
  /** Asked for the guest To now starts with, and not answered yet. */
  waits: boolean;
  letThrough: () => void;
}

/** Each guest's preview is asked for anew, as the product asks: only the last one answered is kept. */
export function useHeldPreview(state: string | null, guestId: string | null): HeldPreview {
  const [answered, setAnswered] = useState<string | null>(null);

  return {
    waits: isPreviewHeldState(state) && guestId != null && guestId !== answered,
    letThrough: () => setAnswered(guestId),
  };
}
