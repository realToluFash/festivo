import { type Translate, tellWhatsAppHold } from '@soirely/domain';

import { instantOf } from '../events/EventsModel.ts';
import { countKept } from './CountKept.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import type { Messages, TellChange, TellPart } from './MessagesModel.ts';
import { BALANCE, EVENT, PLACE, TELL } from './MessagesSample.ts';
import { W, say } from './MessagesWords.ts';
import { quietBy } from './Sms.ts';
import { saySms } from './SmsWords.ts';

/** sc-4330's states beyond `tell`, `untold` and `tellPlace`, as Messaging-B-Tell-Notes numbers them, each a `?state=` in both demos. */
export const TELL_KINDS = [
  'tellDates',
  'tellDateTime',
  'tellVenueAdded',
  'tellVenueGone',
  'tellAddress',
  'tellAddressAdded',
  'tellPause',
  'tellCallOff',
  'tellResume',
  'tellEndNow',
  'tellTables',
  'tellMenu',
  'tellLink',
  'tellSeeWho',
  'tellHeld',
  'tellHeldWhatsApp',
  'tellHeldWhatsAppNoEmail',
  'tellHeldTexts',
  'tellHeldTextsNoEmail',
  'tellQuiet',
  'tellHeldQuiet',
  'tellMerged',
  'tellMixed',
  'tellMixedOne',
  'untoldEvent',
  'untoldMerged',
  'untoldPaused',
  'untoldDismissed',
  'changeSending',
  'changeRow',
  'changeSent',
  'changeSentCallOff',
  'changeSentEndNow',
  'changeSentLink',
  'changeSentGone',
  'changeSentGonePt',
  'changeSentEmail',
  'changeSentSms',
  'changeSentNoChannels',
  'changeMerged',
  'changeDone',
  'tellMenuOne',
  'sendOffline',
  'sendUnconfirmed',
  'sendRefusedRole',
  'sendRefusedEvent',
  'sendRefusedFinished',
  'sendRefusedDeleted',
  'sendRefused',
  'allTold',
  'figuresLoading',
  'figuresPressedEarly',
  'figuresFailed',
  'tellAsked',
  'tellAskedOneLonger',
  'tellAskedLonger',
  'tellAskedNoTexts',
] as const;

export type TellKind = (typeof TELL_KINDS)[number];

export function isTellKind(state: string | null): state is TellKind {
  return state != null && (TELL_KINDS as readonly string[]).includes(state);
}

export interface TellFigures {
  count: number;
  email: number;
  sms: number;
  wa: number;
  cannot: number;
  /** Null when only email goes: no cost line. */
  credits: number | null;
  balance: number;
  /** sc-219127: the texts the date question makes use more parts, and the extra credits for that, both already in `credits`. */
  longer?: { texts: number; credits: number };
}

export const STANDARD: TellFigures = {
  count: TELL.count,
  email: TELL.email,
  sms: TELL.sms,
  wa: TELL.wa,
  cannot: TELL.cannot,
  credits: TELL.credits,
  balance: BALANCE,
};

const FIGURES = {
  callOff: { count: 142, email: 124, sms: 35, wa: 4, cannot: 9, credits: 48, balance: BALANCE },
  tables: { count: 96, email: 92, sms: 28, wa: 3, cannot: 2, credits: 39, balance: BALANCE },
  menu: { count: 6, email: 6, sms: 0, wa: 0, cannot: 0, credits: null, balance: BALANCE },
  link: { count: 1, email: 1, sms: 0, wa: 1, cannot: 0, credits: 5, balance: BALANCE },
  one: { count: 1, email: 1, sms: 0, wa: 1, cannot: 0, credits: 4, balance: BALANCE },
  held: { ...STANDARD, credits: 20, balance: 20 },
  heldWhatsApp: { ...STANDARD, email: 128, sms: 0, wa: 4, credits: 10, balance: 10 },
  heldWhatsAppNoEmail: { count: 4, email: 0, sms: 0, wa: 4, cannot: 0, credits: 10, balance: 10 },
  heldTexts: { ...STANDARD, sms: 30, wa: 0, credits: 30, balance: 20 },
  heldTextsNoEmail: { count: 4, email: 0, sms: 4, wa: 0, cannot: 0, credits: 4, balance: 3 },
  askedOneLonger: {
    ...STANDARD,
    credits: TELL.credits + 1,
    longer: { texts: 1, credits: 1 },
  },
  askedLonger: {
    ...STANDARD,
    credits: TELL.credits + 22,
    longer: { texts: 22, credits: 22 },
  },
  askedNoTexts: { ...STANDARD, sms: 0, credits: TELL.credits - TELL.sms },
  mixed: { count: 3, email: 3, sms: 1, wa: 1, cannot: 0, credits: 6, balance: BALANCE },
} satisfies Record<string, TellFigures>;

