import type { GuestMessageWhatsApp } from '@soirely/api-client';
import { useEffect, useState } from 'react';

import { api } from '../../../api.ts';
import { keepAsked, keptAsked } from './whatsAppSend.ts';

/** Each offered guest's number and notice, read before the press, since the address has to be whole when it is pressed; read again with each read of the message and when the window comes back, so a link replaced meanwhile is the one pressed. */
export function useTellTexts(
  eventId: string,
  messageId: string,
  guestIds: readonly string[],
  on: boolean,
  read: unknown,
): GuestMessageWhatsApp | null {
  const [texts, setTexts] = useState<GuestMessageWhatsApp | null>(null);
  const [back, setBack] = useState(0);
  const who = guestIds.join(',');

  useEffect(() => {
    const again = () => setBack((value) => value + 1);

    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);

  useEffect(() => {
    if (!on || who === '') return;
    let current = true;

    api.guestMessageWhatsApp(eventId, messageId).then(
      (found) => current && setTexts(found),
      () => current && setTexts(null),
    );

    return () => {
      current = false;
    };
  }, [eventId, messageId, who, on, read, back]);

  return on ? texts : null;
}

/** The questions open on Who it reached's rows, kept in this tab as Send on WhatsApp's are (sc-26025). */
export function useAskedTell(
  key: string,
): [ReadonlySet<string>, (guestIds: readonly string[], open: boolean) => void] {
  const [asked, setAsked] = useState<ReadonlySet<string>>(() => keptAsked(key));

  useEffect(() => keepAsked(key, asked), [key, asked]);

  function ask(guestIds: readonly string[], open: boolean): void {
    setAsked((was) => {
      const next = new Set(was);

      for (const guestId of guestIds) {
        if (open) next.add(guestId);
        else next.delete(guestId);
      }
      return next;
    });
  }

  return [asked, ask];
}
