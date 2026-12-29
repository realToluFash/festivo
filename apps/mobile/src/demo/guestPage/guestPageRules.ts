import {
  type GuestAnswer,
  type GuestDetails,
  type GuestInvitationHow,
  type GuestReplyHow,
  type WhatsAppConsentHow,
  canMarkNotInvited,
} from '@soirely/api-client';
import { answeredAsHousehold, isHousehold, ownState, shownReply, wallDay } from '@soirely/domain';

import { recordOffered } from '../../kit/replyBy.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { whatsAppReadingOf } from '../../kit/whatsAppConsent.ts';

export type Phase = 'draft' | 'live' | 'paused';

export interface Stands {
  manages: boolean;
  messages: boolean;
  seats: boolean;
  phase: Phase;
  replyBy: string | null;
  closedOn: string | null;
  /** The event has no seating plan: the app then has no Seat card. */
  unplanned?: true;
  /** Its first day has come. */
  onDay?: true;
  /** The day it started, once it has: nobody can answer from their link after that. */
  startedOn?: string;
}

/** Both by the event's own clock, wherever it is read. */
export function sinceStart(
  { startsAt, timeZone }: { startsAt: string | null; timeZone: string },
  now: string,
): Pick<Stands, 'onDay' | 'startedOn'> {
  if (startsAt == null) return {};
  const day = wallDay(startsAt, timeZone);

  return {
    ...(wallDay(now, timeZone) >= day ? { onDay: true } : {}),
    ...(Date.parse(now) >= Date.parse(startsAt) ? { startedOn: day } : {}),
  };
}

export type Replies = 'open' | 'closed' | 'reopened';

/** The day this guest could last answer from their link. A reply reopened is open until the start. */
function closedFor(guest: GuestDetails, { closedOn, startedOn }: Stands): string | null {
  return (guest.repliesReopened == null ? closedOn : null) ?? startedOn ?? null;
}

/** Nobody owes a reply until they are invited, so the deadline is not theirs yet. */
export function repliesOf(guest: GuestDetails, stands: Stands): Replies {
  if (shownReply(guest) === 'notYetInvited') return 'open';
  if (closedFor(guest, stands) != null) return 'closed';

  return stands.closedOn == null ? 'open' : 'reopened';
}

export type Action =
  | 'edit'
  | 'markInvited'
  | 'record'
  | 'reopenFirst'
  | 'reopenChange'
  | 'remind'
  | 'copy'
  | 'replace'
  | 'unmark'
  | 'agree';
export type Step = Extract<Action, 'markInvited' | 'record' | 'reopenFirst' | 'reopenChange'>;

function invites(stands: Stands): boolean {
  return stands.manages && stands.phase === 'live';
}

function records(guest: GuestDetails, stands: Stands): boolean {
  return (
    recordOffered(stands.phase, stands.manages) &&
    stands.phase !== 'draft' &&
    (stands.startedOn != null || repliesOf(guest, stands) !== 'closed')
  );
}

function reopens(guest: GuestDetails, stands: Stands): Step | null {
  if (!stands.manages || stands.startedOn != null || repliesOf(guest, stands) !== 'closed')
    return null;

  return shownReply(guest) === 'noReply' ? 'reopenFirst' : 'reopenChange';
}

/** What the closed notice carries: once the event starts a reply can only be recorded (sc-190519). */
function closedFix(guest: GuestDetails, stands: Stands): Step | null {
  if (repliesOf(guest, stands) !== 'closed') return null;

  return reopens(guest, stands) ?? (records(guest, stands) ? 'record' : null);
}

function reminds(guest: GuestDetails, stands: Stands): boolean {
  return stands.messages && stands.phase !== 'draft' && shownReply(guest) === 'noReply';
}