/** See who's people, A to Z, each with the email's reason then the phone's (pm, 13 Nov, #45227). */
export const UNREACHABLE = [
  { name: 'Joaquín Ruiz', why: `${W.noEmail} · ${W.noPhone}` },
  { name: 'Sophie Laurent', why: `${W.unsubscribed} · ${W.stoppedTexts}` },
] as const;

export const NOTE_TYPED = 'Dinner is still at 20:00.';
export const NOTE_SENT =
  'We have brought the start forward half an hour, so there is time for photographs before dinner. Dinner is still at 20:00.';

/** The opened change's card: the guest's subject, the hosts' note unless sent without one, and the receipt's gone line. */
export function changeCardOf(m: Pick<Messages, 'changeRow'>): {
  title: string;
  note: string | null;
  gone: boolean;
} {
  return {
    title: m.changeRow?.subject ?? say.changedSubject(EVENT),
    note: m.changeRow?.noNote === true ? null : NOTE_SENT,
    gone: m.changeRow?.gone === true,
  };
}

/** The opened change's follow-up: To beside the audience alone and its count, the same guests said under it, off once nobody it reached is left (sc-179346, pm on #182573; ux on qa's #198210). At zero the audience alone, no count (pm on #198276, as sc-188197). */
export function changeFollowOf(m: Pick<Messages, 'changeRow'>): {
  to: string;
  toWord: string;
  follow: number | undefined;
} | null {
  const row = m.changeRow;
  if (row == null) return null;
  const toWord = row.toWord ?? W.to;
  const chip = row.chip ?? row.to;

  return row.gone === true || row.of === 0
    ? { to: chip, toWord, follow: 0 }
    : { to: countKept(chip, row.of), toWord, follow: row.of };
}

/** The opened change's header line: the guests it went to and how, without the count once the one guest has gone (#7337). */
export function changeLineOf(row: { of: number; gone?: boolean }, channels: string): string {
  return row.gone === true ? channels : `${say.guestsCount(row.of)} · ${channels}`;
}

/** pt's To, its gone row and its audience-only chip, the longest pair of the four, for the narrowest phone (sc-179346, l10n on #182596). */
export const GONE_PT = {
  toWord: 'Para',
  to: 'Para uma pessoa que já não está na lista de convidados',
  chip: 'Uma pessoa que já não está na lista de convidados',
} as const;

const LANDMARK = 'The Ashcombe Rooms';
const LANDMARK_AT = '14 Wrenfield Square, London W1';
const PLACE_VENUE = { name: PLACE.name, address: PLACE.address, place: PLACE.place };

export function fieldEvents(
  state: string | null,
  sample: SampleEvent,
): { told: SampleEvent; now: SampleEvent } | null {
  const at = (date: string, time: string) => instantOf(date, time, sample.timeZone);
  const startLater = { ...sample, startsAt: TELL.startsAt };
  switch (state) {
    case 'tellDates':
      return { told: sample, now: { ...sample, endsAt: at('2026-11-08', '15:00') } };
    case 'tellAsked':
    case 'tellAskedOneLonger':
    case 'tellAskedLonger':
    case 'tellAskedNoTexts':
      return {
        told: sample,
        now: {
          ...sample,
          startsAt: at('2026-11-13', '18:00'),
          endsAt: at('2026-11-15', '15:00'),
        },
      };
    case 'tellDateTime':
      return {
        told: sample,
        now: { ...sample, startsAt: at('2026-11-06', '17:00'), endsAt: at('2026-11-06', '23:00') },
      };
    case 'tellVenueAdded':
      return { told: { ...sample, venue: null }, now: { ...sample, venue: PLACE_VENUE } };
    case 'tellVenueGone':
      return { told: sample, now: { ...sample, venue: null } };
    case 'tellAddress':
      return {
        told: {
          ...sample,
          venue: { name: LANDMARK, address: '12 Wrenfield Square, London W1', place: 'London' },
        },
        now: sample,
      };
    case 'tellAddressAdded':
      return {
        told: { ...sample, venue: { name: LANDMARK, address: '', place: 'London' } },
        now: { ...sample, venue: { name: LANDMARK, address: LANDMARK_AT, place: 'London' } },
      };
    case 'tellMerged':
    case 'untoldMerged':
      return { told: sample, now: { ...startLater, venue: PLACE_VENUE } };
    case 'tellMixed':
    case 'tellMixedOne':
      return {
        told: sample,
        now: {
          ...sample,
          startsAt: dayLater(sample.startsAt),
          endsAt: dayLater(sample.endsAt),
          venue: PLACE_VENUE,
        },
      };
    default:
      return state != null && STARTS_LATER.includes(state)
        ? { told: sample, now: startLater }
        : null;
  }
}

