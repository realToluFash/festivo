import { unavailable } from './CannotText.ts';
import { countKept } from './CountKept.ts';
import {
  type Action,
  type Draft,
  type FixKind,
  type Messages,
  type Own,
  type ReachFilter,
  type ReachedOf,
  asOpened,
  blankDraft,
  cannotTextReachOf,
  channelsWords,
  countOf,
  dayWords,
  draftLine,
  earlierOf,
  isOwn,
  isRich,
  ownDraftOf,
  personAt,
  reachedOf,
  reduce,
  refusesText,
  resultOf,
  sendsOff,
  withOwn,
} from './MessagesModel.ts';
import { SETTLED, arrived } from './OwnReceipts.ts';
import {
  type GroupKey,
  RECEIPTS,
  RECEIPTS_CANT,
  EVENT,
  HOSTS,
  INVITATION,
  INVITE_GROUPS,
  INVITE_REACHED,
  type MarkKey,
  type Mobile,
  type NotReached,
  type PersonKey,
  PARKING_GROUPS,
  PARKING_REACH,
  PARKING_REACHED,
  NOW,
  READER,
  type ReachGroup,
  type ReachLine,
  type ReachPart,
  SENDING_GROUPS,
  SENDING_REACH,
  SENT_AGAIN_AT,
  SMS_FAILED,
  TO_WORD,
  WHATSAPP_NUMBERS,
  formatCount,
  receiptPeople,
  whatsAppCreditsFor,
  DAYS,
  INVITE_TIME,
  PARKING_TIME,
} from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';
import {
  NIGHT_TEXT,
  REASONS_REACH,
  REASONS_REACHED,
  REASON_GROUPS,
  STOP_CAUGHT_GROUP,
  parkingReachOf,
  parkingWentOn,
} from './ReasonsSample.ts';
import { BW, beforeReachOf, beforeWhatsApp } from './BeforeSent.ts';
import { heldReachOf, toldByOf } from './HeldSent.ts';
import { audienceWords } from './ToAudience.ts';
import { BOOK } from './ToSample.ts';
import { STW } from './SoirelyStop.ts';
import { readsOnly } from './NoticeStates.ts';
import { failedReason } from './Sms.ts';
import {
  TEXTED_LINE,
  type Texted,
  type TrySmsView,
  balanceAfterText,
  offersTrySms,
  textedGroup,
  textedLines,
  textedOf,
  trySmsOf,
} from './TrySms.ts';
import {
  PAGE_ONLY_CAN,
  pageOnlyOf,
  pageOnlyWhy,
  whyNotOn,
  SENDING_LINE,
  isPageOnlyRow,
} from './PageOnlySample.ts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export function isEmail(text: string): boolean {
  return EMAIL.test(text.trim());
}

/** A phone number starts with + and its country code, and has at least seven digits. */
export function isPhone(text: string): boolean {
  const typed = text.trim();

  return /^\+[\d\s().-]+$/u.test(typed) && typed.replace(/\D/gu, '').length >= 7;
}

const CHANNELS = ['email', 'sms', 'wa'] as const;

export const FIX_WORD: Record<FixKind, string> = {
  fixEmail: W.fixEmail,
  addEmail: W.addEmail,
  addPhone: W.addPhone,
};

export function fixKindOf(word: string): FixKind | null {
  return (Object.keys(FIX_WORD) as FixKind[]).find((kind) => FIX_WORD[kind] === word) ?? null;
}

/** Fix email address says "which bounced" only when the email line reads Bounced (pm on ux's #46677). */
export function emailBounced(person: NotReached): boolean {
  const bounced = say.where(CHANNEL_WORD.email, W.bounced);
  return person.lines.some((line) => line.word === bounced);
}

/** The line under Updated · not sent yet, one per action (sc-3966, settled on l10n's #31603). */
export const SINCE: Record<FixKind, string> = {
  fixEmail: W.emailChangedSince,
  addEmail: W.emailAddedSince,
  addPhone: W.phoneAddedSince,
};

export interface ReachPerson extends NotReached {
  offer: boolean;
  /** Try SMS instead: offered beside the fixes, or open in their place. */
  trySms?: boolean;
  trying?: TrySmsView;
  /** Why Send by SMS was refused: their country closed while the preview was open (sc-201616). */
  textRefused?: string;
}

function isChannel(line: ReachLine, how: FixKind): boolean {
  const [channel, none] =
    how === 'addPhone' ? [CHANNEL_WORD.sms, W.noPhone] : [CHANNEL_WORD.email, W.noEmail];

  return line.word.startsWith(channel) || line.word === none || line.reason === none;
}

/** Before you come's "Not reached · No email address" once a text has gone: "No email address" alone, as a manual row reads (sc-159881). */
function settled(lines: readonly ReachLine[]): readonly ReachLine[] {
  return lines.map((line) =>
    line.word === W.notReachedWord && line.reason === W.noEmail
      ? { mark: 'none', word: W.noEmail }
      : line,
  );
}

function fixedBeforeOf(m: Messages, of: ReachedOf): readonly PersonKey[] {
  if (!isOwn(of)) return [];

  return (of === 'draft' ? m.fixedBefore : ownDraftOf(m, of)?.fixedBefore) ?? [];
}

function fixedBefore(m: Messages, of: ReachedOf, person: NotReached): boolean {
  return isPageOnlyRow(person) && fixedBeforeOf(m, of).includes(person.key);
}

function resentOutOf(m: Messages, of: ReachedOf): number {
  return (of === 'draft' ? m.resentOut : ownDraftOf(m, of)?.resentOut) ?? 0;
}

/** Sent, and told by the sample's own results rather than by a report of its own. */
function isSettled(m: Pick<Messages, 'draft' | 'thread'>, of: ReachedOf): boolean {
  const draft = ownDraftOf(m, of);

  return (
    draft?.step === 'sent' &&
    draft.heldReport == null &&
    draft.cannotText == null &&
    !isPageOnly(m, of)
  );
}

