import type { AutomaticMessageRow, AutomaticMessages } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export type CardLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; card: AutomaticMessages };

export function remindersOf(card: AutomaticMessages): AutomaticMessageRow | null {
  return Array.isArray(card.rows)
    ? (card.rows.find((row) => row.key === 'reminders') ?? null)
    : null;
}

export const shownOn = (row: AutomaticMessageRow): boolean => row.available && row.on;

export function automaticLine(load: CardLoad, t: TFunction): string | null {
  if (load.kind !== 'loaded') return null;
  if (!load.card.published) return t('eventMessages.automatic.draft');
  const row = remindersOf(load.card);
  if (row == null) return null;

  return [
    t('eventMessages.automatic.reminders'),
    shownOn(row) ? t('eventMessages.automatic.on') : t('eventMessages.automatic.off'),
  ].join(' · ');
}
