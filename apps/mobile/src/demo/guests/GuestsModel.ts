import {
  FIRST_ROWS as PRODUCT_FIRST_ROWS,
  emailProblem,
  eventAllows,
  formatWallDay,
  phoneLengthProblem,
  type EventPhase,
} from '@soirely/domain';

import type { FrameIn } from '../assistant/assistantModel.ts';
import { folded } from '../events/EventsModel.ts';
import {
  ARRIVALS,
  CHIEF,
  CLOCKS,
  COLLEAGUE,
  COUNTS,
  DRAFT_COUNTS,
  DRAFT_GUESTS,
  FIRST_ROWS,
  FROM_CONTACTS_ADDED,
  GUESTS,
  KWAME_RECEIPT,
  PAUSED_COUNTS,
  PAUSED_GUESTS,
  PAUSED_NO_REPLY,
  PAUSED_NOT_YET,
  REPLACED_BEFORE,
  PICKED_COUNT,
  PLAN,
  PLAN_CEILING,
  PLAN_RAISED,
  PLAN_SAMPLES,
  READER,
  REPLY_BY,
  TODAY,
  WALK_IN,
  type AskAgain,
  type Companion,
  type GuestLanguage,
  type SampleGuest,
  WEDDING,
  replyByOf,
} from './GuestsSample.ts';
import type { Replacement } from './LinkReplaced.ts';
import { type Change, changeLabel, changeWhen } from './ChangedSince.ts';
import { asHouseholdReply } from './Household.ts';
import { REPLY_WORD, type ReplyKind, SAY_ES, W, say } from './GuestsWords.ts';
import { type Needs, NO_NEEDS, hasAllergy, needsOf, savedNeeds } from './GuestNeeds.ts';
import { EXPORT_STATES } from './GuestExportModel.ts';
import { ADD_CHECK_STATES, ADD_CONFIRMED_STATES } from './AddCheckStates.ts';
import { ADD_MATCH_STATES, ADD_NAME_STATES } from './AddMatch.ts';
import { withOptOuts } from './OptOuts.ts';
import { NEW_DATES_STATES, isNewDatesState, newDatesGuests } from './NewDates.ts';
import type { Receipt } from './ReplyReceipt.ts';
import { type HowAgreed, hostAgreed } from './WhatsAppConsent.ts';

export const LIST_STATES = [
  'first',
  'inUse',
  'titlePt',
  'exportPt',
  'offlinePt',
  'refreshing',
  'refreshingPt',
  'filterOpen',
  'filtered',
  'search',
  'searchNone',
  'filterNone',
  'changedRow',
  'changed',
  'changedMenu',
  'changedNone',
  'changedFails',
  'changedFailed',
  'loading',
  'listArriving',
  'failed',
  'offline',
  'viewer',
  'draft',
  'draftPast',
  'draftPastReader',
  'draftLoading',
  'draftLoadingFr',
  'draftFailedFr',
  'paused',
  'emptyDraft',
  'emptyDraftViewer',
  'emptyPaused',
  'emptyFinished',
  'onTheDay',
  'secondDay',
  'staffBefore',
  'staffDayBefore',
  'staffDoorOpen',
  'contactsAdded',
] as const;

export const GUEST_STATES = [
  'guest',
  'guestNeeds',
  'guestNeedsViewer',
  'needsSaved',
  'guestComing',
  'recorded',
  'recordedNotYet',
  'notYetInvited',
  'guestViewer',
  'guestLoading',
  'notFound',
  'repliesClosed',
  'repliesClosedViewer',
  'reopened',
  'saved',
  'linkCopied',
  'replaceAsk',
  'replaced',
  'replacedPending',
  'replacedSent',
  'replacedNotSent',
  'replacedUnknown',
  'replacedViewer',
  'notReplaced',
  'flagged',
  'flaggedReplaceAsk',
  'flaggedReplaced',
  'flaggedNotReplaced',
  'flaggedViewer',
  'copyFailed',
  'copyFailedPt',
  'draftLink',
  'pausedLink',
  'pausedNotYet',
  'pausedReopened',
  'pausedClosed',
  'pausedClosedNow',
  'pausedClosedViewer',
  'markAsInvited',
  'markRefused',
  'marked',
  'markNotSaved',
  'invitedByMessage',
  'invitedWhenReplied',
  'unmarked',
  'unmarkRefused',
  'unmarkNotSaved',
  'finished',
  'languageNotSet',
  'languageSet',
  'languageGuestChose',
  'greetAs',
  'greetAsSpaces',
  'greetAsViewer',
  'whatsAppNone',
  'whatsAppRecorded',
  'whatsAppGuestAgreed',
  'whatsAppOptedOut',
  'whatsAppNoMobile',
  'whatsAppViewer',
  'optOutEmail',
  'optOutTexts',
  'optOutTextsWhatsApp',
  'optOutAll',
  'optOutNoMobile',
  'optOutViewer',
  'askAgain',
  'askAgainWont',
  'replyFromLink',
  'replyFromWhatsApp',
  'replyFromReminderButton',
  'replyFromReminderLink',
  'replyFromReminderButtonEs',
  'replyFromReminderLinkEs',
  'receiptSending',
  'receiptSent',
  'receiptDelivered',
  'receiptRead',
  'receiptSpam',
  'receiptSpamFr',
  'receiptBounced',
  'receiptFailed',
  'receiptOptedOut',
  'receiptNoEmail',
  'receiptTwo',
  'receiptWaiting',
  'receiptLoading',
  'receiptFr',
  'receiptPt',
  'remindMaybe',
  'remindNotComing',
  'remindWalkIn',
  'remindPaused',
  'remindFinished',
  'remindLongFinished',
  'household',
  'householdNotComing',
  'householdNotSure',
  'conversationWaiting',
  'conversationStopped',
  'conversationTold',
  'conversationMixed',
  'guestAtRest',
  'guestAtRestPt',
  'guestRefreshing',
  'guestRefreshingPt',
] as const;

export const EDIT_STATES = [
  'edit',
  'editErrors',
  'editDuplicate',
  'editCompanions',
  'editMax',
  'editSeated',
  'editCompanionArrived',
  'editDiscard',
  'edit412',
  'editNotSaved',
  'editOffline',
  'languageEdit',
  'greetAsEmpty',
  'greetAsEdit',
  'greetAsLong',
  'editGroup',
  'groupBlank',
  'groupTooLong',
  'groupNew',
  'groupTaken',
  'groupLimit',
  'needsEmpty',
  'needsOpen',
  'needsFilled',
  'otherBlank',
  'otherTooLong',
  'noteTooLong',
  'companionNeeds',
  'otherTick',
  'otherDrafts',
  'otherSaved',
  'editHousehold',
  'editHouseholdRefused',
] as const;

export const RECORD_STATES = [
  'record',
  'recordRefused',
  'recordComing',
  'recordReplace',
  'recordNotSaved',
  'recordNotYet',
  'recordAlone',
  'recordLongName',
  'recordHousehold',
  'recordHouseholdRefused',
  'recordHouseholdOffline',
] as const;

/** sc-3950: the change that records the guest agreed to WhatsApp, open. */
export const AGREE_STATES = [
  'whatsAppAgree',
  'whatsAppAgreeBlank',
  'whatsAppAgreePicked',
  'whatsAppNotSaved',
] as const;

export const ADD_STATES = [
  'add',
  'addRefused',
  'addDuplicate',
  'added',
  'addNotAdded',
  'addOffline',
  'addDiscard',
  'picker',
  'androidPick',
  'androidNone',
  'androidRefused',
  'languageAdd',
  'addGroupNeeds',
  'addOtherTick',
  'pasteListNothing',
  ...ADD_CHECK_STATES,
  ...ADD_MATCH_STATES,
  ...ADD_NAME_STATES,
] as const;

/** sc-171839: Pasted list, sc-7579's review list opened from Paste a list on Add guest. */
export const PASTED_STATES = [
  'pasted',
  'pastedTwo',
  'pastedDiscard',
  'pasted250',
  'pastedRemoved',
  'pastedOverLimit',
  'pastedOverLimitAsk',
  'pastedLimitRefused',
  'pastedAtCeiling',
  'pastedCeilingRefused',
] as const;

/** sc-181860: a pasted list past the plan limit meets the review's wall as Pick from contacts does. */
export const PASTED_PLAN = {
  pastedOverLimit: 'overLimit',
  pastedOverLimitAsk: 'overLimitAsk',
  pastedLimitRefused: 'limitRefused',
  pastedAtCeiling: 'atCeiling',
  pastedCeilingRefused: 'ceilingRefused',
} as const;

export function pastedPlanOf(state: string | null): ReviewState | null {
  return state != null && state in PASTED_PLAN
    ? PASTED_PLAN[state as keyof typeof PASTED_PLAN]
    : null;
}

export const REVIEW_STATES = [
  'review',
  'reviewPressed',
  'chooseNumber',
  'roomLeft',
  'overLimit',
  'overLimitAsk',
  'ownerAsked',
  'limitRefused',
  'overLimitRaised',
  'limitRefusedRaised',
  'atCeiling',
  'ceilingRefused',
  'adding',
  'contactsFailed',
  'contactsOffline',
  'contactsDiscard',
  'allRemoved',
  'over250',
  'reviewLongName',
] as const;