/** A channel's line in place of the one it went on before, or first when it had none (sc-3966: replaced once it is sent again), as the web's `sentInPlace`. */
function sentInPlace(
  lines: readonly ReachLine[],
  channel: ChannelKey | ((line: ReachLine) => boolean),
  sent: ReachLine,
): readonly ReachLine[] {
  const on =
    typeof channel === 'function'
      ? channel
      : ({ word }: ReachLine) =>
          word === CHANNEL_WORD[channel] || word.startsWith(say.where(CHANNEL_WORD[channel], ''));
  const at = lines.findIndex(on);

  return at < 0 ? [sent, ...lines] : lines.map((line, index) => (index === at ? sent : line));
}

/** The email a resend or Send again sent to an address added since: Sent, when, and the address. */
function emailSent(at: string, address: string): ReachLine {
  return { mark: 'sent', word: [CHANNEL_WORD.email, W.sent, at].join(' · '), reason: address };
}

/** Where what went since puts one of Before you come's guests: In progress once anything is on its way, Held while all of it waits for credits, and null while nothing has gone (sc-159881). */
function beforeWay(m: Messages, key: PersonKey): 'inProgress' | 'held' | null {
  const at = personAt('before', key);
  const texted = m.texted?.[at];
  const whatsApp = m.resentOn?.[at]?.includes('wa') === true;
  const whatsAppHeld = m.whatsAppHeld?.includes(at) === true;
  const emailed = m.again[at] != null && m.fixed[key] != null;
  if (texted == null && !whatsApp && !whatsAppHeld && !emailed) return null;

  return emailed || whatsApp || (texted != null && texted !== 'held') ? 'inProgress' : 'held';
}

/** One of Before you come's guests once something went: "No email address" alone as a manual row reads, the email sent in its place, and each text or WhatsApp over the line it went on before, as the web's `beforeNow` (sc-159881). */
function beforeNow(m: Messages, person: NotReached): ReachPerson | null {
  if (beforeWay(m, person.key) == null) return null;
  const at = personAt('before', person.key);
  const texted = m.texted?.[at];
  const sentAt = m.again[at];
  const address = m.fixed[person.key];
  const lines = settled(person.lines);
  const emailed =
    sentAt == null || address == null
      ? lines
      : sentInPlace(lines, (line) => isChannel(line, 'addEmail'), emailSent(sentAt, address));
  const textedToo = texted == null ? emailed : sentInPlace(emailed, 'sms', TEXTED_LINE[texted]);
  const whatsAppHeld = m.whatsAppHeld?.includes(at) === true;
  const whatsApp =
    whatsAppHeld || m.resentOn?.[at]?.includes('wa') === true
      ? sentInPlace(textedToo, 'wa', whatsAppHeld ? WHATSAPP_HELD : SENDING_LINE.wa)
      : textedToo;

  return { ...person, lines: whatsApp, fixes: [W.toldInPerson], offer: false };
}

/** After a fix or an add: the channel lines keep what happened, and the row reads Updated · not sent yet until Send again, then the new channel reads Sent. */
function shownPerson(m: Messages, of: ReachedOf, person: NotReached): ReachPerson {
  const before = of === 'before' ? beforeNow(m, person) : null;
  if (before != null) return before;
  const texted = m.texted?.[personAt(of, person.key)];
  const resent = m.resentOn?.[personAt(of, person.key)];
  const waHeld = m.whatsAppHeld?.includes(personAt(of, person.key)) === true;
  if ((resent != null || waHeld) && !isPageOnlyRow(person))
    return resentPerson(m, personAt(of, person.key), person);
  if (resent != null || waHeld)
    return {
      ...person,
      lines: resentLines(resent ?? [], texted, waHeld),
      fixes: [W.toldInPerson],
      offer: false,
    };
  if (texted != null)
    return {
      ...person,
      lines: textedLines(person.lines, texted),
      fixes: [W.toldInPerson],
      offer: false,
    };
  const address = m.fixed[person.key];
  if (address == null || fixedBefore(m, of, person)) return { ...person, offer: false };

  const how = m.hows[person.key]?.at(-1) ?? 'fixEmail';
  const at = personAt(of, person.key);
  const sentAt = m.again[at];
  if (sentAt == null) {
    const waiting = m.waiting.includes(at) || sendsOff(m, of);

    return {
      ...person,
      updated: SINCE[how],
      fixes: waiting ? person.fixes.filter((fix) => fix !== FIX_WORD[how]) : [],
      tellable: true,
      offer: !waiting,
    };
  }

  const sent: ReachLine =
    how === 'addPhone'
      ? { mark: 'sent', word: [CHANNEL_WORD.sms, W.sent, sentAt].join(' · '), reason: address }
      : emailSent(sentAt, address);
  const index = person.lines.findIndex((line) => isChannel(line, how));
  const lines =
    index < 0
      ? [sent, ...(isPageOnlyRow(person) ? [] : person.lines)]
      : person.lines.map((line, place) => (place === index ? sent : line));

  return { ...person, lines, fixes: [W.toldInPerson], offer: false };
}

function resentPerson(m: Messages, at: string, person: NotReached): ReachPerson {
  const sentAt = m.again[at];
  const address = m.fixed[person.key];
  const texted = m.texted?.[at];
  const went: readonly (readonly [ChannelKey, ReachLine | null])[] = [
    [
      'email',
      sentAt != null && address != null
        ? emailSent(sentAt, address)
        : m.resentOn?.[at]?.includes('email') === true
          ? SENDING_LINE.email
          : null,
    ],
    ['sms', texted == null ? null : TEXTED_LINE[texted]],
    [
      'wa',
      m.whatsAppHeld?.includes(at) === true
        ? WHATSAPP_HELD
        : m.resentOn?.[at]?.includes('wa') === true
          ? SENDING_LINE.wa
          : null,
    ],
  ];
  const lines = went.reduce<readonly ReachLine[]>(
    (now, [channel, line]) => (line == null ? now : sentInPlace(now, channel, line)),
    person.lines,
  );

  return { ...person, lines, fixes: [W.toldInPerson], offer: false };
}

const WHATSAPP_HELD: ReachLine = {
  mark: 'sending',
  held: true,
  word: say.where(CHANNEL_WORD.wa, W.held),
};