const dayLater = (iso: string): string => new Date(Date.parse(iso) + 86_400_000).toISOString();

/** sc-183315's two-versus-three: Lucía Ortega, Kwame Mensah and Inês Duarte; the dates for the first two (or the first alone), the venue for all three. */
const MIXED_FOR = { tellMixed: 2, tellMixedOne: 1 } as const;

const STARTS_LATER: readonly string[] = [
  'tellSeeWho',
  'tellHeld',
  'tellHeldWhatsApp',
  'tellHeldWhatsAppNoEmail',
  'tellHeldTexts',
  'tellHeldTextsNoEmail',
  'tellQuiet',
  'tellHeldQuiet',
  'untoldEvent',
  'changeSending',
  'changeRow',
  'changeSent',
  'sendOffline',
  'sendUnconfirmed',
  'sendRefusedRole',
  'sendRefusedEvent',
  'sendRefusedFinished',
  'sendRefusedDeleted',
  'sendRefused',
  'allTold',
  'figuresLoading',
  'figuresPressedEarly',
  'figuresFailed',
];

export function eventBehind(state: string | null, event: SampleEvent, now: Date): SampleEvent {
  if (state === 'tellPause' || state === 'untoldPaused') return { ...event, status: 'paused' };
  if (state === 'tellCallOff' || state === 'tellEndNow')
    return { ...event, status: 'ended', concludedAt: now.toISOString() };

  return event;
}

/** End now opens Tell guests only while a later day of the event was still to come; an end at midnight belongs to the day before. */
export function dayStillToCome(event: SampleEvent, now: Date): boolean {
  const day = (at: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: event.timeZone }).format(at);

  return day(now) < day(new Date(Date.parse(event.endsAt) - 1));
}

const one = (line: string, item: string): TellChange => ({ lines: [line], what: [item] });

/** sc-1526: confirming Replace link offers to tell that guest alone. */
export function linkChange(name: string): TellChange {
  return {
    ...one(say.newLinkSent(EVENT), say.newLinkFor(name)),
    subject: say.linkSubject(EVENT),
    who: null,
    name,
    figures: FIGURES.link,
  };
}