export function nextStep(guest: GuestDetails, stands: Stands): Step | null {
  const fix = closedFix(guest, stands);
  if (fix != null) return fix;
  if (shownReply(guest) === 'notYetInvited') return invites(stands) ? 'markInvited' : null;
  const owed = shownReply(guest) === 'noReply' || repliesOf(guest, stands) === 'reopened';

  return owed && records(guest, stands) ? 'record' : null;
}

export function shortcutOf(guest: GuestDetails, stands: Stands): 'markInvited' | 'record' | null {
  if (closedFix(guest, stands) != null) return null;
  const step = nextStep(guest, stands);

  return step === 'markInvited' || step === 'record' ? step : null;
}

export type Menu = readonly (readonly Action[])[];

export function menuOf(guest: GuestDetails, stands: Stands): Menu {
  const { manages } = stands;
  const notYet = shownReply(guest) === 'notYetInvited';
  const reopening = reopens(guest, stands);
  const groups: (Action | null)[][] = [
    [manages ? 'edit' : null],
    [
      notYet && invites(stands) ? 'markInvited' : null,
      reopening,
      reopening == null && records(guest, stands) ? 'record' : null,
      reminds(guest, stands) ? 'remind' : null,
    ],
    [
      invites(stands) ? 'copy' : null,
      manages ? 'replace' : null,
      manages && canMarkNotInvited(guest) ? 'unmark' : null,
    ],
    [manages && whatsAppReadingOf(guest)?.kind === 'notAgreed' ? 'agree' : null],
  ];

  return groups
    .map((group) => group.filter((action) => action != null))
    .filter((group) => group.length > 0);
}

export function offers(menu: Menu, action: Action): boolean {
  return menu.some((group) => group.includes(action));
}

export type Standing =
  | { kind: 'reported' }
  | { kind: 'closed'; on: string; fix: Step | null }
  | { kind: 'reopened'; by: string; at: string };

/** What stands over the cards until it is dealt with. Only a member who manages guests is told a link was reported, as in the app today. */
export function noticesOf(guest: GuestDetails, stands: Stands, reported: boolean): Standing[] {
  const replies = repliesOf(guest, stands);
  const closed = replies === 'closed' ? closedFor(guest, stands) : null;
  const reopened = guest.repliesReopened ?? null;

  return [
    ...(reported && stands.manages ? [{ kind: 'reported' } as const] : []),
    ...(closed != null
      ? [{ kind: 'closed', on: closed, fix: closedFix(guest, stands) } as const]
      : []),
    ...(replies === 'reopened' && reopened != null
      ? [{ kind: 'reopened', by: reopened.by, at: reopened.at } as const]
      : []),
  ];
}

export const SECTIONS = [
  'needs',
  'companions',
  'seat',
  'conversation',
  'contact',
  'who',
  'invitation',
  'reply',
] as const;
export type Section = (typeof SECTIONS)[number];

export function sectionsOf(
  guest: GuestDetails,
  stands: Stands,
  { conversation }: { conversation: boolean },
): Section[] {
  const { manages } = stands;
  const present: Record<Section, boolean> = {
    needs: manages,
    companions: guest.companions.length > 0,
    seat: stands.phase !== 'draft' && stands.unplanned !== true && guest.reply !== 'notComing',
    conversation: manages && conversation,
    contact: manages,
    who: true,
    invitation: manages || stands.phase !== 'draft',
    reply: guest.reply !== 'noReply',
  };

  return SECTIONS.filter((section) => present[section]);
}

/** What the header says of the holder's seat from the event's first day: where it is, that it is owed, or that it may be. */
export type SeatSaid = 'seated' | 'missing' | 'waiting';

export function seatSaidOf(
  guest: GuestDetails,
  stands: Stands,
  seat: Seat | null,
): SeatSaid | null {
  const state = ownState(guest);
  const row = sectionsOf(guest, stands, { conversation: false }).includes('seat');
  if (stands.onDay !== true || !row || state === 'notComing') return null;
  if (seat != null) return 'seated';

  return state === 'coming' ? 'missing' : 'waiting';
}