function resentLines(
  resent: readonly ChannelKey[],
  texted: Texted | undefined,
  waHeld: boolean,
): readonly ReachLine[] {
  return CHANNELS.flatMap((channel) => {
    if (channel === 'sms') return texted == null ? [] : [TEXTED_LINE[texted]];
    if (channel === 'wa' && waHeld) return [WHATSAPP_HELD];
    return resent.includes(channel) ? [SENDING_LINE[channel]] : [];
  });
}

function toldPerson({ updated: _updated, ...person }: ReachPerson, time: string): ReachPerson {
  return {
    ...person,
    lines: [
      ...(isPageOnlyRow(person) ? [] : person.lines),
      { mark: 'delivered', word: say.markedToldLine(READER, time) },
    ],
    fixes: [W.undo],
    offer: false,
  };
}

export interface GroupView {
  key: GroupKey | 'told' | 'whatsApp';
  mark: MarkKey;
  word: string;
  count: number;
  people: readonly ReachPerson[];
  more?: string;
}

export interface FilterOption {
  key: ReachFilter;
  word: string;
  count: number;
}

export interface ReachView {
  of: ReachedOf;
  title: string;
  line: string;
  parts: readonly ReachPart[];
  status: string | null;
  head: string;
  filter: boolean;
  filterOn: ReachFilter;
  options: readonly FilterOption[];
  groups: readonly GroupView[];
  /** The line a filter left with nobody shows, its own for each. */
  empty: string | null;
  resend: number;
  /** sc-174692: everyone it went to has since been removed or erased; the title is the one line, and nothing else shows. */
  gone: boolean;
}

interface Base {
  reached: number;
  of: number;
  groups: readonly ReachGroup[];
  reachedRows: readonly NotReached[];
  progress: number;
  /** A group counted beyond the people it draws. */
  counts?: Partial<Record<GroupKey, number>>;
  beyond?: Partial<Record<GroupKey, number>>;
}

/** A message sent with no channel ticked: it is on every chosen guest's page and wrote no deliveries (sc-3966, Decided 14 Dec). */
export function isPageOnly(
  m: Pick<Messages, 'draft'> & { thread?: Messages['thread'] },
  of: ReachedOf,
): boolean {
  const channels = isOwn(of) ? ownDraftOf(m, of)?.channels : null;

  return channels != null && !channels.email && !channels.sms && !channels.wa;
}

function pageOnlyFor(m: Messages, of: ReachedOf): ReturnType<typeof pageOnlyOf> {
  const draft = ownDraftOf(m, of);

  return pageOnlyOf(draft == null ? 0 : resultOf(draft).count);
}

function pageOnlyBase(m: Messages, of: ReachedOf): Base {
  const page = pageOnlyFor(m, of);
  const resent = (person: NotReached) => m.resentOn?.[personAt(of, person.key)] != null;
  const told = page.drawn.filter(resent);
  const out = Math.min(resentOutOf(m, of), page.drawnOut);

  return {
    reached: 0,
    of: page.of,
    groups: [
      { key: 'inProgress', mark: 'sending', word: W.inProgress, people: told },
      {
        key: 'pageOnly',
        mark: 'none',
        word: W.pageOnly,
        people: page.drawn.filter((person) => !resent(person)),
      },
    ],
    reachedRows: [],
    progress: out + told.length,
    beyond: { pageOnly: page.drawnOut - out },
  };
}

/** Reached by email, their text failed: they stay reached, and the counts do not change (sc-3946). */
export function smsFailedPeople(): readonly NotReached[] {
  return SMS_FAILED.map(([key, initials, name, code, seen]) => ({
    key,
    initials,
    name,
    lines: [
      { mark: 'delivered', word: say.where(CHANNEL_WORD.email, W.delivered), reason: NOW },
      {
        mark: 'bounced',
        word: say.where(CHANNEL_WORD.sms, W.failedReceipt),
        reason: failedReason(code),
      },
      seen == null
        ? { mark: 'none', word: W.theirPage, reason: W.notSeenYet }
        : { mark: 'delivered', word: W.theirPage, reason: say.seenAt(seen) },
    ],
    fixes: [],
  }));
}

function settledBase(m: Messages, of: ReachedOf, draft: Draft): Base {
  const { count, reached } = resultOf(draft);
  if (draft.results != null) return { reached, of: count, ...draft.results, progress: 0 };
  const cant = count - reached;
  const fixed = fixedBeforeOf(m, of);
  const drawn = SETTLED.cant.slice(0, cant);
  const people = drawn.filter((person) => !fixed.includes(person.key));
  const now = reached + drawn.length - people.length;

  return {
    reached: now,
    of: count,
    groups: [{ key: 'cant', mark: 'none', word: W.cantBeTold, people }],
    reachedRows: [...SETTLED.reachedRows, ...(m.smsFailed === true ? smsFailedPeople() : [])].slice(
      0,
      now,
    ),
    progress: 0,
    beyond: { cant: cant - drawn.length },
  };
}