/** The plan-limit states (sc-7579, sc-3930), drawn on Ireti at 40 as if Ire Events were on Free. */
export const PLAN_STATES = [
  'roomLeft',
  'overLimit',
  'overLimitAsk',
  'ownerAsked',
  'limitRefused',
  'overLimitRaised',
  'limitRefusedRaised',
  'atCeiling',
  'ceilingRefused',
] as const;
/** Past the limit: before pressing, refused, and for someone who can't change the plan. */
export const OVER_LIMIT_STATES = [
  'overLimit',
  'overLimitAsk',
  'ownerAsked',
  'limitRefused',
  'overLimitRaised',
  'limitRefusedRaised',
  'atCeiling',
  'ceilingRefused',
] as const;
/** sc-169213: past the limit while Soirely support has raised People per event, before Add and after it. */
export const RAISED_STATES = ['overLimitRaised', 'limitRefusedRaised'] as const;
/** sc-181860: past the 10,000 people any event can have (403 event_capacity_reached), where no plan lifts it, before Add and after it. */
export const CEILING_STATES = ['atCeiling', 'ceilingRefused'] as const;
/** Someone who can't change the plan: Ask an owner in the plan line's place. */
export const ASK_OWNER_STATES = ['overLimitAsk', 'ownerAsked'] as const;

/** sc-54450: Paste a reply on Guests, Whose reply is this?, and Record a reply from the copied message. */
export const PASTE_STATES = [
  'paste',
  'pasteNothing',
  'pasteClosed',
  'whose',
  'whoseLong',
  'whoseAll',
  'whoseSearch',
  'whoseNone',
  'whoseEveryone',
  'whoseOffline',
  'fromMessage',
  'fromMessageBlank',
  'fromMessageOffline',
  'fromMessageSaved',
] as const;

export const OVERVIEW_STATES = [
  'overview',
  'overviewLoading',
  'overviewFailed',
  'overviewNone',
  'overviewViewer',
] as const;

/** sc-5223: the states on the Chief's household. */
export const HOUSEHOLD_STATES = [
  'household',
  'householdNotComing',
  'householdNotSure',
  'editHousehold',
  'editHouseholdRefused',
  'recordHousehold',
  'recordHouseholdRefused',
  'recordHouseholdOffline',
] as const;

export const GUESTS_STATES = [
  ...LIST_STATES,
  ...GUEST_STATES,
  ...EDIT_STATES,
  ...RECORD_STATES,
  ...AGREE_STATES,
  ...ADD_STATES,
  ...ADD_CONFIRMED_STATES,
  ...REVIEW_STATES,
  ...PASTED_STATES,
  ...OVERVIEW_STATES,
  ...EXPORT_STATES,
  ...PASTE_STATES,
  ...NEW_DATES_STATES,
] as const;

export type GuestsState = (typeof GUESTS_STATES)[number];
export type ListState = (typeof LIST_STATES)[number];
export type OverviewState = (typeof OVERVIEW_STATES)[number];
export type EditState = (typeof EDIT_STATES)[number];
export type RecordState = (typeof RECORD_STATES)[number];
export type AgreeState = (typeof AGREE_STATES)[number];
export type AddState = (typeof ADD_STATES)[number];
export type ReviewState = (typeof REVIEW_STATES)[number];
export type PasteState = (typeof PASTE_STATES)[number];
export type PastedState = (typeof PASTED_STATES)[number];

export const DOOR_STATES = [
  'door',
  'doorSearch',
  'doorSearchTable',
  'doorArrived',
  'doorUndone',
  'doorNoMatch',
  'walkIn',
  'walkInBlank',
  'walkInDuplicate',
  'walkInAdded',
  'notRecorded',
  'beforeOpen',
  'ended',
  'doorEmpty',
  'mixedErased',
  'allErased',
  'accessEnded',
  'accessEndedOther',
  'accessEndedMember',
] as const;

export type DoorState = (typeof DOOR_STATES)[number];

function one<T extends string>(states: readonly T[], value: string | null | undefined): T | null {
  return states.find((state) => state === value) ?? null;
}

export const guestsStateOf = (value: string | undefined) => one(GUESTS_STATES, value);
export const doorStateOf = (value: string | undefined) => one(DOOR_STATES, value);

/** The country Add guest's number starts on. */
export const START_COUNTRY = 'GB';

/** Add guest holds a change once anything differs from the empty form, so its Cancel asks (sc-82245). */
export function addHoldsChange(form: {
  texts: readonly string[];
  country: string;
  language: string | null;
  companions: number;
  needs: boolean;
  group: boolean;
}): boolean {
  return (
    form.texts.some((text) => text.trim() !== '') ||
    form.country !== START_COUNTRY ||
    form.language != null ||
    form.companions > 0 ||
    form.needs ||
    form.group
  );
}

export function isIn<T extends string>(states: readonly T[], state: string | null): state is T {
  return state != null && (states as readonly string[]).includes(state);
}

export function pickedCount(start: ReviewState | null): number {
  if (start === 'roomLeft') return PLAN_SAMPLES.roomLeft.picked;
  if (isIn(RAISED_STATES, start)) return PLAN_RAISED.picked;
  if (isIn(CEILING_STATES, start)) return PLAN_CEILING.picked.picked;
  if (isIn(OVER_LIMIT_STATES, start)) return PLAN_SAMPLES.overLimit.picked;
  if (start === 'over250') return 250;
  return PICKED_COUNT;
}

export type Role = 'owner' | 'viewer' | 'staff';

export function roleOf(state: GuestsState | null): Role {
  if (
    state === 'viewer' ||
    state === 'draftPastReader' ||
    state === 'emptyDraftViewer' ||
    state === 'guestViewer' ||
    state === 'guestNeedsViewer' ||
    state === 'repliesClosedViewer' ||
    state === 'pausedClosedViewer' ||
    state === 'overviewViewer' ||
    state === 'greetAsViewer' ||
    state === 'whatsAppViewer' ||
    state === 'optOutViewer' ||
    state === 'flaggedViewer' ||
    state === 'replacedViewer' ||
    state === 'exportGrantView' ||
    state === 'newDatesViewer'
  )
    return 'viewer';
  if (state === 'staffBefore' || state === 'staffDayBefore' || state === 'staffDoorOpen')
    return 'staff';
  return 'owner';
}

/** The states that open on an event's own sample, and that event: the one table they all read. */
const OWN_SAMPLE = { draft: 'evt-draft-4', paused: 'evt-party-2' } as const;
/** sc-55558: a guest's Invitation on a Draft and on a Paused event, each on that event's own sample. */
const LINK_PHASE = { draftLink: 'draft', pausedLink: 'paused' } as const;
/** sc-155983, sc-203067: the Paused event's guests who could have a reply recorded while it was Live. */
const PAUSED_WAITING_STATES = [
  'remindPaused',
  'pausedNotYet',
  'pausedReopened',
  'pausedClosed',
  'pausedClosedNow',
  'pausedClosedViewer',
] as const;
type OwnState = keyof typeof OWN_SAMPLE;
/** sc-111057: a Draft whose end has passed, with the draft's list, for a manager and for a Can view Member. */
const PAST_DRAFT = 'evt-shower-2';
const PAST_DRAFT_STATES = ['draftPast', 'draftPastReader'] as const;

function ownStateOf(event: string): OwnState | null {
  return (Object.keys(OWN_SAMPLE) as OwnState[]).find((key) => OWN_SAMPLE[key] === event) ?? null;
}

/** sc-46879: an empty list on a Draft, a Paused and a Finished event, each on an event of that phase. */
export const EMPTY_PHASE_STATES = [
  'emptyDraft',
  'emptyDraftViewer',
  'emptyPaused',
  'emptyFinished',
] as const;
type EmptyPhaseState = (typeof EMPTY_PHASE_STATES)[number];
type Phase = 'draft' | 'paused' | 'finished';

const EMPTY_PHASE: Record<EmptyPhaseState, { phase: Phase; event: string }> = {
  emptyDraft: { phase: 'draft', event: 'evt-cena-4' },
  emptyDraftViewer: { phase: 'draft', event: 'evt-cena-4' },
  emptyPaused: { phase: 'paused', event: 'evt-party-2' },
  emptyFinished: { phase: 'finished', event: 'evt-off' },
};

const PHASE_TAG: Record<Phase, { word: string; mark: CardTag }> = {
  draft: { word: 'Draft', mark: 'draft' },
  paused: { word: 'Paused', mark: 'paused' },
  finished: { word: 'Finished', mark: 'finished' },
};

const PHASE_LINE: Record<Phase, string> = {
  draft: W.draftLine,
  paused: W.pausedLine,
  finished: W.finishedLine,
};

export function eventOf(state: GuestsState | null): string {
  if (state === 'draft' || state === 'paused') return OWN_SAMPLE[state];
  if (draftNoticeOf(state) != null) return OWN_SAMPLE.draft;
  if (isIn(PAUSED_WAITING_STATES, state)) return OWN_SAMPLE.paused;
  if (isIn(PAST_DRAFT_STATES, state)) return PAST_DRAFT;
  if (state === 'draftLink' || state === 'pausedLink') return OWN_SAMPLE[LINK_PHASE[state]];
  if (isIn(EMPTY_PHASE_STATES, state)) return EMPTY_PHASE[state].event;
  if (isIn(PLAN_STATES, state) || pastedPlanOf(state) != null) return PLAN.ireti;
  return WEDDING;
}

