import {
  ApiError,
  type AutomaticMessageRow,
  type AutomaticMessages,
  type BeforeYouComeRow,
} from '@soirely/api-client';
import { formatWallClock } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { wholePixelRoom } from '../layout/textSize.ts';

const KEY = 'eventMessages.automatic';

export type AutomaticLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; card: AutomaticMessages };

export type RowKey = AutomaticMessageRow['key'] | BeforeYouComeRow['key'];

export function remindersOf(card: AutomaticMessages): AutomaticMessageRow | null {
  return card.rows.find((row): row is AutomaticMessageRow => row.key === 'reminders') ?? null;
}

export function beforeOf(card: AutomaticMessages): BeforeYouComeRow | null {
  return card.rows.find((row): row is BeforeYouComeRow => row.key === 'beforeYouCome') ?? null;
}

export const shownOn = (row: AutomaticMessageRow | BeforeYouComeRow): boolean =>
  row.available && row.on;

const NAME: Record<RowKey, string> = {
  reminders: `${KEY}.reminders`,
  beforeYouCome: `${KEY}.before`,
};

export function draftLine(t: TFunction, card: AutomaticMessages): string | null {
  return card.published ? null : t(`${KEY}.draft`);
}

/** The Messages list's Automatic messages row: the switch in the card's own words, or the card's draft line. */
export function entryLine(t: TFunction, card: AutomaticMessages): string {
  const draft = draftLine(t, card);
  if (draft != null) return draft;

  return card.rows
    .map((row) => `${t(NAME[row.key])} · ${t(shownOn(row) ? `${KEY}.on` : `${KEY}.off`)}`)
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
  /** Also by SMS (sc-163997): shown only while the row is on, with what its texts would take beside it. */
  texts: TextsView | null;
  /** Also by WhatsApp (sc-181859): shown while the row is on, a saved ask is due, or it is on itself. */
  whatsApp: WhatsAppView | null;
  /** With the row off, one line for each day saved asks are still due. */
  savedAsks: string[];
}

export interface WhatsAppView extends TextsView {
  /** Working out the cost, or unavailable, in the figure's place: an off switch cannot then be turned on. */
  note: string | null;
  canTurnOn: boolean;
}

export interface TextsView {
  name: string;
  on: boolean;
  credits: string | null;
  hint: string | null;
}

/** Widths a paid row reads on screen, each undefined until it has been laid out. */
export interface PaidRowWidths {
  room: number | undefined;
  label: number | undefined;
  toggle: number | undefined;
  estimate: number | undefined;
}

/** The estimate sits beside the label and switch only while the label reads on one line next to both, in the room cut to whole pixels so a width rounded on its way back from layout cannot wrap the label; until every width is known it waits below, where nothing can be crushed (sc-183125). */
export function estimateBeside(
  { room, label, toggle, estimate }: PaidRowWidths,
  gaps: { label: number; estimate: number },
  pixelRatio: number,
): boolean {
  if (room == null || label == null || toggle == null || estimate == null) {
    return false;
  }

  return label + gaps.label + toggle + gaps.estimate + estimate <= wholePixelRoom(room, pixelRatio);
}

function creditsOf(t: TFunction, credits: number | null | undefined): string | null {
  return credits != null && credits > 0 ? t(`${KEY}.credits`, { count: credits }) : null;
}

export function rowView(
  t: TFunction,
  row: AutomaticMessageRow,
  locale: string,
  manages: boolean,
  published = true,
  whatsAppWorking = false,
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
    texts: on ? textsView(t, row, t(`${KEY}.remindersTexts`), manages) : null,
    whatsApp:
      published && (on || (row.savedAsks ?? []).length > 0 || row.whatsApp === true)
        ? whatsAppView(t, row, manages, whatsAppWorking)
        : null,
    savedAsks: on
      ? []
      : (row.savedAsks ?? []).map((ask) =>
          t(`${KEY}.savedAsk`, { date: nextDay(ask.date, locale), count: ask.count }),
        ),
  };
}