function baseOf(m: Messages, of: ReachedOf): Base {
  if (of === 'before') return { ...beforeReachOf(m.autoBefore ?? 'emailOnly'), progress: 0 };
  if (of === 'receipts')
    return {
      reached: RECEIPTS.reached,
      of: RECEIPTS.of,
      groups: [{ key: 'cant', mark: 'none', word: W.cantBeTold, people: RECEIPTS_CANT }],
      reachedRows: PARKING_REACHED.filter((person) => person.key === 'ines'),
      progress: 0,
      counts: { cant: RECEIPTS.cant },
    };
  if (of === 'invite')
    return {
      reached: INVITATION.reached,
      of: INVITATION.of,
      groups: INVITE_GROUPS,
      reachedRows: INVITE_REACHED,
      progress: 0,
    };
  if (isPageOnly(m, of)) return pageOnlyBase(m, of);
  const draft = ownDraftOf(m, of);
  const cannotText = cannotTextReachOf(draft);
  if (cannotText != null) {
    const { groups, reachedRows } = cannotText;
    const missed = groups.reduce((sum, group) => sum + group.people.length, 0);

    return {
      reached: reachedRows.length,
      of: reachedRows.length + missed,
      groups,
      reachedRows,
      progress: groups.find((group) => group.key === 'inProgress')?.people.length ?? 0,
    };
  }
  const report = draft?.heldReport;
  if (report != null) {
    const { groups, reachedRows } = heldReachOf(report);

    return {
      reached: reachedRows.length,
      of: report.count,
      groups,
      reachedRows,
      progress: groups.find((group) => group.key === 'inProgress')?.people.length ?? 0,
    };
  }
  if (draft != null && isSettled(m, of)) return settledBase(m, of, draft);
  if (isOwn(of))
    return {
      reached: SENDING_REACH.reached,
      of: SENDING_REACH.of,
      groups: SENDING_GROUPS.filter((group) => group.key !== 'reached').map((group) =>
        m.sample === 'nightText' && group.key === 'inProgress'
          ? { ...group, people: [NIGHT_TEXT, ...group.people] }
          : group,
      ),
      reachedRows: [
        ...(SENDING_GROUPS.find((group) => group.key === 'reached')?.people ?? []),
        ...(m.smsFailed === true ? smsFailedPeople() : []),
      ],
      progress: SENDING_REACH.inProgress,
    };
  if (m.sample === 'stopCaught')
    return {
      reached: parkingReachOf(m.sample).reached,
      of: PARKING_REACH.of,
      groups: [...PARKING_GROUPS, STOP_CAUGHT_GROUP],
      reachedRows: PARKING_REACHED,
      progress: 0,
    };
  if (m.sample === 'reasons')
    return {
      reached: REASONS_REACH.reached,
      of: REASONS_REACH.of,
      groups: REASON_GROUPS,
      reachedRows: REASONS_REACHED,
      progress: 0,
    };

  const left = parkingListedOf(m, PARKING_REACH);

  return {
    reached: left.reached,
    of: left.of,
    groups: PARKING_GROUPS,
    reachedRows: PARKING_REACHED,
    progress: 0,
  };
}

interface Counted {
  base: Base;
  notReached: readonly (GroupView & { key: GroupKey })[];
  told: GroupView;
  reached: GroupView;
  reachedCount: number;
}

function withActions(
  m: Messages,
  of: ReachedOf,
  group: GroupKey,
  person: ReachPerson,
): ReachPerson {
  if (readsOnly(m)) return { ...person, fixes: [], offer: false };
  const trySms =
    !person.offer &&
    !sendsOff(m, of) &&
    offersTrySms({
      group,
      told: false,
      mobile: person.mobile,
      lines: person.lines,
      notTexted: person.notTexted,
    });
  const open = trySms && m.trying === personAt(of, person.key) ? person.mobile : undefined;

  const refused = m.textRefused;

  return {
    ...person,
    trySms,
    ...(open == null ? {} : { trying: trySmsOf(open, m.balance) }),
    ...(refused?.at === personAt(of, person.key) && person.updated == null
      ? { textRefused: unavailable(refused.country) }
      : {}),
  };
}

function counted(m: Messages, of: ReachedOf): Counted {
  const base = baseOf(m, of);
  const going: ReachPerson[] = [];
  const held: ReachPerson[] = [];
  const told: ReachPerson[] = [];
  const landed: ReachPerson[] = [];
  const groups = base.groups.map((group) => {
    const people = group.people.flatMap((person) => {
      const at = personAt(of, person.key);
      const shown = shownPerson(m, of, person);
      const toldAt = m.toldIn[at];
      if (toldAt != null) {
        told.push(toldPerson(shown, toldAt));
        return [];
      }
      if (m.landed?.[at] === true) {
        landed.push({ ...arrived(shown, SENT_AGAIN_AT), offer: false });
        return [];
      }
      if (of === 'before') {
        const way = beforeWay(m, person.key);
        if (way == null || way === group.key) return [shown];
        (way === 'held' ? held : going).push(shown);
        return [];
      }
      const texted = m.texted?.[at];
      const resentToo = group.key === 'inProgress' && m.resentOn?.[at] != null;
      if (texted != null && !resentToo && group.key !== textedGroup(texted)) {
        (textedGroup(texted) === 'held' ? held : going).push(shown);
        return [];
      }
      if (m.whatsAppHeld?.includes(at) === true && !resentToo && group.key !== 'held') {
        held.push(shown);
        return [];
      }
      if ((m.again[at] ?? m.resentOn?.[at]) != null && group.key !== 'inProgress') {
        going.push(shown);
        return [];
      }
      return [shown];
    });

    return { ...group, people };
  });
  const drawn = base.groups.find((group) => group.key === 'inProgress')?.people ?? [];
  const progressLeft = drawn.filter((person) => m.toldIn[personAt(of, person.key)] == null);
  const progress = base.progress - (drawn.length - progressLeft.length);
  const inProgress: GroupView & { key: GroupKey } = {
    key: 'inProgress',
    mark: 'sending',
    word: W.inProgress,
    count: progress + going.length,
    people: [...(groups.find((group) => group.key === 'inProgress')?.people ?? []), ...going],
    ...(progress > progressLeft.length
      ? { more: say.andMore(progress - progressLeft.length) }
      : {}),
  };
  const heldPeople = [...(groups.find((group) => group.key === 'held')?.people ?? []), ...held];
  const heldGroup: GroupView & { key: GroupKey } = {
    key: 'held',
    mark: 'sending',
    word: W.held,
    count: heldPeople.length,
    people: heldPeople,
  };
  const rest: (GroupView & { key: GroupKey })[] = groups
    .filter((group) => group.key !== 'inProgress' && group.key !== 'held')
    .map((group) => {
      const count =
        base.counts?.[group.key] ?? group.people.length + (base.beyond?.[group.key] ?? 0);

      return {
        ...group,
        count,
        ...(count > group.people.length
          ? { more: say.moreReached(count - group.people.length) }
          : {}),
      };
    });
  const reached = base.reached + landed.length;
  const reachedCount = reached + told.length;
  const rows = base.reachedRows.map((person) => ({ ...person, offer: false }));

  return {
    base,
    notReached: [inProgress, heldGroup, ...rest]
      .filter((group) => group.count > 0)
      .map((group) => ({
        ...group,
        people: group.people.map((person) => withActions(m, of, group.key, person)),
      })),
    told: {
      key: 'told',
      mark: 'delivered',
      word: W.markedAsTold,
      count: told.length,
      people: readsOnly(m) ? told.map((person) => ({ ...person, fixes: [] })) : told,
    },
    reached: {
      key: 'reached',
      mark: 'delivered',
      word: W.reachedWord,
      count: reached,
      people: [...landed, ...rows],
      ...(base.reached > rows.length ? { more: say.moreReached(base.reached - rows.length) } : {}),
    },
    reachedCount,
  };
}

