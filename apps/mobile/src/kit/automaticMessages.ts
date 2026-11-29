import { ApiError, type AutomaticMessageRow, type AutomaticMessages } from '@soirely/api-client';
import { formatWallClock } from '@soirely/domain';
import type { TFunction } from 'i18next';

const KEY = 'eventMessages.automatic';

export type AutomaticLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; card: AutomaticMessages };

export function remindersOf(card: AutomaticMessages): AutomaticMessageRow | null {
  return card.rows.find((row) => row.key === 'reminders') ?? null;
}

export const shownOn = (row: AutomaticMessageRow): boolean => row.available && row.on;

export function draftLine(t: TFunction, card: AutomaticMessages): string | null {
  return card.published ? null : t(`${KEY}.draft`);
}

/** The Messages list's Automatic messages row: the switch in the card's own words, or the card's draft line. */
export function entryLine(t: TFunction, card: AutomaticMessages): string {
  const draft = draftLine(t, card);
  if (draft != null) return draft;

  return card.rows
    .map((row) => `${t(`${KEY}.reminders`)} · ${t(shownOn(row) ? `${KEY}.on` : `${KEY}.off`)}`)
    .join(' · ');
}

/** The row stays while the card loads or has failed to, with no line until it has. */
export function entryLineOf(t: TFunction, load: AutomaticLoad): string | undefined {
  return load.kind === 'loaded' ? entryLine(t, load.card) : undefined;
}

function nextDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

export interface RowView {
  name: string;
  when: string;
  limit: string;
  time: string;
  shownOn: boolean;
  /** Draft, unavailable, or without messages.manage: it shows On or Off and cannot be pressed. */
  disabled: boolean;
  hint: string;
  next: string | null;
  unavailable: string | null;
}

export function rowView(
  t: TFunction,
  row: AutomaticMessageRow,
  locale: string,
  manages: boolean,
): RowView {
  const on = shownOn(row);
  const when = t(row.noReplyBy ? `${KEY}.remindersWhenNoDate` : `${KEY}.remindersWhen`);

  return {
    name: t(`${KEY}.reminders`),
    when,
    limit: t(`${KEY}.limit`),
    time: t(`${KEY}.time`, { time: formatWallClock(row.time, locale) }),
    shownOn: on,
    disabled: !manages || !row.available,
    hint: manages ? when : `${t(`${KEY}.noSwitch`)} ${when}`,
    next:
      on && row.next != null
        ? t(`${KEY}.next`, { date: nextDay(row.next.date, locale), count: row.next.count })
        : null,
    unavailable: row.unavailable ? t(`${KEY}.unavailable`) : null,
  };
}

export type Press = { kind: 'none' } | { kind: 'confirm' } | { kind: 'switch'; on: boolean };

/** Turning off with sends waiting asks first; with none waiting, or turning on, it switches at once. */
export function pressOf(row: AutomaticMessageRow, manages: boolean): Press {
  if (!manages || !row.available) return { kind: 'none' };
  if (!row.on) return { kind: 'switch', on: true };

  return row.waiting > 0 ? { kind: 'confirm' } : { kind: 'switch', on: false };
}

export function confirmWords(t: TFunction, waiting: number): { title: string; body: string } {
  return {
    title: t(`${KEY}.turnOffTitle`),
    body: t(`${KEY}.turnOffBody`, { count: waiting }),
  };
}

export function saidWords(t: TFunction, on: boolean): string {
  return t(on ? `${KEY}.isOn` : `${KEY}.isOff`, { name: t(`${KEY}.reminders`) });
}

/** A refused switch reads as the API's own words; anything else says nothing, and the switch stays as it was. */
export function switchRefusal(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status !== 403 && error.status !== 409) return null;
  const said = error.problem.title.trim();

  return said === '' ? null : said;
}