export function columnsOf(sections: readonly Section[]): [Section[], Section[]] {
  const turn = SECTIONS.indexOf('contact');

  return [
    sections.filter((section) => SECTIONS.indexOf(section) < turn),
    sections.filter((section) => SECTIONS.indexOf(section) >= turn),
  ];
}

export interface Seat {
  table: string;
  seat: number;
  section: string | null;
  /** Where it is on the event's own plan. Without one it is a round table. */
  row?: ListRow;
}

export interface Conversation {
  count: number;
  latest: string;
}

export function seatHelp(
  guest: Pick<GuestDetails, 'fullName' | 'companions'>,
  seat: { section: string } | null,
  shape: string,
): string[] {
  return [
    ...(guest.companions.length > 0 ? [guest.fullName] : []),
    ...(seat == null ? [] : [`${seat.section} · ${shape}`]),
  ];
}

export function partyOf(guest: GuestDetails): 'household' | 'companions' {
  return answeredAsHousehold(guest) ? 'household' : 'companions';
}

export function markedOf(
  guest: Pick<GuestDetails, 'companions'>,
  from: string | null,
): string | null {
  return guest.companions.find((one) => one.id === from)?.id ?? null;
}

/** The same action is the retry, so it is named only while the menu still has it. */
export function unmarkFailure(menu: Menu): readonly ('stillInvited' | 'selectAgain')[] {
  return offers(menu, 'unmark') ? ['stillInvited', 'selectAgain'] : ['stillInvited'];
}

export interface Told {
  answer: GuestAnswer;
  how: GuestReplyHow;
  companions: ReadonlySet<string>;
  holder: boolean;
}

/** As the API's GuestStanding: a companion comes only with a guest who does and is held otherwise; a household answers for them all. */
export function recorded(guest: GuestDetails, told: Told, by: string, at: string): GuestDetails {
  const coming = told.answer === 'coming';
  const away = told.answer === 'notComing' && isHousehold(guest) ? 'notComing' : 'held';
  const { fromEmailLink: _, whatsAppReplySource: __, ...rest } = guest;

  return {
    ...rest,
    reply: told.answer,
    repliedAt: at,
    replyRecorded: { by, how: told.how },
    askAgain: null,
    invitation: guest.invitation ?? { at, how: 'reply', by: null },
    coming: coming ? told.holder : true,
    companions: guest.companions.map((one) => {
      const ticked = told.companions.has(one.id);

      return coming
        ? { ...one, coming: ticked, state: ticked ? 'coming' : 'notComing' }
        : { ...one, state: away };
    }),
  };
}

export function invited(
  guest: GuestDetails,
  how: GuestInvitationHow,
  by: string,
  at: string,
): GuestDetails {
  return {
    ...guest,
    invitation: { at, how, by },
    companions: guest.companions.map((one) => ({ ...one, state: 'held' })),
  };
}

export function notInvited(guest: GuestDetails): GuestDetails {
  return {
    ...guest,
    invitation: null,
    repliesReopened: null,
    companions: guest.companions.map((one) => ({ ...one, state: 'notYetInvited' })),
  };
}

export function reopened(guest: GuestDetails, by: string, at: string): GuestDetails {
  return { ...guest, repliesReopened: { by, at } };
}

export function relinked(guest: GuestDetails, at: string): GuestDetails {
  return { ...guest, linkReplacement: { at, notice: 'unsent' } };
}

/** The new link is on its way to them. */
export function linkSent(guest: GuestDetails): GuestDetails {
  const link = guest.linkReplacement;

  return link == null ? guest : { ...guest, linkReplacement: { ...link, notice: 'pending' } };
}

export function agreed(
  guest: GuestDetails,
  how: WhatsAppConsentHow,
  by: string,
  at: string,
): GuestDetails {
  return { ...guest, whatsAppConsent: { at, by: 'host', how, recordedBy: by } };
}