/** Resend leaves out whoever is already on their way, in progress or held for credits, and Before you come's too late, which is never sent once the event has started. */
const NOT_RESENT: readonly GroupKey[] = ['inProgress', 'held', 'tooLate'];

function resendCount(c: Counted): number {
  return c.notReached
    .filter((group) => !NOT_RESENT.includes(group.key))
    .reduce((sum, group) => sum + group.count, 0);
}

/** The receipts' WhatsApp, its own group above the rest: not a filter, and not counted as not reached. */
function whatsAppGroup(): GroupView {
  const people = receiptPeople().map((person) => ({ ...person, offer: false }));

  return { key: 'whatsApp', mark: 'sending', word: CHANNEL_WORD.wa, count: people.length, people };
}

function shownGroups(c: Counted, filter: ReachFilter): readonly GroupView[] {
  const told = c.told.count > 0 ? [c.told] : [];
  const reached = c.reached.count > 0 ? [c.reached] : [];
  switch (filter) {
    case 'everyone':
      return [...c.notReached, ...told, ...reached];
    case 'notReached':
      return c.notReached;
    case 'told':
      return told;
    case 'reached':
      return [...told, ...reached];
    default:
      return c.notReached.filter((group) => group.key === filter);
  }
}

/** messages.read alone: every status and reason, and nothing to act on (sc-32077; sc-3966, Decided 13 Nov, point 2). */
function readOnlyGroup(group: GroupView): GroupView {
  return {
    ...group,
    people: group.people.map((person) => ({ ...person, fixes: [], offer: false })),
  };
}

const ALWAYS: readonly ReachFilter[] = ['everyone', 'notReached', 'reached', 'told'];

/** The filters offered whatever their count say so in their own words when nobody is in them; Everyone always has someone. */
export const EMPTY_LINE: Partial<Record<ReachFilter, string>> = {
  notReached: W.noneLeft,
  reached: W.noneReached,
  told: W.noneTold,
};

const COUNT_WORDS: Partial<Record<GroupKey, (count: number) => string>> = {
  inProgress: say.inProgressCount,
  bounced: say.bouncedCount,
  notConfirmed: say.notConfirmedCount,
  optedOut: say.optedOutCount,
  held: say.heldCount,
  failed: say.failedCount,
  skipped: say.skippedCount,
  none: say.noEmailOrPhoneCount,
  cant: say.cantBeToldCount,
  stopped: STW.groupCount,
  pageOnly: say.pageOnlyCount,
  noEmail: BW.noEmailCount,
  tooLate: BW.notSentCount,
};

export function reachViewOf(m: Messages, of: ReachedOf): ReachView {
  if (of === 'invite' && m.inviteGone === true) return goneView(of);
  if (of === 'parking' && parkingLeftOf(m) === 0) return goneView(of);
  const c = counted(m, of);
  const notReached = c.base.of - c.reachedCount;
  const filterOn =
    m.filter ?? (isOwn(of) || of === 'receipts' || of === 'before' ? 'everyone' : 'notReached');
  const options: FilterOption[] = [
    { key: 'everyone', word: W.everyone, count: c.base.of },
    { key: 'notReached', word: W.notReachedWord, count: notReached },
    ...c.notReached.map((group) => ({ key: group.key, word: group.word, count: group.count })),
    { key: 'reached', word: W.reachedWord, count: c.reachedCount },
    { key: 'told', word: W.markedAsTold, count: c.told.count },
  ];
  const chosen = options.find((option) => option.key === filterOn) ?? options[1];
  const reading = readsOnly(m);
  const shown = shownGroups(c, filterOn);
  const listed = of === 'receipts' && filterOn === 'everyone' ? [whatsAppGroup(), ...shown] : shown;
  const groups = reading ? listed.map(readOnlyGroup) : listed;
  const count = (key: GroupKey) => c.notReached.find((group) => group.key === key)?.count ?? 0;
  const counts = c.notReached.flatMap((group) => {
    const words = COUNT_WORDS[group.key as GroupKey];
    return words == null ? [] : [words(group.count)];
  });
  const said = m.said?.startsWith(`${of}.`) === true ? m.said.slice(of.length + 1) : null;
  const saidName = c.notReached
    .flatMap((group) => group.people)
    .find((person) => person.key === said)?.name;

  const pageOnly = isPageOnly(m, of);
  const own = ownDraftOf(m, of);
  const settled = isSettled(m, of);
  const drawnWhole = pageOnly || own?.cannotText != null || own?.heldReport != null;
  const line =
    drawnWhole || settled || of === 'before'
      ? counts.join(' · ')
      : isOwn(of)
        ? [say.inProgressCount(count('inProgress')), say.cantBeToldCount(count('cant'))].join(' · ')
        : counts.join(' · ');

  return {
    of,
    title:
      isOwn(of) && !settled && (!drawnWhole || count('inProgress') > 0)
        ? say.soFar(c.reachedCount, c.base.of)
        : say.reached(c.reachedCount, c.base.of),
    line,
    parts: [
      { mark: 'delivered', word: W.reachedWord, count: c.reachedCount },
      ...c.notReached.map((group) => ({
        mark: group.mark,
        word: group.word,
        count: group.count,
        ...(group.key === 'held' ? { held: true } : {}),
      })),
    ],
    status: saidName == null ? null : say.sentTo(saidName),
    head:
      filterOn === 'notReached'
        ? say.notReached(notReached)
        : say.section(chosen?.word ?? '', chosen?.count ?? 0),
    filter: true,
    filterOn,
    options,
    groups,
    empty: groups.length === 0 ? (EMPTY_LINE[filterOn] ?? null) : null,
    resend: of === 'receipts' || reading || sendsOff(m, of) ? 0 : resendCount(c),
    gone: false,
  };
}

