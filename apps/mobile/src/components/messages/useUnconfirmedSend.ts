import { useEffect, useEffectEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import type { Unsure } from '../../kit/guestMessages.ts';
import { type UnsureSeen, unsureLine, unsureMoment } from '../../kit/unconfirmedSend.ts';
import { moveThenSay, readOut } from '../ReadOut.tsx';

const MOVE_MS = 350;

/** sc-203546: what a screen reader hears, and where it lands, as an unconfirmed send appears, is checked and settles. */
export function useUnconfirmedSend({
  message,
  shown,
  unsure,
  toStatus,
  toSend,
}: {
  message: string | null;
  shown: boolean;
  unsure: Unsure | undefined;
  toStatus: () => void;
  toSend: () => void;
}): void {
  const { t } = useTranslation();
  const was = useRef<UnsureSeen | undefined>(undefined);

  const onChange = useEffectEvent((before: UnsureSeen | undefined, now: UnsureSeen) => {
    const moment = unsureMoment(before, now);
    if (moment == null) return undefined;
    if (unsure != null)
      return moment === 'appeared'
        ? moveThenSay(unsureLine(unsure, t), toStatus)
        : readOut(unsureLine(unsure, t));
    // The check's own line says why it was not sent.
    const timer = setTimeout(toSend, MOVE_MS);

    return () => clearTimeout(timer);
  });

  const unconfirmed = unsure != null;
  const looking = unsure?.looking;
  const tries = unsure?.tries;
  useEffect(() => {
    const before = was.current;
    const now = { message, shown, unsure: unconfirmed ? true : null };
    was.current = now;

    return onChange(before, now);
  }, [unconfirmed, looking, tries, message, shown]);
}