export function sheetOf(state: TellKind, fields: TellChange | null): TellChange {
  const field = fields ?? { lines: [], what: [] };
  switch (state) {
    case 'tellPause':
    case 'untoldPaused':
      return { ...one(say.pausedFor(EVENT), W.pausedItem), subject: say.pausedSubject(EVENT) };
    case 'tellCallOff':
      return {
        ...one(say.calledOff(EVENT), W.calledOffItem),
        subject: say.calledOffSubject(EVENT),
        who: W.everyoneInvited,
        figures: FIGURES.callOff,
      };
    case 'tellResume':
      return {
        ...one(say.backOn(EVENT), W.backOnItem),
        subject: say.resumedSubject(EVENT),
        who: W.toldItPaused,
      };
    case 'tellEndNow':
      return { ...one(say.endedEarly(EVENT), W.endedEarlyItem), subject: say.endedSubject(EVENT) };
    case 'tellTables':
      return {
        ...one(say.tableReady(EVENT), W.tablesShared),
        subject: say.tablesSubject(EVENT),
        who: W.comingWithTable,
        tables: true,
        figures: FIGURES.tables,
      };
    case 'tellMenu':
    case 'changeDone':
      return {
        ...one(say.dishGone(EVENT), W.menuAgain),
        subject: say.menuSubject(EVENT),
        who: W.chooseAgain,
        figures: FIGURES.menu,
      };
    case 'tellMenuOne':
      return {
        ...one(say.dishGone(EVENT), W.menuAgain),
        subject: say.menuSubject(EVENT),
        who: W.chooseAgain,
        name: 'Lucía Ortega',
        figures: FIGURES.one,
      };
    case 'tellLink':
      return linkChange('Kwame Mensah');
    case 'tellHeld':
      return { ...field, figures: FIGURES.held, held: 14 };
    case 'tellHeldWhatsApp':
      return { ...field, figures: FIGURES.heldWhatsApp, held: 2 };
    case 'tellHeldWhatsAppNoEmail':
      return { ...field, figures: FIGURES.heldWhatsAppNoEmail, held: 2 };
    case 'tellHeldTexts':
      return { ...field, figures: FIGURES.heldTexts, held: 10 };
    case 'tellHeldTextsNoEmail':
      return { ...field, figures: FIGURES.heldTextsNoEmail, held: 1 };
    case 'tellQuiet':
      return { ...field, quiet: { count: 3, time: '09:00' } };
    case 'tellHeldQuiet':
      return { ...field, figures: FIGURES.held, held: 14, quiet: { count: 3, time: '09:00' } };
    case 'tellMixed':
    case 'tellMixedOne': {
      const [dates = '', venue = ''] = field.lines;

      return {
        lines: [],
        what: field.what,
        address: field.address === true,
        who: null,
        figures: FIGURES.mixed,
        parts: [
          {
            item: field.what[0] ?? W.newDate,
            lines: [dates],
            asked: field.asked,
            who: say.guestsAffected(MIXED_FOR[state]),
          },
          { item: field.what[1] ?? W.newVenue, lines: [venue], who: say.guestsAffected(3) },
        ],
      };
    }
    case 'tellAskedOneLonger':
      return { ...field, figures: FIGURES.askedOneLonger };
    case 'tellAskedLonger':
      return { ...field, figures: FIGURES.askedLonger };
    case 'tellAskedNoTexts':
      return { ...field, figures: FIGURES.askedNoTexts };
    default:
      return field;
  }
}

/** sc-219127: the message as the sheet shows it, the question last when a date in it moved. */
export function messageLines({
  lines,
  asked,
}: Pick<TellChange, 'lines' | 'asked'> | TellPart): readonly string[] {
  return asked == null ? lines : [...lines, W.stillCome];
}

/** The message as Send leaves it in Messages, each part's lines in turn when the changes went to different guests. */
export function sentLines(change: TellChange): readonly string[] {
  return (change.parts ?? [change]).flatMap(messageLines);
}

/** sc-219127: who gets the question, and what a text says in its place when any go. */
export function askedHint(change: TellChange): string | null {
  const asked = change.asked ?? change.parts?.find((part) => part.asked != null)?.asked;
  if (asked == null) return null;
  const who = asked === 'dates' ? W.askedDates : W.askedDate;

  return (change.figures ?? STANDARD).sms > 0 ? `${who} ${W.askedInTexts}` : who;
}

/** sc-219127: why the credits went up, under the total; nothing while no text gains a part. */
export function longerWords(change: TellChange): string | null {
  const { longer } = change.figures ?? STANDARD;
  if (longer == null || longer.texts <= 0) return null;

  return `${say.longerTexts(longer.texts)} ${say.longerCredits(longer.credits)}`;
}

/** The polite or alerting line under the credits (pm, 13 Nov, #45340, #45474). */
export interface TellLine {
  words: string;
  alert: boolean;
}

export type TellNext = 'sent' | 'allTold' | 'refused';

export interface TellRun {
  figures: 'loading' | 'shown' | 'failed';
  line: TellLine | null;
  early: boolean;
  arriving: boolean;
  next: TellNext;
  note: string;
  seeWho: boolean;
  tries: number;
}

export const RUN: TellRun = {
  figures: 'shown',
  line: null,
  early: false,
  arriving: false,
  next: 'sent',
  note: '',
  seeWho: false,
  tries: 0,
};

const failed = (words: string, next: TellNext): TellRun => ({
  ...RUN,
  line: { words, alert: true },
  next,
  note: NOTE_TYPED,
});