function goneView(of: ReachedOf): ReachView {
  return {
    of,
    title: W.noRecipientsLeft,
    line: '',
    parts: [],
    status: null,
    head: '',
    filter: false,
    filterOn: 'everyone',
    options: [],
    groups: [],
    empty: null,
    resend: 0,
    gone: true,
  };
}

export interface ResendView {
  n: number;
  count: number;
  inProgress: number;
  held: number;
  unconfirmed: number;
  still: number;
  names: readonly string[];
  /** Those it texts, which wait while there are no credits; whoever WhatsApp tells is not texted too (sc-3954). */
  texts: number;
  whatsApps: number;
  /** Each text at its mobile's rate a part, one for a text not confirmed, and each WhatsApp message at its number's. */
  credits: number;
  whatsAppCredits: number;
  firstTell: boolean;
}

export type ResendTicks = Readonly<Record<ChannelKey, boolean>>;

export function resendTicksOf(m: Messages, of: ReachedOf): ResendTicks {
  if (m.resendTicks != null) return m.resendTicks;
  const went: readonly ChannelKey[] =
    of === 'before'
      ? m.autoBefore === 'emailOnly'
        ? ['email']
        : CHANNELS
      : of === 'receipts'
        ? ['email', 'wa']
        : isOwn(of)
          ? CHANNELS.filter((key) => ownDraftOf(m, of)?.channels[key] === true)
          : m.sample === 'reasons'
            ? ['email']
            : ['email', 'sms'];
  const on = went.length === 0 ? (['email'] as const) : went;

  return { email: on.includes('email'), sms: on.includes('sms'), wa: on.includes('wa') };
}

function givenBy(m: Messages, person: NotReached): readonly ChannelKey[] {
  if (m.fixed[person.key] == null) return [];
  const hows = m.hows[person.key] ?? ['fixEmail'];
  const can = PAGE_ONLY_CAN[person.key] ?? [];

  return CHANNELS.filter(
    (key) =>
      !can.includes(key) &&
      (key === 'sms'
        ? hows.includes('addPhone')
        : key === 'email' && hows.some((how) => how !== 'addPhone')),
  );
}

/** Every channel a resend could tell them on: each fix's and add's own, their mobile unless it stopped texts, else the text not confirmed or email, and WhatsApp for whoever agreed to it. */
function channelsOf(m: Messages, group: GroupKey, person: NotReached): readonly ChannelKey[] {
  if (isPageOnlyRow(person)) return [...(PAGE_ONLY_CAN[person.key] ?? []), ...givenBy(m, person)];
  const wa: ChannelKey[] =
    WHATSAPP_NUMBERS[person.key] != null || beforeWhatsApp(person.key) != null ? ['wa'] : [];
  const own: ChannelKey[] = person.emailable === true ? ['email', ...wa] : wa;
  if (person.tellable !== true) return own;
  const texts =
    person.mobile != null && person.mobile.stopped !== true && !refusesText(m, person.key);
  if (m.fixed[person.key] != null) {
    const hows = m.hows[person.key] ?? ['fixEmail'];
    const given = CHANNELS.filter((key) =>
      key === 'sms'
        ? texts || hows.includes('addPhone')
        : key === 'email' && hows.some((how) => how !== 'addPhone'),
    );

    return [...own, ...given];
  }
  if (person.mobile != null) return texts ? [...own, 'sms'] : own;

  return [...wa, group === 'notConfirmed' ? 'sms' : 'email'];
}

function tickedOf(channels: readonly ChannelKey[], ticks: ResendTicks): readonly ChannelKey[] {
  const ticked = channels.filter((channel) => ticks[channel]);

  return ticked.includes('wa') ? ticked.filter((channel) => channel !== 'sms') : ticked;
}

const NOTHING_ON: Partial<Record<ChannelKey, string>> = { email: W.noEmail, sms: W.noPhone };

/** Still can't be told: the reason for each ticked channel only, the row's own where it has one (pm, 14 Dec, on ux's #168691). */
function whyNot(person: NotReached, ticks: ResendTicks): string {
  if (isPageOnlyRow(person)) return [person.name, ...pageOnlyWhy(person, ticks)].join(' · ');
  const why = CHANNELS.filter((channel) => ticks[channel]).map((channel) => {
    const line = person.lines.find(
      ({ word }) =>
        word === CHANNEL_WORD[channel] ||
        word.startsWith(say.where(CHANNEL_WORD[channel], '')) ||
        word === NOTHING_ON[channel],
    );

    return line == null ? whyNotOn(person, channel) : (line.reason ?? line.word);
  });

  return [person.name, ...why].join(' · ');
}

interface ResendOne {
  person: NotReached;
  group: GroupKey;
  on: readonly ChannelKey[];
}

function resendBy(m: Messages, c: Counted, ticks: ResendTicks): readonly ResendOne[] {
  return c.notReached
    .filter((group) => !NOT_RESENT.includes(group.key))
    .flatMap((group) =>
      group.people.map((person) => ({
        person,
        group: group.key,
        on: tickedOf(channelsOf(m, group.key, person), ticks),
      })),
    );
}

const RESEND_FIRST: readonly PersonKey[] = ['joaquin', 'sophie'];

/** WhatsApp's credits for each it tells: a guest's number's, or Before you come's guest's country's (sc-159881). */
function whatsAppCreditsOf(keys: readonly PersonKey[]): number {
  return keys.reduce((sum, key) => sum + (beforeWhatsApp(key) ?? whatsAppCreditsFor([key])), 0);
}