export function clockOf(state: GuestsState | DoorState | null): Date {
  switch (state) {
    case 'onTheDay':
      return new Date(CLOCKS.onTheDay);
    case 'secondDay':
      return new Date(CLOCKS.secondDay);
    case 'staffDayBefore':
      return new Date(CLOCKS.staffEarly);
    case 'staffDoorOpen':
      return new Date(CLOCKS.staffOpen);
    case 'beforeOpen':
      return new Date(CLOCKS.beforeOpen);
    case 'ended':
    case 'finished':
    case 'remindFinished':
      return new Date(CLOCKS.ended);
    case 'remindLongFinished':
      return new Date(CLOCKS.longFinished);
    case 'remindWalkIn':
      return new Date(CLOCKS.onTheDay);
    case 'askAgain':
    case 'askAgainWont':
      return new Date(CLOCKS.askAgain);
    default:
      return new Date(state != null && isIn(DOOR_STATES, state) ? CLOCKS.onTheDay : CLOCKS.reader);
  }
}

/** Edit's companions as saved: each field keeps its own companion's reply, seat and meal; a new one comes as its guest does (sc-3773). */
export function companionsAfterEdit(
  names: readonly string[],
  seats: readonly (Companion | null)[],
  guestKind: SampleGuest['kind'],
): Companion[] {
  return names.map((name, at) => ({
    ...seats[at],
    name,
    kind: seats[at]?.kind ?? (guestKind === 'coming' ? 'coming' : 'held'),
  }));
}

/** A place nobody named is a blank field, as the app's form shows it, its name the placeholder. */
export function unnamedCompanion(g: SampleGuest, name: string): boolean {
  return name.trim() === '' || name.startsWith(say.guestOf(g.name));
}

/** A blank field's placeholder: the name that place gets once saved, over the form's names as they stand (sc-172313). */
export function placeholderOf(names: readonly string[], host: string, at: number): string {
  return host.trim() === '' ? '' : (namedBlanks(names, host.trim())[at] ?? '');
}

/** Remove's accessible name, numbered by the same count as `placeholderOf`; `label` stands in when nothing names the place. */
export function removeNameOf(
  names: readonly string[],
  host: string,
  at: number,
  label: string,
): string {
  const name = names[at]?.trim() ?? '';

  if (name !== '') return say.removeNamed(name);
  if (host.trim() === '') return say.removeNamed(label);

  return namedBlanks(names, host.trim(), say.removeCompanionOf, say.removeCompanionOfNth)[at] ?? '';
}

/** A blank companion is "Guest of <host>", numbered from the second blank one, as the app's details name it. */
export function namedBlanks(
  names: readonly string[],
  host: string,
  first: (host: string) => string = say.guestOf,
  nth: (host: string, nth: number) => string = say.guestOfNth,
): string[] {
  let blanks = 0;
  return names.map((name) => {
    if (name.trim() !== '') return name;
    blanks += 1;
    return blanks > 1 ? nth(host, blanks) : first(host);
  });
}

/** Edit's companion fields differ from the guest's places, an unnamed place reading as a blank field. */
export function companionsChanged(fields: readonly string[], g: SampleGuest): boolean {
  const saved = g.companions.map((c) => (unnamedCompanion(g, c.name) ? '' : c.name));
  return JSON.stringify(fields) !== JSON.stringify(saved);
}

/** Edit's needs for the companions differ from what Save kept for each. */
export function companionNeedsChanged(needs: readonly Needs[], g: SampleGuest): boolean {
  return needs.some(
    (one, at) =>
      JSON.stringify(savedNeeds(one)) !==
      JSON.stringify(savedNeeds(g.companions[at]?.needs ?? NO_NEEDS)),
  );
}

