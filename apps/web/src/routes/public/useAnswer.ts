import { ApiError } from '@soirely/api-client';
import { type Freshness, type SeatAsk, NEEDS_CONNECTION_KEYS, tapNow } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { itemName } from '../app/events/howItsGoingRead.ts';

export interface AnswerPress {
  about: SeatAsk;
  who: string;
  with: string | null;
}

export function seatAskKey({ course, item }: SeatAsk): string {
  return `${course.course.id}|${item.key}`;
}

export function answerLine(t: TFunction, { course, item }: SeatAsk, chosen: string | null): string {
  return chosen == null
    ? t('service.runOut.without', { item: itemName(t, item.name) })
    : t('service.runOut.now', {
        item: itemName(t, course.items.find((one) => one.key === chosen)?.name ?? null),
      });
}

function refusalLine(t: TFunction, error: unknown, { about, who }: AnswerPress): string {
  if (error instanceof ApiError) {
    if (error.is('plate_stage_invalid')) return t('service.ask.dishing', { name: who });
    if (error.is('item_not_run_out'))
      return t('service.going.runOut.saidAvailable', { item: itemName(t, about.item.name) });
  }

  return t('service.going.failed');
}

/** Records an answer, or a change to one, at once: it needs a connection and nothing is kept to send later (sc-4028). */
export function useAnswer(
  eventId: string,
  freshness: Freshness,
  { say, after }: { say: (line: string) => void; after: () => void },
) {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<string | null>(null);
  const sending = useRef(new Set<string>());

  async function answer(press: AnswerPress): Promise<void> {
    const { about, who } = press;
    const key = `${about.guest.id}|${seatAskKey(about)}`;
    if (sending.current.has(key)) return;
    if (typeof tapNow('answer', freshness) === 'object') {
      setRefused(t(NEEDS_CONNECTION_KEYS.answer ?? ''));
      return;
    }
    setRefused(null);
    // Emptied first, so the same answer given again is read out again.
    say('');
    sending.current.add(key);
    try {
      await api.answerRunOut(
        eventId,
        about.course.course.id,
        { item: about.item.key, guest: about.guest.id, with: press.with },
        crypto.randomUUID(),
      );
      say(t('service.ask.said', { name: who, choice: answerLine(t, about, press.with) }));
    } catch (error) {
      setRefused(refusalLine(t, error, press));
    } finally {
      sending.current.delete(key);
      after();
    }
  }

  return { refused, answer, clear: () => setRefused(null) };
}
