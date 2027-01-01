import type { Speech } from '../writeToGuests/writeWords.ts';
import { DISH } from './nextEvening.ts';
import type { Late } from './nextNow.ts';
import { seatOf } from './nextWords.ts';

/** What a guest is getting, as the floor lead chose before the answer went. */
export function gets(speech: Speech, late: Late): string {
  const { t } = speech;
  const now =
    late.with == null
      ? t('service.runOut.without', { item: DISH[late.item] ?? '' })
      : t('service.runOut.now', { item: DISH[late.with] ?? '' });
  const choice = now.charAt(0).toLocaleLowerCase(speech.locale) + now.slice(1);

  return `${t('service.ask.said', { name: late.name ?? seatOf(speech, { seat: late.seat }), choice })}.`;
}
