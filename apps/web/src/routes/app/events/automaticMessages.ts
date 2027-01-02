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

/** Also by WhatsApp (sc-181859) shows on a published event while the reminders are on, a saved ask is still due, or it is itself on, so consent can always be withdrawn. */
export const whatsAppShown = (published: boolean, row: AutomaticMessageRow): boolean =>
  published && (shownOn(row) || (row.savedAsks ?? []).length > 0 || row.whatsApp === true);

/** Its figure: still being worked out, unavailable, none at 0, or the credits. An off switch cannot be turned on without one. */
export type WhatsAppFigure =
  | { kind: 'working' }
  | { kind: 'unavailable' }
  | { kind: 'none' }
  | { kind: 'credits'; credits: number };

export function whatsAppFigure(row: AutomaticMessageRow, working: boolean): WhatsAppFigure {
  if (working) return { kind: 'working' };
  if (row.whatsAppCredits == null) return { kind: 'unavailable' };

  return row.whatsAppCredits > 0
    ? { kind: 'credits', credits: row.whatsAppCredits }
    : { kind: 'none' };
}

export const whatsAppCanTurnOn = (figure: WhatsAppFigure): boolean =>
  figure.kind === 'credits' || figure.kind === 'none';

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
