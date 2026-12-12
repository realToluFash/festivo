import type { AutomaticMessageRow, AutomaticMessages, BeforeYouComeRow } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export type CardLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; card: AutomaticMessages };

/** The row whose switch asks before turning off. */
export type Asking = 'reminders' | 'beforeYouCome';

export function remindersOf(card: AutomaticMessages): AutomaticMessageRow | null {
  return Array.isArray(card.rows)
    ? (card.rows.find((row): row is AutomaticMessageRow => row.key === 'reminders') ?? null)
    : null;
}

export function beforeOf(card: AutomaticMessages): BeforeYouComeRow | null {
  return Array.isArray(card.rows)
    ? (card.rows.find((row): row is BeforeYouComeRow => row.key === 'beforeYouCome') ?? null)
    : null;
}

export const shownOn = (row: AutomaticMessageRow | BeforeYouComeRow): boolean =>
  row.available && row.on;

export function automaticLine(load: CardLoad, t: TFunction): string | null {
  if (load.kind !== 'loaded') return null;
  if (!load.card.published) return t('eventMessages.automatic.draft');
  const reminders = remindersOf(load.card);
  if (reminders == null) return null;
  const before = beforeOf(load.card);
  const word = (on: boolean) =>
    on ? t('eventMessages.automatic.on') : t('eventMessages.automatic.off');

  return [
    t('eventMessages.automatic.reminders'),
    word(shownOn(reminders)),
    ...(before == null ? [] : [t('eventMessages.automatic.before'), word(shownOn(before))]),
  ].join(' · ');
}