/** Resend to the {n} not reached: in progress and told left out; those with an address on a ticked channel are told, the rest listed. */
export function resendOf(
  m: Messages,
  of: ReachedOf,
  ticks: ResendTicks = resendTicksOf(m, of),
): ResendView {
  const c = counted(m, of);
  const by = resendBy(m, c, ticks);
  const n = resendCount(c);
  const told = by.filter((one) => one.on.length > 0);
  const out =
    isPageOnly(m, of) && ticks.email
      ? Math.max(0, pageOnlyFor(m, of).drawnOut - resentOutOf(m, of))
      : 0;
  const texted = told.filter((one) => one.on.includes('sms'));
  const whatsApped = told.filter((one) => one.on.includes('wa')).map((one) => one.person.key);
  const whatsAppCredits = whatsAppCreditsOf(whatsApped);
  const count = told.length + out;
  const cant = by.filter((one) => !told.includes(one)).map((one) => one.person);
  const sample = cant.filter((person) => person.key === 'joaquin' || person.key === 'sophie');

  return {
    n,
    count,
    inProgress: c.notReached.find((group) => group.key === 'inProgress')?.count ?? 0,
    held: c.notReached.find((group) => group.key === 'held')?.count ?? 0,
    unconfirmed: told.filter((one) => one.group === 'notConfirmed').length,
    still: n - count,
    names:
      of === 'parking' && m.sample == null && sample.length === 2
        ? RESEND_FIRST.flatMap((key) => sample.filter((person) => person.key === key)).map(
            (person) => whyNot(person, ticks),
          )
        : (of === 'before' ? cant : cant.slice(0, 2)).map((person) => whyNot(person, ticks)),
    texts: texted.length,
    whatsApps: whatsApped.length,
    credits:
      texted.reduce((sum, one) => sum + (one.person.mobile?.perPart ?? 1), 0) + whatsAppCredits,
    whatsAppCredits,
    firstTell: isPageOnly(m, of),
  };
}

/** What the resend's check says, in order. The ticks are there whatever it finds (pm, 13 Dec, on ux's #167374). */
export interface ResendSays {
  head: string;
  line: string;
  ticks: ResendTicks;
  notes: readonly string[];
  waits: readonly string[];
  credits: string | null;
  go: string | null;
  away: string;
}

export function resendSaysOf(check: ResendView, ticks: ResendTicks, balance: number): ResendSays {
  const none = check.count === 0;
  const leftOut = [
    ...(check.inProgress > 0 ? [say.leftOutInProgress(check.inProgress)] : []),
    ...(check.held > 0 ? [say.leftOutHeld(check.held)] : []),
  ];
  return {
    head: none ? say.noneCanBeTold(check.n) : say.cannotUndo(check.count),
    line: none ? W.noneCanBeToldLine : check.firstTell ? W.alreadyOnPageFirst : W.alreadyOnPage,
    ticks,
    notes:
      none || check.unconfirmed === 0
        ? leftOut
        : [...leftOut, say.includesUnconfirmed(check.unconfirmed)],
    waits:
      none || balance > 0
        ? []
        : [
            ...(check.texts > 0 ? [say.waits('sms', check.texts)] : []),
            ...(check.whatsApps > 0 ? [say.waits('wa', check.whatsApps)] : []),
          ],
    credits:
      none || balance === 0 || check.credits === 0
        ? null
        : say.credits(
            check.credits,
            formatCount(balance - check.credits),
            check.whatsAppCredits > 0,
          ),
    go: none ? null : say.sendTo(check.count),
    away: none ? W.backToWho : W.changeIt,
  };
}

/** The one time the filter moves on its own (sc-3966's AC): a group offered only while it has someone, left with nobody, gives way to Not reached, or to Everyone once nobody is left not reached. */
export function keptFilter(m: Messages): Messages {
  const { filter, open } = m;
  if (open?.kind !== 'reached' || filter == null || ALWAYS.includes(filter)) return m;

  const c = counted(m, open.of);
  if (c.notReached.some((group) => group.key === filter)) return m;

  return { ...m, filter: c.base.of > c.reachedCount ? 'notReached' : 'everyone' };
}

function isFixed(m: Messages, person: NotReached): boolean {
  return m.fixed[person.key] != null && m.hows[person.key]?.at(-1) !== 'addPhone';
}

const ADDED_PHONE: Mobile = { perPart: 1, theirTime: NOW };

/** A resend gives each person it tells that channel's line on that message alone, so they count by it from then on (sc-3966, Decided 14 Dec; sc-205047). */
function resentTo(m: Messages, after: Messages, ticks: ResendTicks): Messages {
  const of = reachedOf(m);
  const pageOnly = isPageOnly(m, of);
  if (of === 'invite' || of === 'receipts' || after.soirelyStop !== m.soirelyStop) return after;
  const told = resendBy(m, counted(m, of), ticks).filter((one) => one.on.length > 0);
  const resentOn = { ...after.resentOn };
  const texted = { ...after.texted };
  const whatsAppHeld = [...(after.whatsAppHeld ?? [])];
  const again = { ...after.again };
  let balance = after.balance;

  for (const { person, on } of told) {
    const at = personAt(of, person.key);
    const whatsApp = whatsAppCreditsOf([person.key]);
    const waHeld = on.includes('wa') && whatsApp > balance;
    const emailed =
      on.includes('email') && !isPageOnlyRow(person) && (of === 'before' || isFixed(m, person));
    const others = on.filter(
      (channel) =>
        channel !== 'sms' && !(channel === 'wa' && waHeld) && !(channel === 'email' && emailed),
    );
    if (others.length > 0) resentOn[at] = others;
    if (emailed) again[at] = SENT_AGAIN_AT;
    if (waHeld) whatsAppHeld.push(at);
    else if (on.includes('wa')) balance -= whatsApp;
    if (on.includes('sms')) {
      const mobile = person.mobile ?? ADDED_PHONE;
      texted[at] = textedOf(mobile, balance);
      balance = balanceAfterText(mobile, balance);
    }
  }

  const sent = { ...after, resentOn, texted, whatsAppHeld, again, balance };
  if (!pageOnly || !ticks.email) return sent;
  const resentOut = pageOnlyFor(m, of).drawnOut;

  return of === 'draft'
    ? { ...sent, resentOut }
    : withOwn(sent, of, (draft) => ({ ...draft, resentOut }));
}

export function flyingOf(m: Messages): readonly string[] {
  const texted = Object.keys(m.texted ?? {}).filter((at) => m.texted?.[at] === 'sent');
  const ats = new Set([...Object.keys(m.again), ...Object.keys(m.resentOn ?? {}), ...texted]);

  return [...ats].filter((at) => {
    const of = at.slice(0, at.indexOf('.')) as ReachedOf;
    const goes =
      of === 'parking' || (isOwn(of) && ownDraftOf(m, of)?.step === 'sent' && !isPageOnly(m, of));

    return goes && m.toldIn[at] == null && m.landed?.[at] == null;
  });
}