export function runOf(state: string | null): TellRun {
  switch (state) {
    case 'tellSeeWho':
      return { ...RUN, seeWho: true };
    case 'sendOffline':
      return failed(W.sendOffline, 'sent');
    case 'sendUnconfirmed':
      return failed(W.sendUnconfirmed, 'allTold');
    case 'sendRefusedRole':
      return failed(W.sendRefusedRole, 'refused');
    case 'sendRefusedEvent':
      return failed(W.sendRefusedDraft, 'refused');
    case 'sendRefusedFinished':
      return failed(W.sendRefusedFinished, 'refused');
    case 'sendRefusedDeleted':
      return failed(W.sendRefusedDeleted, 'refused');
    case 'sendRefused':
      return failed(W.sendRefused, 'sent');
    case 'figuresLoading':
      return { ...RUN, figures: 'loading' };
    case 'figuresPressedEarly':
      return { ...RUN, line: { words: W.pressedEarly, alert: false } };
    case 'figuresFailed':
      return { ...RUN, figures: 'failed', line: { words: W.figuresFailed, alert: true } };
    default:
      return RUN;
  }
}

export type Pressed = { kind: 'run'; run: TellRun } | { kind: 'close'; told: 'sent' | 'allTold' };

/** Send never sends before the figures show, and a refusal keeps the sheet; nothing retries by itself. */
export function pressSend(run: TellRun): Pressed {
  if (run.figures === 'loading')
    return { kind: 'run', run: { ...run, early: true, arriving: true, line: null } };
  if (run.figures === 'failed')
    return { kind: 'run', run: { ...run, figures: 'loading', arriving: true, line: null } };
  if (run.next === 'refused') return { kind: 'run', run: { ...run, tries: run.tries + 1 } };

  return { kind: 'close', told: run.next === 'allTold' ? 'allTold' : 'sent' };
}

/** The figures show: a press made while they loaded is answered now, and sends nothing. */
export function figuresArrive(run: TellRun): TellRun {
  return {
    ...run,
    figures: 'shown',
    arriving: false,
    early: false,
    line: run.early ? { words: W.pressedEarly, alert: false } : null,
  };
}

/** The sheet's title: `Tell guests?` until the figures show, a name for one guest, else the count. */
export function tellTitle(change: TellChange, run: TellRun): string {
  if (run.figures !== 'shown') return W.tellGuests;
  if (change.name != null) return say.tellName(change.name);

  return say.tell((change.figures ?? STANDARD).count);
}

export function sendingWords(change: TellChange): string {
  return change.name != null
    ? say.sendingToName(change.name)
    : say.sendingTo((change.figures ?? STANDARD).count);
}

export function heldWords(change: TellChange, t: Translate): string | null {
  const count = change.held ?? 0;
  if (count <= 0) return null;

  const { email, sms, wa } = change.figures ?? STANDARD;
  const hold = tellWhatsAppHold({
    toldByEmail: email,
    toldByTexts: sms,
    toldByWhatsApp: wa,
    textsHeld: 0,
    whatsAppHeld: count,
  });

  if (hold != null) return t(`tellGuests.${hold.key}`, { count: hold.count });

  return sms > 0 ? say.textsHeld(count, email > 0) : null;
}

/** The quiet-hours line names exactly the paid channels in the audience (sc-171830). */
export function quietWords(change: TellChange): string | null {
  if (change.quiet == null) return null;
  const figures = change.figures ?? STANDARD;

  return saySms.waits(
    quietBy(figures.sms > 0, figures.wa > 0),
    change.quiet.count,
    change.quiet.time,
  );
}

export type TellWait = { words: string; ink: 'attention' | 'secondary' };

/** The held line above the quiet-hours line, each with its own ink (#197263). */
export function waitLinesOf(change: TellChange, t: Translate): TellWait[] {
  const held = heldWords(change, t);
  const quiet = quietWords(change);

  return [
    ...(held == null ? [] : [{ words: held, ink: 'attention' as const }]),
    ...(quiet == null ? [] : [{ words: quiet, ink: 'secondary' as const }]),
  ];
}

export function changeTitle(what: readonly string[]): string {
  return say.change(what.length === 1 ? (what[0] ?? '') : say.changes(what.length));
}