function whatsAppView(
  t: TFunction,
  row: AutomaticMessageRow,
  manages: boolean,
  working: boolean,
): WhatsAppView {
  const note = working
    ? t('briefing.working')
    : row.whatsAppCredits == null
      ? t(`${KEY}.creditsUnavailable`)
      : null;
  const credits = note == null ? creditsOf(t, row.whatsAppCredits) : null;
  const hint = [manages ? null : t(`${KEY}.noSwitch`), credits ?? note].filter(Boolean).join(' ');

  return {
    name: t(`${KEY}.remindersWhatsApp`),
    on: row.whatsApp === true,
    credits,
    note,
    canTurnOn: note == null,
    hint: hint === '' ? null : hint,
  };
}

export interface BeforeView {
  name: string;
  when: string;
  time: string;
  shownOn: boolean;
  disabled: boolean;
  hint: string;
  /** Also by SMS and WhatsApp: shown only while the row is on, with its figure beside it (sc-5937) and in its hint. */
  texts: TextsView | null;
  gone: string | null;
  next: string | null;
}

export function beforeView(
  t: TFunction,
  row: BeforeYouComeRow,
  locale: string,
  manages: boolean,
): BeforeView {
  const on = shownOn(row);
  const when = t(`${KEY}.beforeWhen`);

  return {
    name: t(`${KEY}.before`),
    when,
    time: t(`${KEY}.time`, { time: formatWallClock(row.time, locale) }),
    shownOn: on,
    disabled: !manages || !row.available,
    hint: manages ? when : `${t(`${KEY}.noSwitch`)} ${when}`,
    texts: on ? textsView(t, row, t(`${KEY}.beforeTexts`), manages) : null,
    gone:
      on && row.sent != null
        ? t(`${KEY}.gone`, { date: nextDay(row.sent.date, locale), count: row.sent.count })
        : null,
    next:
      on && row.next != null
        ? t(`${KEY}.next`, { date: nextDay(row.next.date, locale), count: row.next.count })
        : null,
  };
}

function textsView(
  t: TFunction,
  row: AutomaticMessageRow | BeforeYouComeRow,
  name: string,
  manages: boolean,
): TextsView {
  const credits = creditsOf(t, row.textsCredits);
  const hint = [manages ? null : t(`${KEY}.noSwitch`), credits].filter(Boolean).join(' ');

  return { name, on: row.texts, credits, hint: hint === '' ? null : hint };
}

export type Press = { kind: 'none' } | { kind: 'confirm' } | { kind: 'switch'; on: boolean };

/** Turning off with sends waiting asks first; with none waiting, or turning on, it switches at once. */
export function pressOf(row: AutomaticMessageRow | BeforeYouComeRow, manages: boolean): Press {
  if (!manages || !row.available) return { kind: 'none' };
  if (!row.on) return { kind: 'switch', on: true };

  return row.waiting > 0 ? { kind: 'confirm' } : { kind: 'switch', on: false };
}

export function confirmWords(
  t: TFunction,
  key: RowKey,
  waiting: number,
): { title: string; body: string } {
  return key === 'beforeYouCome'
    ? { title: t(`${KEY}.beforeTitle`), body: t(`${KEY}.beforeBody`, { count: waiting }) }
    : { title: t(`${KEY}.turnOffTitle`), body: t(`${KEY}.turnOffBody`, { count: waiting }) };
}

export function saidWords(t: TFunction, on: boolean, name = t(`${KEY}.reminders`)): string {
  return t(on ? `${KEY}.isOn` : `${KEY}.isOff`, { name });
}

/** A refused switch reads as the API's own words; anything else says nothing, and the switch stays as it was. */
export function switchRefusal(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status !== 403 && error.status !== 409) return null;
  const said = error.problem.title.trim();

  return said === '' ? null : said;
}