/** A conversation's row counts the marks and the resends of the message it names, as that message's receipt does. */
export function ownRowLineOf(m: Messages, own: Own, locale: string): string {
  const at = asOpened(m, own.id);
  const gains = (draft: Draft, of: ReachedOf): Draft => {
    if (draft.step !== 'sent' || ownDraftOf(at, of)?.step !== 'sent') return draft;
    const now = reachViewOf(at, of).parts[0]?.count ?? 0;

    return { ...draft, gained: now - resultOf(draft).reached };
  };
  const earlier = own.thread.earlier.map((one, index) => gains(one, earlierOf(one, index)));

  return draftLine(gains(own.draft, 'draft'), { ...own.thread, earlier }, locale);
}

/** The screen's reducer: the model's, then the filter's rule. */
export function reduceReach(m: Messages, action: Action): Messages {
  const after = reduce(m, action);

  return keptFilter(
    action.type === 'resent' && action.ticks != null && !sendsOff(m, reachedOf(m))
      ? resentTo(m, after, action.ticks)
      : after,
  );
}

/** The words under a sent message: the count and the seen line, or the one line once nobody it went to is left (sc-174692). */
export function receiptWordsOf(
  reached: number,
  of: number,
  line: string | null,
  gone: boolean,
): string {
  if (gone) return W.noRecipientsLeft;
  return line == null ? say.reached(reached, of) : `${say.reached(reached, of)} · ${line}`;
}

/** Whether the conversation's invitation receipt reads as gone, and the now Invited line under it, if any. */
export function inviteReceiptOf(m: Messages): { gone: boolean; nowInvited: string | null } {
  const gone = m.inviteGone === true;
  return { gone, nowInvited: gone ? null : say.nowInvited(INVITATION.reached) };
}

/** sc-178356: Parking's guests still on the guest list, whom a follow-up goes to. */
export function parkingLeftOf(m: Messages): number {
  return Math.max(0, PARKING_REACH.of - (m.parkingGone ?? 0));
}

/** sc-174692: Parking's receipt counts only the guests still on the list; the demo's gone guests were among those reached. */
export function parkingListedOf<T extends { reached: number; of: number }>(
  m: Pick<Messages, 'parkingGone'>,
  reach: T,
): T {
  const gone = Math.min(m.parkingGone ?? 0, reach.reached);

  return { ...reach, reached: reach.reached - gone, of: reach.of - gone };
}

/** sc-178356: the count said under a sent message's follow-up composer: Parking's guests still listed, whether or not any have gone. */
export function followCountOf(m: Messages, key: string): number | undefined {
  return key === 'parking' ? parkingLeftOf(m) : undefined;
}

/** A follow-up to all guests: its chip with the count, or All guests alone once nobody is left (sc-191106). */
export function allFollowChip(follow: number | undefined): string {
  return follow === 0 ? W.allGuests : countKept(TO_WORD.all, countOf('all'));
}

/** Soirely's own invitation card: its title alone once nobody it went to is left (sc-174692). */
export function inviteCardOf(m: Pick<Messages, 'inviteAs' | 'inviteGone'>): {
  title: string;
  lines: readonly string[];
} {
  return m.inviteAs === 'plain' || m.inviteGone === true
    ? { title: W.invitation, lines: [] }
    : { title: say.inviteTitle(EVENT, HOSTS), lines: INVITATION.lines };
}

/** The invitation's line on the All messages row. */
export function inviteRowLineOf(m: Messages): string {
  return `${W.toAllGuests} · ${
    m.inviteGone === true ? W.noRecipientsLeft : say.reached(INVITATION.reached, INVITATION.of)
  }`;
}

/** Parking's line on the All messages row: the head's count, "Reached {n} of {m}" (sc-3966, sc-3942). */
export function manyRowLineOf(m: Messages, of: 'parking' | 'receipts'): string {
  return `${W.toAllGuests} · ${
    of === 'parking' && parkingLeftOf(m) === 0 ? W.noRecipientsLeft : reachViewOf(m, of).title
  }`;
}

/** The row's Not reached tag, counted from the same view as its line so a mark or resend moves both. */
export function manyRowMissedOf(m: Messages, of: 'parking' | 'receipts'): number {
  return reachViewOf(m, of).options.find((option) => option.key === 'notReached')?.count ?? 0;
}

/** How a message went, without a count: the title counts only the guests still listed (sc-174692). */
function wentByWords(channels: readonly ChannelKey[], locale: string): string {
  return channels.length === 0 ? say.onPage : channelsWords(channels, locale);
}

/** Who it reached's line: to whom, how and when, with no headcount (sc-174692). While notices wait for credits it names the header's channels (sc-203693). */
export function reachedLine(m: Messages, of: ReachedOf, locale: string): string {
  if (of === 'parking' || of === 'receipts')
    return [
      W.toAllGuests,
      wentByWords(
        of === 'receipts' ? ['email', 'wa'] : parkingWentOn(m.sample, m.parkingPageOnly),
        locale,
      ),
      say.dayTime(dayWords(DAYS.parking, locale), PARKING_TIME),
    ].join(' · ');
  if (of === 'invite')
    return [
      W.toAllGuests,
      channelsWords(['email', 'sms'], locale),
      say.dayTime(dayWords(DAYS.invite, locale), INVITE_TIME),
    ].join(' · ');
  const draft = ownDraftOf(m, of) ?? blankDraft();
  const to = say.toGroup(
    draft.audience != null && isRich(draft)
      ? audienceWords(draft.audience, (draft.book ?? BOOK).groups)
      : TO_WORD[draft.to],
  );
  const when = say.dayTime(dayWords(DAYS.today, locale), draft.time);
  if (draft.heldReport != null) {
    const told = toldByOf(draft.heldReport);

    return [to, ...(told.length === 0 ? [] : [channelsWords(told, locale)]), when].join(' · ');
  }
  const ticked = (['email', 'sms', 'wa'] as const).filter((key) => draft.channels[key]);

  return [to, wentByWords(ticked, locale), when].join(' · ');
}