export function dayWords(day: string, locale: string, weekday = false): string {
  return new Intl.DateTimeFormat(locale, {
    ...(weekday ? { weekday: 'short' } : {}),
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

export interface Counts {
  list: number;
  notyet: number;
  invited: number;
  coming: number;
  maybe: number;
  noreply: number;
  held: number;
  notcoming: number;
  /** Everyone without an answer of their own: the guests with no reply and the companions held behind them. */
  havent: number;
  walkin: number;
}

type Tally = Record<ReplyKind | 'walkin', number> & { behind: number };

function tally(guests: readonly SampleGuest[]): Tally {
  const out: Tally = {
    coming: 0,
    maybe: 0,
    notcoming: 0,
    held: 0,
    noreply: 0,
    notyet: 0,
    walkin: 0,
    behind: 0,
  };
  for (const g of guests) {
    out[g.kind] += 1;
    for (const c of g.companions) {
      out[c.kind] += 1;
      if (c.kind === 'held' && g.kind === 'noreply') out.behind += 1;
    }
  }
  return out;
}

const BASE = tally(GUESTS);

export function countsOf(guests: readonly SampleGuest[], added = 0): Counts {
  const now = tally(guests);
  const moved = (kind: ReplyKind) => COUNTS[kind] + now[kind] - BASE[kind];
  const notyet = moved('notyet') + added;
  const invited =
    moved('coming') + moved('maybe') + moved('noreply') + moved('held') + moved('notcoming');

  return {
    list: invited + notyet + now.walkin,
    notyet,
    invited,
    walkin: now.walkin,
    coming: moved('coming'),
    maybe: moved('maybe'),
    noreply: moved('noreply'),
    held: moved('held'),
    notcoming: moved('notcoming'),
    havent: moved('noreply') + COUNTS.heldBehindNoReply + now.behind - BASE.behind,
  };
}

export function countsFrom(guests: readonly SampleGuest[]): Counts {
  const t = tally(guests);
  const invited = t.coming + t.maybe + t.noreply + t.held + t.notcoming;
  return { ...t, list: invited + t.notyet + t.walkin, invited, havent: t.noreply + t.behind };
}

export type FilterKey = 'all' | 'invited' | ReplyKind | 'walkin';
/** sc-4331: Changed since you looked sits apart from the reply choices and outside their add-up-to-All rule. */
export type ListFilter = FilterKey | 'changed';

export const FILTERS: readonly FilterKey[] = [
  'all',
  'invited',
  'coming',
  'maybe',
  'noreply',
  'held',
  'notcoming',
  'notyet',
];

export function guestsFromOf(value: string | undefined): FilterKey | null {
  return FILTERS.find((key) => key === value) ?? null;
}

export function filtersFor(counts: Counts): FilterKey[] {
  return counts.walkin > 0
    ? FILTERS.flatMap((key) => (key === 'coming' ? [key, 'walkin'] : [key]))
    : [...FILTERS];
}

/** The people This view holds, and the "{n} of {total} shown" line the list draws above it. */
export function inViewOf({
  filter,
  searched,
  rows,
  filtered,
  total,
}: {
  filter: ListFilter;
  searched: string;
  rows: number;
  filtered: number;
  total: number;
}): number {
  const looking = filter !== 'all' || searched.trim() !== '';
  if (!looking) return total;
  if (rows === 0) return 0;
  return searched.trim() === '' && filter !== 'changed' ? filtered : rows;
}

export function filterWord(key: ListFilter): string {
  if (key === 'changed') return W.changedSince;
  if (key === 'all') return 'All';
  if (key === 'invited') return W.invited;
  return REPLY_WORD[key];
}

export function filterCount(key: FilterKey, counts: Counts): number {
  return key === 'all' ? counts.list : counts[key];
}

export const GROUPS = ['coming', 'maybe', 'noreply', 'notcoming', 'notyet'] as const;
export type GroupKey = (typeof GROUPS)[number];

export interface Person {
  key: string;
  guest: string;
  name: string;
  kind: SampleGuest['kind'];
  line: string;
  companion: boolean;
  /** sc-5519: any allergy recorded, and only for guests.manage: rowsOf and groupRows leave it off for everyone else. */
  allergy?: boolean;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function invitedWords(g: SampleGuest, locale: string): string {
  if (g.invited == null) return REPLY_WORD.notyet;
  const when = dayWords(g.invited.day, locale);
  return g.invited.how == null
    ? `Invited by ${g.invited.by}, ${when}`
    : say.invitedBy(g.invited.by, g.invited.how, when);
}

/** The Invitation's one line (sc-3788): by hand, by Soirely's message, or from their reply when nothing earlier was recorded. */
export function invitationWords(g: SampleGuest, locale: string): string | null {
  if (g.invited != null) return invitedWords(g, locale);
  if (g.when != null && g.kind !== 'noreply' && g.kind !== 'notyet')
    return say.invitedWhenReplied(dayWords(g.when, locale));
  return null;
}

/** Mark as not invited undoes only a mark made by hand, and only before they reply (sc-3788). */
export function handMarked(g: SampleGuest): boolean {
  return g.invited?.how != null && g.kind === 'noreply';
}

export function markedNotInvited(g: SampleGuest): SampleGuest {
  return {
    ...g,
    kind: 'notyet',
    invited: null,
    companions: g.companions.map((c) => ({ ...c, kind: 'notyet' as const })),
  };
}

export function joined(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((part): part is string => part != null && part !== '').join(' · ');
}

/** A reply as its word and what follows it; sc-3780: Not sure yet is asked to decide by the Reply by date. */
export function replyParts(
  g: SampleGuest,
  locale: string,
  replyBy: string | null,
  short = false,
): { word: string; detail: string | null } {
  if (g.replyLang === 'es' && g.when != null) return spanishReply(g);
  const word = REPLY_WORD[g.kind];
  if (g.kind === 'walkin') return { word, detail: say.arrivedTime(g.arrived ?? '') };
  if (g.recorded != null && g.kind !== 'noreply' && g.kind !== 'notyet')
    return {
      word,
      detail: say.recordedBy(READER, g.recorded.how, dayWords(g.recorded.day, locale)),
    };
  if (g.kind === 'noreply')
    return { word, detail: short ? null : lowerFirst(invitedWords(g, locale)) };
  if (g.kind === 'notyet') return { word, detail: null };
  if (g.kind === 'maybe' && g.askAgain != null)
    return { word, detail: askTail(g.askAgain, locale) };
  if (g.kind === 'maybe' && replyBy != null)
    return { word, detail: say.askedBy(dayWords(replyBy, locale, true)) };
  if (g.when == null) return { word, detail: null };
  const on = say.repliedOn(dayWords(g.when, locale));
  return { word, detail: g.via == null ? on : joined([on, say[g.via]]) };
}

/** sc-187551: the longest translation of a dated reply source, for the 375 pt check; the rest of the demo speaks English. */
function spanishReply(g: SampleGuest): { word: string; detail: string } {
  const on = SAY_ES.repliedOn(dayWords(g.when ?? TODAY, 'es'));
  const source = g.via == null ? null : SAY_ES[g.via];
  return { word: SAY_ES.reply[g.kind], detail: joined([on, source]) };
}

function askTail(ask: AskAgain, locale: string): string {
  switch (ask.kind) {
    case 'will':
      return say.willBeAskedAgain(dayWords(ask.day, locale, true));
    case 'asked':
      return say.askedAgain(dayWords(ask.day, locale, true));
    case 'wont':
      return say.wontBeAskedAgain;
  }
}

export function replyLine(
  g: SampleGuest,
  locale: string,
  replyBy: string | null,
  short = false,
): string {
  const { word, detail } = replyParts(g, locale, replyBy, short);
  return joined([word, detail]);
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** sc-3787: the list's reply is the same word as any other; who recorded it shows only in the details. */
function asOwnReply(g: SampleGuest): SampleGuest {
  return g.recorded == null ? g : { ...g, recorded: null, when: g.recorded.day };
}

function rowLine(
  g: SampleGuest,
  locale: string,
  filter: FilterKey,
  replyBy: string | null,
): string {
  const group = g.group ?? null;
  if (filter === 'noreply' && g.kind === 'noreply')
    return joined([capital(invitedWords(g, locale)), group]);
  const short = g.kind === 'noreply' || g.kind === 'notyet';
  const count = g.companions.length;
  return joined([
    replyLine(asOwnReply(g), locale, replyBy, short),
    group,
    count > 0 ? say.companions(count) : null,
  ]);
}

function hostRow(
  g: SampleGuest,
  locale: string,
  filter: FilterKey,
  replyBy: string | null,
  manage: boolean,
): Person {
  return {
    key: g.key,
    guest: g.key,
    name: g.name,
    kind: g.kind,
    line: rowLine(g, locale, filter, replyBy),
    companion: false,
    allergy: manage && hasAllergy(g.needs),
  };
}

function companionRow(g: SampleGuest, c: Companion, index: number, manage: boolean): Person {
  return {
    key: `${g.key}.${index}`,
    guest: g.key,
    name: c.name,
    kind: c.kind,
    line: joined([c.kind === 'held' ? W.heldLine : REPLY_WORD[c.kind], g.group ?? null]),
    companion: true,
    allergy: manage && hasAllergy(c.needs),
  };
}

/** sc-3773 (ux, 8 Nov): a companion whose reply differs from their guest's is a row of their own in their own reply. */
function ownRow(g: SampleGuest, c: Companion, index: number, manage: boolean): Person {
  const unnamed = c.name.startsWith(say.guestOf(g.name));
  const group = g.group ?? null;
  return {
    ...companionRow(g, c, index, manage),
    line: unnamed
      ? companionRow(g, c, index, manage).line
      : joined([say.guestOf(g.name), c.kind === 'held' ? W.heldLine : null, group]),
    companion: false,
  };
}

function shares(g: SampleGuest, c: Companion): boolean {
  return c.kind === g.kind || c.kind === 'held';
}

function inFilter(kind: SampleGuest['kind'], filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'invited') return kind !== 'notyet' && kind !== 'walkin';
  return kind === filter;
}

/** sc-3772: the name, email address or mobile number, typed anywhere in it; a number by its digits. */
export function matchesGuest(
  name: string,
  g: SampleGuest | null,
  typed: string,
  contacts = true,
): boolean {
  const words = folded(typed.trim());
  if (words === '') return true;
  if (folded(name).includes(words)) return true;
  if (g == null || !contacts) return false;
  if (g.email != null && folded(g.email).includes(words)) return true;
  const digits = typed.replace(/\D/gu, '');
  return digits.length >= 3 && g.phone != null && g.phone.replace(/\D/gu, '').includes(digits);
}

/** sc-4331: one row per guest the bell's item counts, newest first: the answer, or the bell's label for a change that is not a reply, and when. */
export function changedRows(
  guests: readonly SampleGuest[],
  changes: readonly Change[],
  typed: string,
  now: Date,
  locale: string,
  contacts = true,
  manage = false,
): Person[] {
  return changes.flatMap((change): Person[] => {
    const g = guests.find((one) => one.key === change.key);
    if (g == null || !matchesGuest(g.name, g, typed, contacts)) return [];
    const answer = changeLabel(change.kind) ?? REPLY_WORD[g.kind];
    return [
      {
        key: g.key,
        guest: g.key,
        name: g.name,
        kind: g.kind,
        line: joined([answer, changeWhen(change, now, locale), g.group ?? null]),
        companion: false,
        allergy: manage && hasAllergy(g.needs),
      },
    ];
  });
}

export function rowsOf(
  guests: readonly SampleGuest[],
  filter: FilterKey,
  typed: string,
  locale: string,
  replyBy: string | null,
  contacts = true,
  manage = false,
): Person[] {
  const out: Person[] = [];
  for (const g of guests) {
    const hostMatch = inFilter(g.kind, filter) && matchesGuest(g.name, g, typed, contacts);
    if (hostMatch) out.push(hostRow(g, locale, filter, replyBy, manage));
    g.companions.forEach((c, index) => {
      if (!inFilter(c.kind, filter) || !(hostMatch || matchesGuest(c.name, null, typed))) return;
      out.push(
        hostMatch && shares(g, c) ? companionRow(g, c, index, manage) : ownRow(g, c, index, manage),
      );
    });
  }
  return out;
}

/** As the product's list (`FIRST_ROWS` in @soirely/domain): a group past two guests shows its first two until Show all. */
export function foldedGuests(
  guests: readonly SampleGuest[],
  group: GroupKey,
  open: boolean,
): readonly SampleGuest[] {
  const heads = guests.filter((g) => g.kind === group);
  if (open || heads.length <= PRODUCT_FIRST_ROWS) return guests;
  const hidden = new Set(heads.slice(PRODUCT_FIRST_ROWS).map((g) => g.key));
  return guests.filter((g) => !hidden.has(g.key));
}

export function groupRows(
  guests: readonly SampleGuest[],
  group: GroupKey,
  locale: string,
  replyBy: string | null,
  all = false,
  manage = false,
): Person[] {
  const first = FIRST_ROWS[group];
  const original = new Map(GUESTS.map((g) => [g.key, g.kind]));
  const out: Person[] = [];
  for (const g of guests) {
    const shown =
      g.kind === group && (all || first.includes(g.key) || original.get(g.key) !== g.kind);
    if (shown) out.push(hostRow(g, locale, 'all', replyBy, manage));
    g.companions.forEach((c, index) => {
      if (shown && shares(g, c)) out.push(companionRow(g, c, index, manage));
      else if (c.kind === group && !shares(g, c)) out.push(ownRow(g, c, index, manage));
    });
  }
  return out;
}

export type CardTag = 'draft' | 'paused' | 'now' | 'live' | 'finished';

export interface GuestsCardWords {
  tags: readonly { word: string; mark?: CardTag }[];
  says: string;
  count: { arrived: number; expected: number } | null;
  line: string | null;
  step: 'addGuest' | 'write' | 'makeLive' | 'openCheckIn' | null;
  /** sc-46879: a second, quieter step beside the first, on an empty Draft for someone with events.manage. */
  also?: 'makeLive';
}

/** sc-46879: the empty card keeps its first-time title and step, and a Draft, Paused or Finished event adds its chip and line, as a populated card does. */
function emptyCard(state: GuestsState | null, owner: boolean): GuestsCardWords {
  const first: GuestsCardWords = {
    tags: [],
    says: W.firstTitle,
    count: null,
    line: null,
    step: 'addGuest',
  };
  if (!isIn(EMPTY_PHASE_STATES, state)) return first;
  const { phase } = EMPTY_PHASE[state];
  const card: GuestsCardWords = {
    ...first,
    tags: [PHASE_TAG[phase]],
    line: PHASE_LINE[phase],
    step: owner ? 'addGuest' : null,
  };
  return owner && phase === 'draft' ? { ...card, also: 'makeLive' } : card;
}

export function cardWords(
  state: GuestsState | null,
  role: Role,
  counts: Counts,
  empty: boolean,
  locale: string,
  replyBy: string | null,
): GuestsCardWords {
  const says = say.says(counts.coming, counts.invited);
  const havent = [
    say.havent(counts.havent, counts.noreply, counts.havent - counts.noreply),
    replyBy == null
      ? null
      : state === 'askAgain' || state === 'askAgainWont'
        ? say.closesOn(dayWords(replyBy, locale, true))
        : say.closesTomorrow(dayWords(replyBy, locale, true)),
  ]
    .filter((part) => part != null)
    .join(' ');
  const owner = role === 'owner';

  if (empty) return emptyCard(state, owner);
  switch (state) {
    case 'draft':
      return {
        tags: [PHASE_TAG.draft],
        says: say.onList(DRAFT_COUNTS.list),
        count: null,
        line: PHASE_LINE.draft,
        step: 'makeLive',
      };
    case 'draftPast':
    case 'draftPastReader':
      return {
        tags: [PHASE_TAG.draft],
        says: say.onList(DRAFT_COUNTS.list),
        count: null,
        line: state === 'draftPast' ? W.endPassedLine : W.endPassedReaderLine,
        step: null,
      };
    case 'paused':
      return {
        tags: [PHASE_TAG.paused],
        says: say.says(PAUSED_COUNTS.coming, PAUSED_COUNTS.invited),
        count: null,
        line: PHASE_LINE.paused,
        step: null,
      };
    case 'finished':
      return {
        tags: [PHASE_TAG.finished],
        says,
        count: null,
        line: PHASE_LINE.finished,
        step: null,
      };
    case 'onTheDay':
      return {
        tags: [{ word: 'Happening now', mark: 'now' }, { word: 'Day 1 of 3' }],
        says,
        count: ARRIVALS.onTheDay,
        line: say.dayOpened(says),
        step: 'openCheckIn',
      };
    case 'secondDay':
      return {
        tags: [{ word: 'Happening now', mark: 'now' }, { word: 'Day 2 of 3' }],
        says,
        count: ARRIVALS.secondDay,
        line: say.allDay(says),
        step: 'openCheckIn',
      };
    case 'staffDayBefore':
      return {
        tags: [{ word: 'Live', mark: 'live' }, { word: 'Today, 18:00' }],
        says: say.opensAt('16:00'),
        count: null,
        line: `${says}.`,
        step: 'openCheckIn',
      };
    case 'staffDoorOpen':
      return {
        tags: [{ word: 'Live', mark: 'live' }, { word: 'Today, 18:00' }],
        says,
        count: ARRIVALS.staffOpen,
        line: say.dayOpened(says),
        step: 'openCheckIn',
      };
    default:
      return { tags: [], says, count: null, line: havent, step: owner ? 'write' : null };
  }
}

export const GREET_AS_MAX = 60;

/** sc-3960: Greet as is counted in code points after trimming, by the counter and the check alike. */
export function greetAsCount(typed: string): number {
  return [...typed.trim()].length;
}

export function greetAsProblem(typed: string): string | null {
  return greetAsCount(typed) > GREET_AS_MAX ? say.greetAsLong(GREET_AS_MAX) : null;
}

/** Only spaces is saved as none, so messages greet them by their full name. */
export function greetAsSaved(typed: string): string | null {
  return typed.trim() === '' ? null : typed.trim();
}

export function nameProblem(name: string): string | null {
  if (name.trim() === '') return W.nameBlank;
  return [...name.trim()].length > 200 ? W.nameLong : null;
}

export function emailCheck(typed: string): string | null {
  return typed.trim() !== '' && emailProblem(typed.trim()) === 'shape' ? W.emailShape : null;
}

export function countryName(code: string, locale = 'en'): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function phoneCheck(typed: string, country: string): string | null {
  const problem = phoneLengthProblem(typed, country);
  if (problem === 'tooShort') return say.tooShort(countryName(country));
  if (problem === 'tooLong') return say.tooLong(countryName(country));
  return null;
}

/** A guest typed on Add guest: Not yet invited, with the Language the host chose (sc-3790); a blank place is kept, named as its placeholder named it (sc-172313). */
export function addedGuest(
  key: string,
  typed: {
    name: string;
    email: string;
    phone: string | null;
    language: GuestLanguage | null;
    companions: readonly string[];
    greetAs?: string;
  },
): SampleGuest {
  return {
    key,
    name: typed.name.trim(),
    kind: 'notyet',
    when: null,
    email: typed.email.trim() === '' ? null : typed.email.trim(),
    phone: typed.phone,
    language: typed.language,
    greetAs: greetAsSaved(typed.greetAs ?? ''),
    companions: namedBlanks(
      typed.companions.map((c) => c.trim()),
      typed.name.trim(),
    ).map((name) => ({ name, kind: 'notyet' })),
    invited: null,
  };
}

export function sameNameAs(
  guests: readonly SampleGuest[],
  name: string,
  self: string | null,
): SampleGuest | null {
  const typed = folded(name.trim());
  return guests.find((g) => g.key !== self && folded(g.name) === typed) ?? null;
}

export type Answer = 'coming' | 'notcoming' | 'maybe';

/** sc-3787: Record a reply's ticks start from each companion as they are; one held behind a reply that isn't Coming starts at their last choice (sc-3779). */
export function startTicks(g: SampleGuest): boolean[] {
  return g.companions.map((c) =>
    g.kind === 'coming' ? c.kind !== 'notcoming' : c.chose !== 'notcoming',
  );
}

export function recorded(
  g: SampleGuest,
  answer: Answer,
  how: string,
  ticked: readonly boolean[],
  today: string,
): SampleGuest {
  return {
    ...g,
    kind: answer,
    when: today,
    ...(answer === 'coming' ? { newDates: 'agreed' as const } : {}),
    companions: g.companions.map((c, index) => ({
      ...c,
      ...(answer === 'coming'
        ? { chose: ticked[index] === false ? ('notcoming' as const) : ('coming' as const) }
        : {}),
      kind:
        answer === 'coming'
          ? ticked[index] === false
            ? 'notcoming'
            : 'coming'
          : answer === 'notcoming'
            ? 'notcoming'
            : 'held',
    })),
    recorded: { how, day: today },
  };
}

export function recordedLine(answer: ReplyKind, how: string, day: string, locale: string): string {
  return joined([REPLY_WORD[answer], say.recordedBy(READER, how, dayWords(day, locale))]);
}

export function markedInvited(g: SampleGuest, how: string, today: string): SampleGuest {
  return { ...g, kind: 'noreply', invited: { by: READER, how, day: today } };
}

/** sc-3950: the host's record that the guest agreed to WhatsApp, by the demo's member. */
export function agreedToWhatsApp(g: SampleGuest, how: HowAgreed, today: string): SampleGuest {
  return { ...g, whatsApp: hostAgreed(READER, how, today) };
}

export interface ReviewRow {
  key: string;
  name: string;
  country: string;
  number: string;
  saved: string | null;
  unreadable: boolean;
  email: string;
  listed: boolean;
  numberAt: number;
  places: number;
  /** sc-171839: a pasted line with more than one number, each as it would be saved, to choose among. */
  numbers?: readonly string[];
}

/** A row's problems, field by field: the name (the AC's words), a number that can't be read, an email that is not one. */
export function rowProblems(row: ReviewRow): {
  name: string | null;
  number: boolean;
  email: string | null;
} {
  return {
    name: row.name.trim() === '' ? W.reviewNameBlank : nameProblem(row.name),
    number: row.unreadable && row.number.trim() !== '',
    email: emailCheck(row.email),
  };
}

export function rowToFix(row: ReviewRow): boolean {
  const p = rowProblems(row);
  return p.name != null || p.number || p.email != null;
}

export function reviewProblems(rows: readonly ReviewRow[]): { fix: number; listed: number } {
  return {
    fix: rows.filter(rowToFix).length,
    listed: rows.filter((row) => row.listed).length,
  };
}

/** From 80% of the plan's limit the list says what room is left; past it, sc-3930's block (a companion counts as one). */
export function planRoom(
  listed: number,
  adding: number,
  limit: number = PLAN.limit,
): { after: number; room: number; over: boolean } | null {
  const after = listed + adding;
  if (after < limit * 0.8) return null;
  return { after, room: limit - after, over: after > limit };
}

export interface DoorPerson {
  key: string;
  name: string;
  kind: ReplyKind | 'walkin';
  companion: boolean;
  arrivedAt: string | null;
  by: string | null;
  failed: boolean;
  erased?: boolean;
}

export function doorPeople(): DoorPerson[] {
  const out: DoorPerson[] = [];
  for (const g of GUESTS) {
    const kind = g.key === 'emeka' ? 'coming' : g.kind;
    const arrived = g.key === 'musa';
    out.push({
      key: g.key,
      name: g.name,
      kind,
      companion: false,
      arrivedAt: arrived ? '18:12' : null,
      by: arrived ? COLLEAGUE : null,
      failed: false,
    });
    g.companions.forEach((c, index) =>
      out.push({
        key: `${g.key}.${index}`,
        name: c.name,
        kind: g.key === 'emeka' ? 'coming' : c.kind,
        companion: true,
        arrivedAt: arrived ? '18:12' : null,
        by: arrived ? COLLEAGUE : null,
        failed: false,
      }),
    );
  }
  return out;
}

export function doorMatches(name: string, typed: string): boolean {
  const wanted = folded(typed.trim()).split(/\s+/u).filter(Boolean);
  if (wanted.length === 0) return true;
  const words = folded(name)
    .split(/[\s-]+/u)
    .filter(Boolean);
  return wanted.every((want) => words.some((word) => word.startsWith(want)));
}

/** Erased guest is a label, not a name, so no search finds it. */
export function doorShown(people: readonly DoorPerson[], typed: string): DoorPerson[] {
  if (typed.trim() === '') return [...people];
  const hostOf = (p: DoorPerson) => p.key.split('.')[0];
  const hit = new Set(people.filter((p) => !p.erased && doorMatches(p.name, typed)).map(hostOf));
  return people.filter((p) => hit.has(hostOf(p)));
}

export function counted(kind: DoorPerson['kind']): boolean {
  return kind === 'coming';
}

/** The door's count after an arrival (1) or its undo (-1), on Check-in and the scanner alike: anyone not counted adds to expected too. */
export function countAfter(
  count: { arrived: number; expected: number },
  kind: DoorPerson['kind'],
  by: 1 | -1,
): { arrived: number; expected: number } {
  return { arrived: count.arrived + by, expected: count.expected + (counted(kind) ? 0 : by) };
}

export const GUESTS_ON: readonly string[] = [WEDDING, ...Object.values(OWN_SAMPLE)];

/** The Guests header's N for an event, guests and companions together, which Delete event's question counts (sc-1468). */
export function peopleOn(event: string): number {
  if (event === WEDDING) return COUNTS.list;
  if (event === OWN_SAMPLE.draft) return DRAFT_COUNTS.list;
  if (event === OWN_SAMPLE.paused) return PAUSED_COUNTS.list;
  return 0;
}

/** The guests on an event's list who are Invited (sc-3788), which a refused delete counts (sc-14445). */
export function invitedOn(event: string): number {
  if (event === WEDDING) return COUNTS.invited;
  if (event === OWN_SAMPLE.paused) return PAUSED_COUNTS.invited;
  return 0;
}

export function startStateOf(state: GuestsState | null, event: string): GuestsState | null {
  return state ?? ownStateOf(event);
}

/** The paused party's split is the demo's: the boards give only 20 coming of 45 invited, 48 on the list. */
export const PAUSED: Counts = {
  ...PAUSED_COUNTS,
  notyet: 3,
  maybe: 3,
  notcoming: 3,
  noreply: 15,
  held: 4,
  havent: 19,
  walkin: 0,
};
export const DRAFT: Counts = {
  ...DRAFT_COUNTS,
  invited: 0,
  coming: 0,
  maybe: 0,
  notcoming: 0,
  noreply: 0,
  held: 0,
  havent: 0,
  walkin: 0,
};

/** On 30 Oct, with Reply by 4 Nov: asked again a week after 16 Oct, and three days before answers close. */
const ASKS_ON_30_OCT: Readonly<Record<string, AskAgain>> = {
  folasade: { kind: 'asked', day: '2026-10-23' },
  lucia: { kind: 'will', day: '2026-11-01' },
};

/** sc-5519: what Kwame's form saved in needsSaved: a new group, an allergy, an Other diet and the note. */
export const KWAME_SAVED = needsOf({
  allergies: ['milk'],
  diet: ['other'],
  otherDiet: 'No raw fish',
  note: 'Sits with his grandmother; she needs the step-free way in.',
});

type ReceiptOnKwame =
  | 'receiptSending'
  | 'receiptSent'
  | 'receiptDelivered'
  | 'receiptRead'
  | 'receiptSpam'
  | 'receiptSpamFr'
  | 'receiptBounced'
  | 'receiptFailed'
  | 'receiptOptedOut'
  | 'receiptTwo'
  | 'receiptWaiting'
  | 'receiptFr'
  | 'receiptPt';

/** sc-4328's rows on the clock's day: Kwame changed his reply at 09:31 and the receipt went at 09:36, unless the state says otherwise. */
function receiptGuest(g: SampleGuest, state: ReceiptOnKwame): SampleGuest {
  const went = (more: Omit<Receipt, 'id' | 'on' | 'at'>, at = '09:36'): Receipt => ({
    id: `kwame-${state}`,
    on: TODAY,
    at,
    ...more,
  });
  const today = { ...g, when: TODAY };

  switch (state) {
    case 'receiptSending':
      return { ...today, receipts: [went({ state: 'sending' }, '09:41')] };
    case 'receiptSent':
      return { ...today, receipts: [went({ state: 'sent' })] };
    case 'receiptDelivered':
      return { ...today, receipts: [went({ state: 'delivered' })] };
    case 'receiptRead':
      return { ...today, receipts: [went({ state: 'read' }, '09:38')] };
    case 'receiptSpam':
      return { ...today, receipts: [went({ state: 'reportedSpam' }, '09:39')] };
    case 'receiptSpamFr':
      return { ...today, receiptLang: 'fr', receipts: [went({ state: 'reportedSpam' }, '09:39')] };
    case 'receiptBounced':
      return { ...today, receipts: [went({ state: 'bounced', why: 'doesntExist' })] };
    case 'receiptFailed':
      return { ...today, receipts: [went({ state: 'failed' })] };
    case 'receiptOptedOut':
      return withOptOuts(
        { ...today, receipts: [went({ state: 'notSent', why: 'unsubscribed' })] },
        { email: '2026-10-22' },
      );
    case 'receiptTwo':
      return { ...today, receipts: [KWAME_RECEIPT, went({ state: 'delivered' })] };
    case 'receiptWaiting':
      return { ...today, receipts: [KWAME_RECEIPT], receiptDue: '09:44' };
    case 'receiptFr':
    case 'receiptPt':
      return {
        ...today,
        receiptLang: state === 'receiptFr' ? 'fr' : 'pt',
        receipts: [
          { ...KWAME_RECEIPT, state: 'bounced', why: 'doesntExist' },
          went({ state: 'notSent', why: 'addressBouncing' }),
        ],
      };
  }
}

/** sc-5223: the Chief case opens each household state but these, a household as each reply leaves it. */
function chiefAt(state: GuestsState): SampleGuest {
  switch (state) {
    case 'householdNotComing':
      return asHouseholdReply(CHIEF, 'notcoming');
    case 'householdNotSure':
      return asHouseholdReply(CHIEF, 'maybe');
    case 'editHouseholdRefused':
      return asHouseholdReply(CHIEF, 'coming', [false, true, false, false]);
    default:
      return CHIEF;
  }
}

export function guestsAt(state: GuestsState | null): SampleGuest[] {
  const swap = (key: string, change: (g: SampleGuest) => SampleGuest) =>
    GUESTS.map((g) => (g.key === key ? change(g) : g));
  if (isIn(EMPTY_PHASE_STATES, state)) return [];
  if (isNewDatesState(state)) return newDatesGuests(state);
  if (isIn(HOUSEHOLD_STATES, state)) return [...GUESTS, chiefAt(state)];
  switch (state) {
    case 'first':
      return [];
    case 'draft':
    case 'draftPast':
    case 'draftPastReader':
    case 'draftLink':
      return [...DRAFT_GUESTS];
    case 'paused':
    case 'pausedLink':
      return [...PAUSED_GUESTS];
    case 'contactsAdded':
      return [...GUESTS, ...FROM_CONTACTS_ADDED].sort((a, b) => a.name.localeCompare(b.name));
    case 'recorded':
      return swap('emeka', (g) => recorded(g, 'coming', 'By phone', [true], TODAY));
    case 'fromMessageSaved':
      return swap('emeka', (g) => recorded(g, 'coming', 'By message', [true], TODAY));
    case 'whoseEveryone':
      return GUESTS.map((g) => (g.kind === 'noreply' ? { ...g, kind: 'coming', when: TODAY } : g));
    case 'marked':
      return swap('bisi', (g) => markedInvited(g, 'WhatsApp', TODAY));
    case 'recordedNotYet':
      return swap('bisi', (g) => recorded(g, 'coming', 'By phone', [], TODAY));
    case 'unmarked':
      return swap('emeka', markedNotInvited);
    case 'unmarkRefused':
      return swap('seun', (g) => ({ ...g, kind: 'coming', when: TODAY }));
    case 'whatsAppRecorded':
      return swap('kwame', (g) => agreedToWhatsApp(g, 'In person', TODAY));
    case 'optOutEmail':
    case 'optOutViewer':
      return swap('kwame', (g) => withOptOuts(g, { email: '2026-10-22' }));
    case 'optOutTexts':
      return swap('kwame', (g) => withOptOuts(g, { texts: '2026-10-29' }));
    case 'optOutTextsWhatsApp':
      return swap('sophie', (g) => withOptOuts(g, { texts: '2026-10-27' }));
    case 'optOutAll':
      return swap('sophie', (g) => withOptOuts(g, { email: '2026-10-20', texts: '2026-10-27' }));
    case 'optOutNoMobile':
      return swap('ines', (g) => withOptOuts(g, { email: '2026-10-25' }));
    case 'saved':
      return swap('kwame', (g) => ({ ...g, email: 'kwame@mensah.co.uk' }));
    case 'needsSaved':
      return swap('kwame', (g) => ({ ...g, group: 'Family', needs: KWAME_SAVED }));
    case 'greetAsSpaces':
      return swap('bisi', (g) => ({ ...g, greetAs: greetAsSaved('   ') }));
    case 'askAgain':
      return GUESTS.map((g) => ({ ...g, askAgain: ASKS_ON_30_OCT[g.key] ?? null }));
    case 'askAgainWont':
      return swap('lucia', (g) => ({ ...g, askAgain: { kind: 'wont' } }));
    case 'replyFromLink':
      return swap('sophie', (g) => ({ ...g, via: 'emailLink' }));
    case 'replyFromWhatsApp':
      return GUESTS.map((g) => {
        if (g.key === 'kwame')
          return { ...g, kind: 'notcoming', when: TODAY, receipts: [], via: 'whatsAppButton' };
        if (g.key === 'sophie') return { ...g, via: 'whatsAppLink' };
        return g;
      });
    case 'replyFromReminderButton':
    case 'replyFromReminderButtonEs':
      return swap('kwame', (g) => ({
        ...g,
        kind: 'notcoming',
        when: TODAY,
        receipts: [],
        via: 'whatsAppReminderButton',
        ...(state === 'replyFromReminderButtonEs' ? { replyLang: 'es' as const } : {}),
      }));
    case 'replyFromReminderLink':
    case 'replyFromReminderLinkEs':
      return swap('sophie', (g) => ({
        ...g,
        via: 'whatsAppReminderLink',
        ...(state === 'replyFromReminderLinkEs' ? { replyLang: 'es' as const } : {}),
      }));
    case 'receiptSending':
    case 'receiptSent':
    case 'receiptDelivered':
    case 'receiptRead':
    case 'receiptSpam':
    case 'receiptSpamFr':
    case 'receiptBounced':
    case 'receiptFailed':
    case 'receiptOptedOut':
    case 'receiptTwo':
    case 'receiptWaiting':
    case 'receiptFr':
    case 'receiptPt':
      return swap('kwame', (g) => receiptGuest(g, state));
    case 'receiptNoEmail':
      return swap('lucia', (g) => ({
        ...g,
        receipts: [
          { id: 'lucia-r1', state: 'notSent', on: '2026-10-18', at: '20:17', why: 'noEmail' },
        ],
      }));
    case 'onTheDay':
    case 'secondDay':
    case 'remindWalkIn':
      return [...GUESTS, WALK_IN].sort((a, b) => a.name.localeCompare(b.name));
    case 'remindPaused':
    case 'pausedNotYet':
    case 'pausedReopened':
    case 'pausedClosed':
    case 'pausedClosedNow':
    case 'pausedClosedViewer':
      return [...PAUSED_GUESTS, PAUSED_NO_REPLY, PAUSED_NOT_YET];
    default:
      return [...GUESTS];
  }
}

export function countsAt(
  state: GuestsState | null,
  event: string,
  guests: readonly SampleGuest[],
  added: number,
): Counts {
  if (isIn(EMPTY_PHASE_STATES, state) || isNewDatesState(state)) return countsFrom(guests);
  if (isIn(PAST_DRAFT_STATES, state)) return DRAFT;
  const own = ownStateOf(event);
  if (own != null) return own === 'draft' ? DRAFT : PAUSED;
  return state === 'first' ? countsFrom(guests) : countsOf(guests, added);
}

/** Overview's Guests block (sc-30303): an event's own sample, nobody invited on a draft, and no block for an event the demo has no list for. */
export function overviewCountsOf(event: string, phase: string): Counts | null {
  const own = ownStateOf(event);
  if (phase === 'draft') return own === 'draft' ? DRAFT : countsFrom([]);
  if (own != null) return own === 'draft' ? DRAFT : PAUSED;
  return event === WEDDING ? countsOf(GUESTS) : null;
}

/** sc-203670: the day replies closed: the save's after Close replies now, else the Reply by day. */
export function closedOnAt(state: GuestsState | null, event: string): string | null {
  if (state === 'pausedClosedNow') return TODAY;
  if (state === 'pausedClosed' || state === 'pausedClosedViewer') return REPLY_BY;
  return replyByOf(event);
}

/** sc-203670: Record a reply is named only where reopening the reply brings it back, so not while paused. */
export const closedLine = (day: string, records: boolean, locale: string): string =>
  (records ? say.closed : say.closedOn)(formatWallDay(day, locale, true));

/** Guests as it opens on an event: the state, the list, the counts and the card, all from the event when the URL gives no state. */
export function guestsOpening(given: GuestsState | null, event: string, locale: string) {
  const state = startStateOf(given, event);
  const start = areaStart(state);
  const role = roleOf(state);
  const guests = guestsAt(state);
  const added = start.added > 0 ? start.added - FROM_CONTACTS_ADDED.length : 0;
  const replyBy = replyByOf(event);
  const counts = countsAt(state, event, guests, added);
  const card = cardWords(state, role, counts, start.empty, locale, replyBy);
  const closedOn = closedOnAt(state, event);
  return { state, start, role, guests, added, replyBy, closedOn, counts, card };
}

export type Overlay =
  | 'edit'
  | 'record'
  | 'whatsApp'
  | 'add'
  | 'picker'
  | 'android'
  | 'review'
  | 'pasted'
  | 'mark'
  | 'replace'
  | null;

export type GuestToastKind = 'copied' | 'manyAdded' | null;

export interface AreaStart {
  filter: ListFilter;
  /** sc-4331: the last look Changed since you looked counts from; null counts every change. */
  since: string | null;
  /** sc-4331: when the event's Guest replies item was last marked read as the state opens: null is never; by default the state's clock, so nothing has changed since. */
  looked?: string | null;
  /** sc-4331: choosing Changed since you looked fails until Try again; `failed` opens with its line already showing. */
  changeFails: 'onChoose' | 'failed' | null;
  typed: string;
  menu: boolean;
  phase: 'ok' | 'loading' | 'failed';
  offline: boolean;
  empty: boolean;
  open: string | null;
  guestPhase: 'ok' | 'loading' | 'notFound';
  overlay: Overlay;
  toast: GuestToastKind;
  replies: 'closed' | 'reopened' | null;
  /** sc-203099: the open guest's latest replacement, or none ever. */
  replaced: Replacement | null;
  notReplaced: 'replace' | 'notice' | null;
  /** sc-55558: the guests whose link someone told us reached the wrong person (GET …/guests/flagged). */
  flagged: readonly string[];
  /** sc-55558: Copy invitation link was pressed and nothing reached the clipboard. */
  copyFailed: boolean;
  /** Where screen reader focus starts, when the state stands for the moment after a press. */
  focus: string | null;
  recorded: boolean;
  saved: boolean;
  /** sc-3788: Mark as not invited landed, was refused because the guest replied first (409), or failed on a server error. */
  unmarked: 'done' | 'refused' | 'notSaved' | null;
  marked: boolean;
  added: number;
  walkIn: boolean;
}

export const chooseChanged = (key: ListFilter, fails: boolean) => {
  const failed = key === 'changed' && fails;
  return { failed, applies: !failed };
};

export const notCopiedLine = (state: GuestsState | null): string =>
  state === 'copyFailedPt' ? W.notCopiedPt : W.notCopied;

const QUIET: AreaStart = {
  filter: 'all',
  since: null,
  changeFails: null,
  typed: '',
  menu: false,
  phase: 'ok',
  offline: false,
  empty: false,
  open: null,
  guestPhase: 'ok',
  overlay: null,
  toast: null,
  replies: null,
  replaced: null,
  notReplaced: null,
  flagged: [],
  copyFailed: false,
  focus: null,
  recorded: false,
  saved: false,
  unmarked: null,
  marked: false,
  added: 0,
  walkIn: false,
};

export const guestPageInvites = (phase: EventPhase, role: Role): boolean =>
  role === 'owner' && eventAllows(phase, 'invite');

export function guestPageShows(
  phase: AreaStart['guestPhase'],
  hasGuest: boolean,
): 'guest' | 'loading' | 'notFound' {
  if (phase === 'notFound') return 'notFound';
  return phase === 'loading' || !hasGuest ? 'loading' : 'guest';
}

export function guestOf(state: GuestsState | null): string | null {
  if (isIn(HOUSEHOLD_STATES, state)) return CHIEF.key;
  switch (state) {
    case 'guest':
    case 'recorded':
    case 'repliesClosed':
    case 'repliesClosedViewer':
    case 'reopened':
    case 'record':
    case 'recordRefused':
    case 'recordComing':
    case 'recordNotSaved':
    case 'guestLoading':
    case 'notFound':
    case 'flagged':
    case 'flaggedReplaceAsk':
    case 'flaggedReplaced':
    case 'flaggedNotReplaced':
    case 'flaggedViewer':
      return 'emeka';
    case 'draftLink':
      return 'funke';
    case 'pausedLink':
      return 'daniel';
    case 'pausedNotYet':
      return PAUSED_NOT_YET.key;
    case 'recordAlone':
      return 'nadia';
    case 'recordLongName':
      return 'folasade';
    case 'recordReplace':
    case 'invitedWhenReplied':
      return 'ngozi';
    case 'unmarked':
    case 'unmarkNotSaved':
      return 'emeka';
    case 'unmarkRefused':
      return 'seun';
    case 'invitedByMessage':
      return 'marta';
    case 'finished':
      return 'bisi';
    case 'notYetInvited':
    case 'recordNotYet':
    case 'recordedNotYet':
    case 'linkCopied':
    case 'copyFailed':
    case 'copyFailedPt':
    case 'markAsInvited':
    case 'markRefused':
    case 'marked':
    case 'markNotSaved':
      return 'bisi';
    case 'editCompanions':
    case 'editMax':
      return 'musa';
    case 'guestNeeds':
    case 'guestNeedsViewer':
    case 'companionNeeds':
    case 'otherTick':
    case 'otherDrafts':
    case 'otherSaved':
      return 'ines';
    case 'languageEdit':
    case 'languageGuestChose':
    case 'editSeated':
    case 'editCompanionArrived':
      return 'ines';
    case 'languageSet':
    case 'replyFromLink':
      return 'sophie';
    case 'replyFromWhatsApp':
    case 'replyFromReminderButton':
    case 'replyFromReminderButtonEs':
      return 'kwame';
    case 'replyFromReminderLink':
    case 'replyFromReminderLinkEs':
      return 'sophie';
    case 'receiptNoEmail':
    case 'conversationTold':
    case 'conversationMixed':
      return 'lucia';
    case 'conversationWaiting':
      return 'ines';
    case 'remindMaybe':
      return 'folasade';
    case 'remindNotComing':
      return 'camille';
    case 'remindWalkIn':
      return 'kofi';
    case 'remindPaused':
    case 'pausedReopened':
    case 'pausedClosed':
    case 'pausedClosedNow':
    case 'pausedClosedViewer':
      return PAUSED_NO_REPLY.key;
    case 'remindFinished':
    case 'remindLongFinished':
      return 'emeka';
    case 'whatsAppGuestAgreed':
    case 'askAgain':
    case 'askAgainWont':
      return 'lucia';
    case 'whatsAppOptedOut':
    case 'optOutTextsWhatsApp':
    case 'optOutAll':
      return 'sophie';
    case 'whatsAppNoMobile':
    case 'optOutNoMobile':
      return 'ines';
    case 'greetAs':
    case 'greetAsSpaces':
    case 'greetAsViewer':
    case 'greetAsEdit':
    case 'greetAsLong':
      return 'bisi';
    default:
      return state != null &&
        (isIn(GUEST_STATES, state) || isIn(EDIT_STATES, state) || isIn(AGREE_STATES, state))
        ? 'kwame'
        : null;
  }
}

/** The language the title row speaks, and whether Export sits in it: titlePt hides it, as sc-51444 drew it (sc-67659). */
export function titleRowOf(state: GuestsState | null): { locale: 'en' | 'pt'; export: boolean } {
  if (state === 'titlePt') return { locale: 'pt', export: false };
  return {
    locale:
      state === 'exportPt' ||
      state === 'offlinePt' ||
      state === 'refreshingPt' ||
      state === 'exportSearchedPt' ||
      state === 'exportLongNamePt'
        ? 'pt'
        : 'en',
    export: true,
  };
}

/** How long `listArriving` holds the list back: long enough to press Assistant before and as it arrives (sc-200735). */
export const LIST_ARRIVES_MS = 5000;

/** What Guests' title row draws beside the title. `held`, on a tablet on its side with no list to show: Export and the + keep their room, as Sunk shapes while the list loads and unseen once it is empty or failed, so Assistant does not move whichever way the load ends (sc-200735). */
export function titleActionsOf({
  layout,
  phase,
  owner,
  empty,
}: {
  layout: 'phone' | 'portrait' | 'landscape';
  phase: 'ok' | 'loading' | 'failed';
  owner: boolean;
  empty: boolean;
}): { exports: boolean; plus: boolean; held: 'sunk' | 'unseen' | null } {
  if (layout === 'landscape' && (phase !== 'ok' || empty))
    return { exports: owner, plus: owner, held: phase === 'loading' ? 'sunk' : 'unseen' };
  const acts = owner && !empty;

  return { exports: acts && phase === 'ok', plus: acts && phase !== 'loading', held: null };
}

/** The languages Guests' header is drawn in: the frame's when ?lang= sets one (sc-199588, qa's #199975), else the title row's; a French Draft notice puts the title and Export in French. */
export function guestsHeaderIn(
  frameIn: FrameIn,
  titleRow: 'en' | 'pt',
  draft: 'en' | 'fr' | null,
): { header: FrameIn; plus: FrameIn } {
  const plus = frameIn === 'en' ? titleRow : frameIn;

  return { header: draft === 'fr' ? 'fr' : plus, plus };
}

/** sc-185025: a Draft's notice above the list while it loads or has failed, as the app draws it, in English or in French. */
export function draftNoticeOf(state: GuestsState | null): { locale: 'en' | 'fr' } | null {
  if (state === 'draftLoading') return { locale: 'en' };
  if (state === 'draftLoadingFr' || state === 'draftFailedFr') return { locale: 'fr' };
  return null;
}

/** Whether Refreshing… is held on screen, as a cold or warm reload of a loaded list shows it (sc-71821). */
export function refreshingAt(state: GuestsState | null): boolean {
  return state === 'refreshing' || state === 'refreshingPt';
}

/** A guest's page held at rest or with Refreshing… showing, and the language its Back row speaks (sc-215926). */
export function guestReloadOf(
  state: GuestsState | null,
): { locale: 'en' | 'pt'; showing: boolean } | null {
  switch (state) {
    case 'guestAtRest':
      return { locale: 'en', showing: false };
    case 'guestAtRestPt':
      return { locale: 'pt', showing: false };
    case 'guestRefreshing':
      return { locale: 'en', showing: true };
    case 'guestRefreshingPt':
      return { locale: 'pt', showing: true };
    default:
      return null;
  }
}

export function areaStart(state: GuestsState | null): AreaStart {
  const open = guestOf(state);
  const base = { ...QUIET, open };

  if (state != null && isIn(EDIT_STATES, state)) return { ...base, overlay: 'edit' };
  if (state != null && isIn(RECORD_STATES, state))
    return { ...base, overlay: 'record', offline: state === 'recordHouseholdOffline' };
  if (state != null && isIn(AGREE_STATES, state)) return { ...base, overlay: 'whatsApp' };
  if (state === 'picker') return { ...base, overlay: 'picker' };
  if (state === 'androidPick' || state === 'androidNone') return { ...base, overlay: 'android' };
  if (state != null && isIn(ADD_STATES, state)) return { ...base, overlay: 'add' };
  if (state != null && isIn(REVIEW_STATES, state)) return { ...base, overlay: 'review' };
  if (state != null && isIn(PASTED_STATES, state)) return { ...base, overlay: 'pasted' };

  if (isIn(EMPTY_PHASE_STATES, state)) return { ...base, empty: true };
  switch (state) {
    case 'first':
      return { ...base, empty: true };
    case 'filterOpen':
      return { ...base, menu: true };
    case 'filtered':
      return { ...base, filter: 'noreply' };
    case 'search':
    case 'exportSearched':
    case 'exportSearchedPt':
      return { ...base, typed: 'okon' };
    case 'searchNone':
      return { ...base, typed: 'kofi' };
    case 'filterNone':
      return { ...base, filter: 'held', typed: 'marta' };
    case 'changedRow':
      return { ...base, menu: true, looked: null };
    case 'changed':
      return { ...base, filter: 'changed' };
    case 'changedMenu':
      return { ...base, filter: 'changed', menu: true };
    case 'changedNone':
      return { ...base, filter: 'changed', since: CLOCKS.reader };
    case 'changedFails':
      return { ...base, menu: true, looked: null, changeFails: 'onChoose' };
    case 'changedFailed':
      return { ...base, looked: null, changeFails: 'failed' };
    case 'loading':
    case 'newDatesLoading':
    case 'listArriving':
    case 'draftLoading':
    case 'draftLoadingFr':
      return { ...base, phase: 'loading' };
    case 'failed':
    case 'newDatesFailed':
    case 'draftFailedFr':
      return { ...base, phase: 'failed' };
    case 'offline':
    case 'offlinePt':
    case 'whoseOffline':
    case 'fromMessageOffline':
    case 'exportOffline':
    case 'exportDropped':
      return { ...base, offline: true };
    case 'exportNarrowed':
      return { ...base, filter: 'noreply' };
    case 'exportEmpty':
      return { ...base, filter: 'held', typed: 'marta' };
    case 'onTheDay':
    case 'secondDay':
      return { ...base, walkIn: true };
    case 'contactsAdded':
      return { ...base, toast: 'manyAdded', added: 23 };
    case 'guestLoading':
    case 'receiptLoading':
      return { ...base, guestPhase: 'loading' };
    case 'notFound':
      return { ...base, guestPhase: 'notFound' };
    case 'recorded':
    case 'recordedNotYet':
      return { ...base, recorded: true };
    case 'repliesClosed':
    case 'repliesClosedViewer':
    case 'pasteClosed':
    case 'pausedClosed':
    case 'pausedClosedNow':
    case 'pausedClosedViewer':
      return { ...base, replies: 'closed' };
    case 'reopened':
    case 'pausedReopened':
      return { ...base, replies: 'reopened' };
    case 'saved':
    case 'greetAsSpaces':
    case 'whatsAppRecorded':
    case 'needsSaved':
      return { ...base, saved: true };
    case 'linkCopied':
      return { ...base, toast: 'copied' };
    case 'replaceAsk':
      return { ...base, overlay: 'replace' };
    case 'replaced':
    case 'replacedViewer':
      return { ...base, replaced: { day: TODAY, notice: 'unsent' } };
    case 'replacedPending':
      return { ...base, replaced: { day: TODAY, notice: 'pending' }, focus: 'replace' };
    case 'replacedSent':
      return { ...base, replaced: { day: TODAY, notice: 'sent' } };
    case 'replacedNotSent':
      return { ...base, replaced: { day: TODAY, notice: 'notSent' } };
    case 'replacedUnknown':
      return { ...base, replaced: { day: REPLACED_BEFORE, notice: 'unknown' } };
    case 'notReplaced':
      return { ...base, notReplaced: 'replace' };
    case 'flagged':
    case 'flaggedViewer':
      return { ...base, flagged: ['emeka'] };
    case 'flaggedReplaceAsk':
      return { ...base, flagged: ['emeka'], overlay: 'replace', focus: 'flagReplace' };
    case 'flaggedReplaced':
      return { ...base, replaced: { day: TODAY, notice: 'unsent' }, focus: 'replace' };
    case 'flaggedNotReplaced':
      return { ...base, flagged: ['emeka'], notReplaced: 'notice' };
    case 'copyFailed':
    case 'copyFailedPt':
      return { ...base, copyFailed: true, focus: 'copy' };
    case 'markAsInvited':
    case 'markRefused':
    case 'markNotSaved':
      return { ...base, overlay: 'mark' };
    case 'marked':
      return { ...base, marked: true };
    case 'unmarked':
      return { ...base, unmarked: 'done' };
    case 'unmarkRefused':
      return { ...base, unmarked: 'refused' };
    case 'unmarkNotSaved':
      return { ...base, unmarked: 'notSaved' };
    default:
      return base;
  }
}
