import {
  type TokenDays,
  LINK_REPLACEMENT_NOTICES,
  type LinkReplacementNotice,
} from '@soirely/domain';

import type { EventCover } from './client.ts';
import type { DeliveryState, NotSentReason } from './guestMessages.ts';
import { isPlan } from './planChange.ts';
import type { Problem } from './problem.ts';

/** An event's guest list as the API answers it (sc-1468). A companion is a guest of their own, listed under their host. */

export type GuestReply = 'noReply' | 'coming' | 'maybe' | 'notComing';

/** What a guest can send from their own page (sc-1439); `maybe` is the guest's "Not sure yet". */
export type GuestAnswer = Exclude<GuestReply, 'noReply'>;
export const GUEST_ANSWERS: readonly GuestAnswer[] = ['coming', 'notComing', 'maybe'];

/** Derived from the host's reply and invitation and never stored: Not yet invited with their host, Held until the host is Coming, then Coming unless the guest marked them Not coming (sc-3779). */
export type CompanionState = 'notYetInvited' | 'held' | 'coming' | 'notComing';
const COMPANION_STATES: readonly CompanionState[] = [
  'notYetInvited',
  'held',
  'coming',
  'notComing',
];

/** The five ways Mark as invited offers, in its order (sc-3788). */
export const GUEST_INVITATION_HOWS = [
  'whatsapp',
  'textMessage',
  'email',
  'inPerson',
  'other',
] as const;
export type GuestInvitationHow = (typeof GUEST_INVITATION_HOWS)[number];

/** `soirelyMessage` once Messaging's invitation has gone, `reply` for a guest nobody marked who replied. */
export type GuestInvitationMethod = GuestInvitationHow | 'soirelyMessage' | 'reply';

export interface GuestInvitation {
  /** In the event's zone. */
  at: string;
  how: GuestInvitationMethod;
  /** Who marked them by hand; null for the other methods and once their account is gone. */
  by: string | null;
}

/** sc-3777's codes, each list in its order: the 14 allergens of EU 1169/2011 Annex II, then Other. Every client words them. */
export const ALLERGENS = [
  'gluten',
  'crustaceans',
  'eggs',
  'fish',
  'peanuts',
  'soybeans',
  'milk',
  'tree_nuts',
  'celery',
  'mustard',
  'sesame',
  'sulphites',
  'lupin',
  'molluscs',
  'other',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const DIETS = [
  'vegetarian',
  'vegan',
  'pescatarian',
  'halal',
  'kosher',
  'no_pork',
  'no_beef',
  'no_alcohol',
  'other',
] as const;
export type Diet = (typeof DIETS)[number];

export const ACCESS_NEEDS = [
  'step_free',
  'near_exit',
  'hearing_loop',
  'sign_language',
  'wheelchair_space',
  'other',
] as const;
export type AccessNeed = (typeof ACCESS_NEEDS)[number];

export type NeedKind = 'allergen' | 'diet' | 'access';

/** A guest's or a companion's needs: codes with Other among them, each ticked Other's words, and the hosts' private note. */
export interface GuestNeeds {
  allergies: Allergen[];
  diet: Diet[];
  access: AccessNeed[];
  otherAllergy: string | null;
  otherDiet: string | null;
  otherAccess: string | null;
  note: string | null;
  /** Who last changed this record (sc-3778), as the API reads it back; never sent. */
  changed?: NeedsChange | null;
}

/** What the guest's own page sends and reads (sc-3778): the record without the hosts' private note. */
export type PageNeeds = Omit<GuestNeeds, 'note' | 'changed'>;

/** Who last changed a person's needs, and when, in the event's zone; null until anyone recorded one. */
export interface NeedsChange {
  by: 'guest' | 'hosts';
  at: string;
}

export interface GuestPageNeeds extends PageNeeds {
  changed: NeedsChange | null;
}

/** The API's limits on an Other's words and on the note, counted after trimming. */
export const NEED_OTHER_MAXIMUM = 100;
export const NEED_NOTE_MAXIMUM = 500;

/** One place the host saved (sc-3779): a companion, named or not. */
export interface Companion {
  id: string;
  /** Null when the host left it blank: shown as "Guest of <host>". */
  fullName: string | null;
  state: CompanionState;
  /** What the guest, or a host recording for them, last chose for this place; kept while the place is held (sc-3787). */
  coming: boolean;
  /** The guest gave this name on their own page; the host changing it clears it. */
  namedByGuest: boolean;
  /** Sent only with guests.manage; null for anyone else. */
  needs?: GuestNeeds | null;
  /** Where they sit (sc-4013): a table or a single seat by its name, a row by its label. */
  seat?: CompanionSeat | null;
  /** Has a meal answer stored other than skipped (sc-3907), so removing them in Edit asks first. */
  meal?: boolean;
  /** Recorded at the door (sc-1454); null until then, and absent reads as null. */
  arrival?: Arrival | null;
  /** Erased on a guest's request (sc-30193): `fullName` is the API's Erased guest, with no contact; absent reads as false. */
  erased?: boolean;
}

export interface Arrival {
  at: string;
  by: string | null;
}

export interface CompanionSeat {
  kind: 'table' | 'row' | 'seat';
  name: string;
}

/** A named companion as the guest's own page shows them, with what the guest last chose for them. */
export interface GuestPageCompanion {
  id: string;
  fullName: string;
  coming: boolean;
  namedByGuest: boolean;
  needs: GuestPageNeeds;
}

/** A place the host saved and nobody has named: the page reads it "Your guest" (sc-3778), Coming until the guest says otherwise (sc-48740). */
export interface GuestPagePlace {
  id: string;
  coming: boolean;
  needs: GuestPageNeeds;
}

/** A place's kitchen needs alone, by its id, as Update what the kitchen should know sends them after Reply by (sc-3780). */
export interface PlaceNeeds {
  id: string;
  needs: PageNeeds;
}

/** A place left unnamed, sent with Coming by its id, Coming or Not coming (sc-48740); without needs its record stays. */
export interface PlaceChoice {
  id: string;
  coming: boolean;
  needs?: PageNeeds;
}

/** A named place, sent with Coming by its id: a companion's, or one nobody had named that the guest names (sc-48740), with their needs (sc-3778); without them the record stays. */
export interface CompanionChoice {
  id: string;
  fullName: string;
  coming: boolean;
  needs?: PageNeeds;
}

/** One part of an event's list (sc-3775): a guest is in one at most, their companions with them. */
export interface GuestGroup {
  id: string;
  name: string;
}

/** The API's limits on groups, which the clients check before sending. */
export const GUEST_GROUP_NAME_MAXIMUM = 60;
export const GUEST_GROUPS_MOST = 50;

export interface Guest {
  id: string;
  fullName: string;
  /** How messages greet them (sc-3960), null for none; sent to every reader, unlike the contact details. */
  greetAs: string | null;
  /** Null for none; a companion is in their host's. */
  group: GuestGroup | null;
  /** Null for none, and for anyone without guests.manage, whom the API never sends it (sc-3773). */
  email: string | null;
  /** E.164; null as `email` is. */
  mobile: string | null;
  /** The host's Language for them (sc-3790), null for Not set; null as `email` is. */
  language: string | null;
  /** What the guest picked on their own page, which wins over `language`; null as `email` is. */
  chosenLanguage: string | null;
  /** What messages to them are written in, by the rule (guestMessageLanguage); null as `email` is. */
  messageLanguage: string | null;
  reply: GuestReply;
  /** When the current reply was given, in the event's zone; null with no reply. */
  repliedAt: string | null;
  /** Null while Not yet invited (sc-3788). */
  invitation: GuestInvitation | null;
  /** Sent only with guests.manage (sc-3777); null for anyone else, and on the list the live topic publishes. */
  needs?: GuestNeeds | null;
  companions: Companion[];
  /** Who let them answer again after Reply by, and when, in the event's zone (sc-3780); null until then, and absent reads as null. */
  repliesReopened?: { by: string; at: string } | null;
  /** When a Not sure yet guest will be, or was, asked again, or that they won't be (sc-1363); null otherwise, and absent reads as null. */
  askAgain?: HostAskAgain | null;
  /** A reply confirmed from one of the invitation email's answer links (sc-1291); false for any other, and absent reads as false. */
  fromEmailLink?: boolean;
  /** Which WhatsApp answer gave the reply: the invitation's (sc-46343) or the reminder's (sc-187551), by quick reply or by its Coming link; absent for any other. */
  whatsAppReplySource?: WhatsAppReplySource;
  /** A reply a host recorded for them (sc-3787): who, and how the guest told them; null for the guest's own, and absent reads as null. */
  replyRecorded?: GuestReplyRecorded | null;
  /** Added at the door with a name and nothing else (sc-1454): their reply reads Walk-in. */
  walkIn?: boolean;
  /** Recorded at the door (sc-1454); null until then, and absent reads as null. */
  arrival?: Arrival | null;
  /** When they were erased on a guest's request (sc-30193): `fullName` is the API's Erased guest, with no contact; null until then, and absent reads as null. */
  erasedAt?: string | null;
  /** The host's Invited as a household (sc-5223): the reply is then the household's; absent reads as false. */
  invitedAsHousehold?: boolean;
  /** The named guest's own toggle (sc-5223): false only for a household whose named guest said Not coming; absent reads as true. */
  coming?: boolean;
}

/** How a guest told the host who recorded their reply (sc-3787). */
export const WHATSAPP_REPLY_SOURCES = [
  'whatsAppButton',
  'whatsAppLink',
  'whatsAppReminderButton',
  'whatsAppReminderLink',
] as const;
export type WhatsAppReplySource = (typeof WHATSAPP_REPLY_SOURCES)[number];

/** The WhatsApp Yes button a guest page was opened from, which a Coming sent from it records as its source. */
export type WhatsAppAnswerLink = 'invitation' | 'reminder';

function isWhatsAppReplySource(value: unknown): value is WhatsAppReplySource {
  return WHATSAPP_REPLY_SOURCES.some((one) => one === value);
}

export type GuestReplyHow = 'phone' | 'inPerson' | 'message' | 'other';
export const GUEST_REPLY_HOWS: readonly GuestReplyHow[] = ['phone', 'inPerson', 'message', 'other'];

export interface GuestReplyRecorded {
  by: string;
  how: GuestReplyHow;
}

/** What Record a reply sends (sc-3787): `companions` ticks each place, named or not, by id; `replace` confirms replacing the guest's own reply. */
export interface RecordedReplyInput {
  answer: GuestAnswer;
  how: GuestReplyHow;
  companions: { id: string; coming: boolean }[];
  /** A household's named guest's own toggle (sc-164526); left out for any other guest. */
  coming?: boolean;
  replace: boolean;
}

/** The guest gave this reply themselves, so recording over it asks first (sc-3787). */
export function repliedThemselves(guest: Guest): boolean {
  return guest.reply !== 'noReply' && guest.replyRecorded == null;
}

/** Mark as not invited is offered only on a mark made by hand on a guest who has not replied. */
export function canMarkNotInvited(guest: Guest): boolean {
  return (
    guest.invitation != null &&
    (GUEST_INVITATION_HOWS as readonly string[]).includes(guest.invitation.how) &&
    guest.reply === 'noReply'
  );
}

/** `people` counts guests and companions together. */
export interface GuestCounts {
  people: number;
  guests: number;
  companions: number;
}

export interface GuestList {
  guests: Guest[];
  counts: GuestCounts;
  /** A to Z, each with its guests and their companions; with `ungrouped` they add up to `counts`. */
  groups: (GuestGroup & { counts: GuestCounts })[];
  ungrouped: GuestCounts;
}

/** The Group field: a group by `id`, a `name` found or made on save, or null for none. Left out of an edit, it stays as it was. With `create`, a name already used is refused 422 on `group.name` rather than joined (sc-5519). */
export type GroupChoice = { id: string } | { name: string; create?: boolean } | null;

export type GuestMatchField = 'fullName' | 'email' | 'mobile';

export function guestMatchFields(value: unknown): GuestMatchField[] {
  const fields: GuestMatchField[] = ['fullName', 'email', 'mobile'];
  return Array.isArray(value) ? fields.filter((field) => value.includes(field)) : [];
}

/** The guest a name-only match can open: one id, and none for several matches or a contact's (sc-202199). */
export function guestToOpen(value: unknown): string | null {
  if (typeof value !== 'object' || value == null || !('id' in value)) return null;

  return typeof value.id === 'string' ? value.id : null;
}

export interface NewGuest {
  fullName: string;
  email?: string | null;
  /** As the account's Mobile number field sends it: the country picked and the number typed. Answered as E.164. */
  mobile?: { countryCode: string; number: string } | null;
  companions?: { fullName?: string | null; needs?: NeedsInput }[];
  /** The host's Language for them, null for Not set. Left out of an edit, it stays as it was. */
  language?: string | null;
  /** Trimmed by the API, blank saved as none; left out of an edit, it stays as it was. */
  greetAs?: string | null;
  /** Left out of an edit, they stay as they were; so does a kept companion's. */
  needs?: NeedsInput;
  group?: GroupChoice;
  /** Invited as a household (sc-5223); stored off with no places, and left out of an edit it stays as it was. */
  invitedAsHousehold?: boolean;
  /** Sent once the host pressed Add anyway on "<name> is already on the list". */
  allowDuplicate?: boolean;
}

/** One row of a pick from the phone's contacts, as the review list checked it (sc-7579): `companions` is how many places. */
export interface ContactGuest {
  fullName: string;
  email: string | null;
  mobile: { countryCode: string; number: string } | null;
  companions: number;
}

/** One row of a spreadsheet import as the host left it (sc-3781): `row` is its number in the file, which a refusal names (`rows.<row>.email`); `update` is the guest of this event it adds to, absent for a guest to create. */
export interface ImportRow {
  row: number;
  fullName: string;
  email: string | null;
  mobile: { countryCode: string; number: string } | null;
  companions: number;
  needs: { allergies: Allergen[]; diet: Diet[]; note: string | null } | null;
  group: { id: string } | { name: string } | null;
  update?: string | null;
}

/** What the import left out, for its one audit entry: counts only. */
export interface ImportCounts {
  fixed: number;
  skipped: number;
  dropped: number;
  kept: number;
}

/** The guests the import created, by id, which Invite the new guests writes to; and how many it updated. */
export interface ImportedGuests {
  created: string[];
  updated: number;
}

/** The file a run of an import came from, and the rows read from it, for Imports so far (sc-3783). */
export type ImportOrigin = { file: string; read: number } | { source: 'pasted'; read: number };

/** A run's reverse: `by` is null once its reverser's account is deleted, as a former member. */
export interface ImportReversal {
  at: string;
  by: string | null;
  removal: string | null;
  removed: number;
  kept: number;
}

/** One run in Imports so far (sc-3783): `left` is how many a reverse would remove now, `arrived` how many stay. */
export interface ImportRun {
  id: string;
  importedAt: string;
  file: string | null;
  source?: 'pasted' | 'spreadsheet';
  read: number;
  created: number;
  updated: number;
  fixed: number;
  leftOut: number;
  importedBy: string | null;
  reversibleUntil: string;
  untilStart: boolean;
  left: number;
  arrived: number;
  reversal: ImportReversal | null;
}

/** What Reverse it did: `removal` is what the erasure names once Undo has run out. */
export interface ImportReversed {
  removal: string;
  removed: number;
  kept: number;
  run: ImportRun;
}

function asReversal(value: unknown): ImportReversal | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const at = text(body.at);
  const removed = whole(body.removed);
  const kept = whole(body.kept);

  return at == null || removed == null || kept == null
    ? null
    : { at, by: text(body.by), removal: text(body.removal), removed, kept };
}

export function asImportRun(value: unknown): ImportRun | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const id = text(body.id);
  const importedAt = text(body.importedAt);
  const source = body.source === 'pasted' ? 'pasted' : 'spreadsheet';
  const file = source === 'pasted' ? null : text(body.file);
  const reversibleUntil = text(body.reversibleUntil);
  const counts = {
    read: whole(body.read),
    created: whole(body.created),
    updated: whole(body.updated),
    fixed: whole(body.fixed),
    leftOut: whole(body.leftOut),
    left: whole(body.left),
    arrived: whole(body.arrived),
  };
  if (
    id == null ||
    importedAt == null ||
    (source === 'spreadsheet' && file == null) ||
    reversibleUntil == null
  )
    return null;
  if (Object.values(counts).some((count) => count == null)) return null;

  return {
    id,
    importedAt,
    file,
    ...(body.source == null ? {} : { source }),
    read: counts.read ?? 0,
    created: counts.created ?? 0,
    updated: counts.updated ?? 0,
    fixed: counts.fixed ?? 0,
    leftOut: counts.leftOut ?? 0,
    importedBy: text(body.importedBy),
    reversibleUntil,
    untilStart: body.untilStart === true,
    left: counts.left ?? 0,
    arrived: counts.arrived ?? 0,
    reversal: asReversal(body.reversal),
  };
}

export function asImportReversed(value: unknown): ImportReversed | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const removal = text(body.removal);
  const removed = whole(body.removed);
  const kept = whole(body.kept);
  const run = asImportRun(body.run);

  return removal == null || removed == null || kept == null || run == null
    ? null
    : { removal, removed, kept, run };
}

/** The people per event in force, null for no limit, beside the people on the list. */
export interface GuestRoom {
  plan: string;
  allowed: number | null;
  people: number;
  raised: NonNullable<Problem['raised']> | null;
  /** Whose plan it is, which Ask an owner sends to, and whether it is on a contract, which offers no ask (sc-100169). */
  organisationId: string | null;
  onContract: boolean;
  ceiling?: number;
  higherAllowances?: NonNullable<Problem['lift']>[];
}

export function higherAllowancesOf(value: unknown): NonNullable<Problem['lift']>[] {
  if (!Array.isArray(value)) return [];

  return value.filter((option): option is NonNullable<Problem['lift']> => {
    if (typeof option !== 'object' || option == null) return false;
    const { plan, allowed } = option as Record<string, unknown>;
    return isPlan(plan) && (allowed === null || whole(allowed) != null);
  });
}

/** One guest as their details show them (sc-3773). */
export interface GuestDetails extends Guest {
  added: { at: string; by: string | null };
  /** What Not set falls back to; null as `email` is. */
  organisationLanguage: string | null;
  /** When the address now on each row was opted out for this organisation (sc-3969), null while it is not; absent without guests.manage. */
  optOuts?: GuestOptOuts;
  /** The WhatsApp agreement in force on the mobile number now on the row (sc-3950), null for none; absent without guests.manage. */
  whatsAppConsent?: WhatsAppConsent | null;
  /** The guest's reply receipts (sc-4328), one per receipt that fell due, newest first; absent without guests.manage. */
  replyReceipts?: ReplyReceipt[];
  linkReplacement?: { at: string; notice: LinkReplacementNotice } | null;
}

export type { LinkReplacementNotice } from '@soirely/domain';

/** One reply receipt's delivery, in sc-3942's states; `code` is the receiving server's on a bounce. */
export interface ReplyReceipt {
  id: string;
  state: DeliveryState;
  reason: NotSentReason | null;
  code: string | null;
  at: string | null;
}

export const WHATSAPP_CONSENT_HOWS = ['inPerson', 'byPhone', 'inWriting'] as const;

export type WhatsAppConsentHow = (typeof WHATSAPP_CONSENT_HOWS)[number];

/** `at` is in the event's zone; `how` and `recordedBy` are the host's record, null for the guest's own. */
export interface WhatsAppConsent {
  at: string;
  by: 'guest' | 'host';
  how: WhatsAppConsentHow | null;
  recordedBy: string | null;
}

export interface GuestOptOuts {
  email: string | null;
  texts: string | null;
  whatsApp: string | null;
}

/** The whole guest as Edit saves it: each companion kept by `id`, one with no id added, one left out removed. */
export interface GuestEdit extends Omit<NewGuest, 'companions'> {
  companions: { id?: string | null; fullName?: string | null; needs?: NeedsInput }[];
  erasedCompanionIds?: string[];
}

export type NeedsInput = Partial<Omit<GuestNeeds, 'changed'>>;

/** A guest with the `ETag` an edit sends back as `If-Match`. */
export interface TaggedGuest {
  guest: GuestDetails;
  tag: string;
}

/** A guest's subscription, as Apple and Outlook open it (webcal) and as Google Calendar adds it by URL. */
export interface GuestCalendarLink {
  webcal: string;
  google: string;
}

/** When a Not sure yet guest may be asked again (sc-1363), each in the event's zone. */
export type AskAgainWhen = 'week' | 'twoWeeks' | 'weekBefore' | 'beforeClose' | 'never';

export interface GuestAskAgain {
  state: 'question' | 'will' | 'wont' | 'none';
  /** The day saved, as `YYYY-MM-DD`, while it is still to be asked. */
  on: string | null;
  /** What qualifies today by our clock, in the page's order; `never` has no day. */
  options: { key: AskAgainWhen; on: string | null }[];
  /** Reply by bounds the options, so the third is three days before answers close. */
  replyBy: boolean;
}

/** The host's line for a Not sure yet guest (sc-1363); null as without it, Not sent: too late included. */
export type HostAskAgain = { kind: 'will' | 'asked'; on: string } | { kind: 'wont' };

/** What a guest's own link opens (sc-1526): their name as the host typed it, their answer (sc-1439), and the event behind it. */
export interface GuestPageHostMessage {
  id: string;
  at: string;
  follows: string | null;
  kind: 'message' | 'answer' | 'invitation' | 'change';
  text: string;
  lines: Record<string, string[]>;
  /** The event's days when it went, which its {date} keeps; null from an API that does not say. */
  eventDays?: TokenDays | null;
}

export interface GuestPageSentMessage {
  id: string;
  at: string;
  text: string;
}

/** The hosts' own invitation card, whole (sc-203585): the largest copy of their cover. */
export interface GuestPageCard {
  url: string;
  width: number | null;
  height: number | null;
  description: string | null;
  /** The start, the end or the venue has changed since the card was made. */
  outOfDate: boolean;
}

export interface GuestPage {
  guest: {
    fullName: string;
    greetAs?: string | null;
    /** `at` is in the event's zone. */
    reply: { answer: GuestAnswer; at: string; recordedBy?: string | null } | null;
    /** The guest's own, as the hosts and the guest last left them (sc-3778). */
    needs: GuestPageNeeds;
    /** How many companions the host saved places for, named or not (sc-3779). */
    places: number;
    /** The places nobody has named, in the order a new name fills them (sc-3779), each with its needs (sc-3778). */
    unnamed: GuestPagePlace[];
    /** The named ones; the rest of `places` are unnamed. */
    companions: GuestPageCompanion[];
    /** Invited as a household (sc-5223): the named guest has a Coming / Not coming toggle of their own; false from an API without it. */
    household: boolean;
    /** The named guest's own toggle: false only for a household whose named guest isn't coming. */
    coming: boolean;
  };
  /** What the page's language is chosen from (guestLanguage, sc-3790), with the browser's own languages. */
  language: { chosen: string | null; host: string | null; organisation: string };
  event: {
    /** For its colour (meshFor) until it has a photo, as its event page has it. */
    id: string;
    name: string;
    type: string;
    /** Null for the default cover of the event's type. */
    cover: EventCover | null;
    /** The names guests read, in order (sc-6713). */
    hosts: string[];
    /** The hosts' own words, never translated; only once it is Finished (sc-6476). */
    thankYou: string | null;
    /** The organisation's display name, which Your messages' way in names (sc-3969); empty from an API without it. */
    organisation: string;
    /** With the event's own offset. */
    startsAt: string;
    endsAt?: string;
    timeZone: string;
    /** The address as the host entered it, and Google's place for it when it was picked from the suggestions (sc-141292). */
    venue: { name: string | null; address: string | null; placeId: string | null } | null;
    /** Shown as the host wrote it, with its line breaks, whether or not there is a venue (sc-24385). */
    arrivalNote: string | null;
    /** The day to answer by, in `timeZone` (sc-3780); null when answers stay open until the start. */
    replyBy?: string | null;
  };
  /** Null, or absent, unless the hosts let guests open it and the event is not called off. */
  card?: GuestPageCard | null;
  /** The day this guest's answers closed by Reply by, in the event's zone; null while they may answer (sc-3780). */
  answersClosedOn?: string | null;
  /** After Not sure yet, while answers are open (sc-1363): the question with what qualifies today, the day saved, Don't ask me again, or nothing to show. */
  askAgain?: GuestAskAgain | null;
  /** As the guest reads it (sc-3591): Paused, Called off and Finished each close answers with a notice. */
  phase: GuestPagePhase;
  /** From the start, in the event's zone. */
  started: boolean;
  /** From 00:00 on the start date until the end, both in the event's zone, by the server's clock (sc-24381). */
  onTheDay: boolean;
  /** False from the start, in the event's zone, and whenever the event is not Live. */
  answersOpen: boolean;
  /** The guest's own calendar feed for Add to calendar (sc-3627): only for Coming while the event is Live. */
  calendar: GuestCalendarLink | null;
  /** The items the hosts show to guests, by the time shown (sc-3899); none once called off. */
  programme: GuestProgrammeItem[];
  hostMessages?: GuestPageHostMessage[];
  guestMessages?: GuestPageSentMessage[];
  canWrite?: boolean;
  /** Only while the hosts share the tables and this guest is Coming with a seat (sc-4022). */
  seating: GuestSeating | null;
  /** What the guest shows at the door (sc-1301), only while they are Coming: the code, and its QR as an SVG. */
  checkInCode: { code: string; qrSvg: string } | null;
  /** The courses that ask guests anything, and each person's answers (sc-3907); no courses is no meal step. */
  meals: GuestMeals;
  /** Whether Check and send offers Send me updates on WhatsApp (sc-3950): a mobile number and no agreement in force. */
  whatsApp?: { offered: boolean };
}

/** The words of a WhatsApp agreement exactly as the guest saw them, and the language they were shown in (sc-3950). */
export interface WhatsAppShown {
  label: string;
  line: string;
  language: string;
}

/** As a guest is offered it (sc-3907): only Everyone variants, finished choices, and no costs. */
export interface MealOption {
  id: string;
  name: string;
  allergens: string[];
}

export interface MealChoice {
  id: string;
  question: string;
  pick: number;
  required: boolean;
  options: MealOption[];
}

export interface MealVariant {
  id: string;
  name: string;
  allergens: string[];
  diets: string[];
}

export interface MealDish {
  id: string;
  name: string;
  description: string | null;
  /** Null is Allergens not stated, empty is none of the 14. A dish with variants takes each variant's. */
  allergens: string[] | null;
  diets: string[];
  variants: MealVariant[];
  choices: MealChoice[];
}

export interface MealCourse {
  id: string;
  name: string;
  /** `same` is Everyone gets the same: its one dish asks its way or a choice. */
  answer: 'choose' | 'same';
  skippable: boolean;
  picksClose: { at: string; source: string; closed: boolean };
  /** Given at `chooseBy` to each person coming with no answer whom it can't harm (sc-1362). */
  default: { dish: string; variant: string | null; options: string[]; chooseBy: string } | null;
  dishes: MealDish[];
}

/** Not answered is no answer; `defaulted` is the course's default, given at its choose-by date (sc-1362). */
export type MealAnswerKind =
  'chosen' | 'chefsChoice' | 'skipped' | 'needsHost' | 'defaulted' | 'menuChanged';

/** Why a menu change asked a person again (sc-3913), and the dish they had picked. */
export interface MealChanged {
  picked: string;
  why: 'removed' | 'ways' | 'choices' | 'allergen';
  ways: number | null;
  /** On `allergen`: the added allergens this person has recorded, in Annex II order. */
  allergens: string[];
}

export interface MealAnswer {
  course: string;
  /** As served: a chosen pick holding an allergen recorded since is `needsHost`, and still names the pick. */
  answer: MealAnswerKind;
  dish: string | null;
  variant: string | null;
  options: string[];
  changed: MealChanged | null;
}

export interface GuestMeals {
  /** The guest's own id, the person their picks and answers go by; companions go by theirs. */
  you: string;
  courses: MealCourse[];
  answers: Record<string, MealAnswer[]>;
  /** By person: the courses whose default they are never given (sc-1362), each with `allergy` or the unmet diet's code. */
  excluded: Record<string, { course: string; reason: string }[]>;
}

export interface MealPick {
  person: string;
  course: string;
  answer: Exclude<MealAnswerKind, 'defaulted' | 'menuChanged'>;
  dish?: string | null;
  variant?: string | null;
  options?: string[];
}

/** A table by its name, a row by its label and the seat in it, a single seat by its name; each with its section's name. */
export type GuestSeat =
  | { kind: 'table'; name: string; section: string | null }
  | { kind: 'row'; name: string; seat: number; section: string | null }
  | { kind: 'seat'; name: string; section: string | null };

/** The guest's own place, and each companion's who sits somewhere else; never who else is at the table. */
export interface GuestSeating {
  /** Null for a household Coming without its named guest (sc-5223): its seated companions are all in `elsewhere`, never empty then. */
  seat: GuestSeat | null;
  /** A companion with no name has a null `name`. */
  elsewhere: { name: string | null; seat: GuestSeat }[];
}

function asGuestSeat(value: unknown): GuestSeat | null {
  if (value == null || typeof value !== 'object') return null;
  const one = value as Record<string, unknown>;
  const name = text(one.name);
  const section = typeof one.section === 'string' ? one.section : null;

  if (name == null) return null;
  if (one.kind === 'table' || one.kind === 'seat') return { kind: one.kind, name, section };
  if (one.kind === 'row' && typeof one.seat === 'number')
    return { kind: 'row', name, seat: one.seat, section };
  return null;
}

/** Null for a page with no seating field, or one in a shape this client does not know. */
export function asGuestSeating(value: unknown): GuestSeating | null {
  if (value == null || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const seat = asGuestSeat(raw.seat);
  const elsewhere = Array.isArray(raw.elsewhere)
    ? raw.elsewhere.map((each: unknown) => {
        if (each == null || typeof each !== 'object') return null;
        const one = each as Record<string, unknown>;
        const theirs = asGuestSeat(one.seat);

        return theirs == null ? null : { name: text(one.name), seat: theirs };
      })
    : [];

  const seated = elsewhere.filter((one) => one != null);

  if (seat == null && (raw.seat !== null || seated.length === 0)) return null;
  return { seat, elsewhere: seated };
}

/** Planned, or while the event happens its expected start rounded down to 5 minutes, with the event zone's offset. `day` is the event day it is planned on. */
export interface GuestProgrammeItem {
  title: string;
  startsAt: string;
  day: string;
  place: string | null;
}

export function asGuestProgrammeItem(value: unknown): GuestProgrammeItem | null {
  if (value == null || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const title = text(row.title);
  const startsAt = text(row.startsAt);
  const day = text(row.day);

  return title == null || startsAt == null || day == null
    ? null
    : { title, startsAt, day, place: text(row.place) };
}

export const GUEST_PAGE_PHASES = ['live', 'paused', 'calledOff', 'finished'] as const;
export type GuestPagePhase = (typeof GUEST_PAGE_PHASES)[number];

export { COMPANIONS_MAXIMUM, GUEST_NAME_MAXIMUM } from '@soirely/domain';

const REPLIES: readonly GuestReply[] = ['noReply', 'coming', 'maybe', 'notComing'];

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

const INVITATION_METHODS: readonly GuestInvitationMethod[] = [
  ...GUEST_INVITATION_HOWS,
  'soirelyMessage',
  'reply',
];

/** Undefined for a shape this client does not know, so the guest is refused rather than shown as Not yet invited. */
function asInvitation(value: unknown): GuestInvitation | null | undefined {
  if (value == null) return null;
  if (typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  const at = text(row.at);
  const how = INVITATION_METHODS.find((known) => known === row.how);
  if (at == null || how == null) return undefined;

  return { at, how, by: text(row.by) };
}

export function asGuestGroup(value: unknown): GuestGroup | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const name = text(row.name);

  return id == null || name == null ? null : { id, name };
}

/** The most guests one action on a selection takes (sc-3776), as GuestsTogetherController::MOST_AT_ONCE. */
export const GUESTS_TOGETHER_MOST = 2000;

/** What Add to group did to each selected guest (sc-3776): `already` were in it, `gone` were not on the list to move. */
export interface MovedTogether {
  group: GuestGroup;
  moved: number;
  already: number;
  gone: number;
}

/** What Remove from the list did (sc-3776): `removal` is what its one Undo and its erasure name, null when nobody was removed. `stayed` names each guest left because they or a companion arrived (sc-1454). */
export interface RemovedTogether {
  removal: string | null;
  guests: number;
  companions: number;
  gone: number;
  stayed: StayedGuest[];
}

export interface StayedGuest {
  id: string;
  fullName: string | null;
  why: 'arrived' | 'companionArrived';
}

function asStayed(value: unknown): StayedGuest | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  if (id == null || (row.why !== 'arrived' && row.why !== 'companionArrived')) return null;

  return { id, fullName: text(row.fullName), why: row.why };
}

/** The guests a 409 `guest_arrived` names (sc-1454), from its problem body. */
export function stayedOf(problem: unknown): StayedGuest[] {
  if (typeof problem !== 'object' || problem == null) return [];
  const stayed = (problem as Record<string, unknown>).stayed;

  return Array.isArray(stayed) ? stayed.map(asStayed).filter((one) => one != null) : [];
}

function whole(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** What Mark as invited did to the selected guests (sc-46880): `already` were invited before, by a mark or a reply, `gone` were not on the list to mark. */
export interface MarkedTogether {
  marked: number;
  already: number;
  gone: number;
}

export function asMarkedTogether(value: unknown): MarkedTogether | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const marked = whole(body.marked);
  const already = whole(body.already);
  const gone = whole(body.gone);

  return marked == null || already == null || gone == null ? null : { marked, already, gone };
}

export function asMovedTogether(value: unknown): MovedTogether | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const group = asGuestGroup(body.group);
  const moved = whole(body.moved);
  const already = whole(body.already);
  const gone = whole(body.gone);

  return group == null || moved == null || already == null || gone == null
    ? null
    : { group, moved, already, gone };
}

export function asRemovedTogether(value: unknown): RemovedTogether | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const removal = text(body.removal);
  const guests = whole(body.guests);
  const companions = whole(body.companions);
  const gone = whole(body.gone);

  if (guests == null || companions == null || gone == null) return null;
  if (removal == null && body.removal !== null) return null;

  return { removal, guests, companions, gone, stayed: stayedOf(body) };
}

function asCounts(value: unknown): GuestCounts | null {
  if (typeof value !== 'object' || value == null) return null;
  const counts = value as Record<string, unknown>;
  if (
    typeof counts.people !== 'number' ||
    typeof counts.guests !== 'number' ||
    typeof counts.companions !== 'number'
  ) {
    return null;
  }

  return { people: counts.people, guests: counts.guests, companions: counts.companions };
}

function asCompanion(value: unknown): Companion | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const state = COMPANION_STATES.find((known) => known === row.state);
  if (id == null || state == null || typeof row.coming !== 'boolean') return null;

  return {
    id,
    fullName: text(row.fullName),
    state,
    coming: row.coming,
    namedByGuest: row.namedByGuest === true,
    needs: asNeeds(row.needs),
    seat: asCompanionSeat(row.seat),
    meal: row.meal === true,
    arrival: asArrival(row.arrival),
    erased: row.erased === true,
  };
}

export function asArrival(value: unknown): Arrival | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const at = text(row.at);

  return at == null ? null : { at, by: text(row.by) };
}

function asCompanionSeat(value: unknown): CompanionSeat | null {
  if (typeof value !== 'object' || value == null) return null;
  const { kind, name } = value as Record<string, unknown>;
  if ((kind !== 'table' && kind !== 'row' && kind !== 'seat') || typeof name !== 'string')
    return null;
  return { kind, name };
}

export function asGuestPageCompanion(value: unknown): GuestPageCompanion | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const fullName = text(row.fullName);
  const needs = asPageNeeds(row.needs);
  if (id == null || fullName == null || typeof row.coming !== 'boolean' || needs == null)
    return null;

  return { id, fullName, coming: row.coming, namedByGuest: row.namedByGuest === true, needs };
}

export function asGuestPagePlace(value: unknown): GuestPagePlace | null {
  if (value == null || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const needs = asPageNeeds(row.needs);

  return id == null || typeof row.coming !== 'boolean' || needs == null
    ? null
    : { id, coming: row.coming, needs };
}

export function asPageNeeds(value: unknown): GuestPageNeeds | null {
  const needs = asNeeds(value);
  if (needs == null) return null;
  const { note: _note, ...shown } = needs;

  return { ...shown, changed: needs.changed ?? null };
}

function asChange(value: unknown): NeedsChange | null {
  const changed = value as Record<string, unknown> | null | undefined;
  const by = changed?.by === 'guest' || changed?.by === 'hosts' ? changed.by : null;

  return by == null || typeof changed?.at !== 'string' ? null : { by, at: changed.at };
}

function codes<T extends string>(value: unknown, known: readonly T[]): T[] {
  return Array.isArray(value) ? known.filter((code) => value.includes(code)) : [];
}

export function asNeeds(value: unknown): GuestNeeds | null {
  if (typeof value !== 'object' || value == null) return null;
  const needs = value as Record<string, unknown>;

  return {
    allergies: codes(needs.allergies, ALLERGENS),
    diet: codes(needs.diet, DIETS),
    access: codes(needs.access, ACCESS_NEEDS),
    otherAllergy: text(needs.otherAllergy),
    otherDiet: text(needs.otherDiet),
    otherAccess: text(needs.otherAccess),
    note: text(needs.note),
    changed: asChange(needs.changed),
  };
}

export function asGuest(value: unknown): Guest | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const fullName = text(row.fullName);
  const reply = REPLIES.find((known) => known === row.reply);
  if (id == null || fullName == null || reply == null || !Array.isArray(row.companions))
    return null;
  const companions = row.companions.map(asCompanion);
  if (companions.some((companion) => companion == null)) return null;
  const invitation = asInvitation(row.invitation);
  if (invitation === undefined) return null;
  const group = row.group == null ? null : asGuestGroup(row.group);
  if (row.group != null && group == null) return null;

  return {
    id,
    fullName,
    greetAs: text(row.greetAs),
    group,
    email: text(row.email),
    mobile: text(row.mobile),
    language: text(row.language),
    chosenLanguage: text(row.chosenLanguage),
    messageLanguage: text(row.messageLanguage),
    reply,
    repliedAt: reply === 'noReply' ? null : text(row.repliedAt),
    invitation,
    needs: asNeeds(row.needs),
    companions: companions as Companion[],
    repliesReopened: asReopened(row.repliesReopened),
    askAgain: reply === 'maybe' ? asHostAskAgain(row.askAgain) : null,
    replyRecorded: reply === 'noReply' ? null : asRecorded(row.replyRecorded),
    fromEmailLink: reply !== 'noReply' && row.replySource === 'emailLink',
    ...(reply !== 'noReply' && isWhatsAppReplySource(row.replySource)
      ? { whatsAppReplySource: row.replySource }
      : {}),
    walkIn: row.walkIn === true,
    arrival: asArrival(row.arrival),
    erasedAt: typeof row.erasedAt === 'string' ? row.erasedAt : null,
    invitedAsHousehold: row.invitedAsHousehold === true,
    coming: row.coming !== false,
  };
}

function asRecorded(value: unknown): GuestReplyRecorded | null {
  if (typeof value !== 'object' || value == null) return null;
  const recorded = value as Record<string, unknown>;
  const by = text(recorded.by) ?? '';
  const how = GUEST_REPLY_HOWS.find((known) => known === recorded.how);

  return how == null ? null : { by, how };
}

function asHostAskAgain(value: unknown): HostAskAgain | null {
  if (typeof value !== 'object' || value == null) return null;
  const ask = value as Record<string, unknown>;
  const on = text(ask.on);
  if (ask.kind === 'wont') return { kind: 'wont' };

  return (ask.kind === 'will' || ask.kind === 'asked') && on != null
    ? { kind: ask.kind, on }
    : null;
}

function asReopened(value: unknown): { by: string; at: string } | null {
  if (typeof value !== 'object' || value == null) return null;
  const reopened = value as Record<string, unknown>;
  const by = text(reopened.by);
  const at = text(reopened.at);

  return by == null || at == null ? null : { by, at };
}

export function asGuestList(value: unknown): GuestList | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const counts = asCounts(body.counts);
  if (!Array.isArray(body.guests) || counts == null) return null;
  const listed: unknown[] = body.groups === undefined ? [] : (body.groups as unknown[]);
  const ungrouped = body.ungrouped === undefined ? counts : asCounts(body.ungrouped);
  if (!Array.isArray(listed) || ungrouped == null) return null;
  const guests = body.guests.map(asGuest);
  if (guests.some((guest) => guest == null)) return null;
  const groups = listed.map((row: unknown) => {
    const group = asGuestGroup(row);
    const theirs = asCounts((row as { counts?: unknown } | null)?.counts);

    return group == null || theirs == null ? null : { ...group, counts: theirs };
  });
  if (groups.some((group) => group == null)) return null;

  return {
    guests: guests as Guest[],
    counts,
    groups: groups as GuestList['groups'],
    ungrouped,
  };
}

const HEADCOUNT_COUNTS = [
  'onList',
  'notYetInvited',
  'invited',
  'accepted',
  'maybe',
  'awaitingReply',
  'held',
  'declined',
  'walkIns',
  'attended',
  'expected',
] as const;

/** People (sc-99). `attended` is everyone arrived, walk-ins included; `expected` is accepted plus everyone attended who is not in it (sc-1454). `accepted` is the settled figure; an optimistic one adds maybe, awaitingReply and held, never `heldBy.hostNotComing`. */
export type HeadcountCounts = Record<(typeof HEADCOUNT_COUNTS)[number], number> & {
  heldBy: { hostNoReply: number; hostMaybe: number; hostNotComing: number };
};

export interface NeedCount {
  kind: NeedKind;
  code: string;
  people: number;
}

/** The one answer to how many are coming: read it, never count the list. Published on the `EventHeadcount` topic. */
export interface Headcount {
  counts: HeadcountCounts;
  /** `group` is null for No group; the rows add up to `counts`. */
  byGroup: { group: GuestGroup | null; counts: HeadcountCounts }[];
  /** Each code (sc-3777), allergens first: a person counts under each they have, so these rows do not add up. */
  byDietaryNeed: { addsUp: false; needs: NeedCount[] };
}

function asHeadcountCounts(value: unknown): HeadcountCounts | null {
  if (typeof value !== 'object' || value == null) return null;
  const counts = value as Record<string, unknown>;
  const heldBy = counts.heldBy as Record<string, unknown> | null | undefined;
  if (HEADCOUNT_COUNTS.some((key) => typeof counts[key] !== 'number')) return null;
  if (
    typeof heldBy !== 'object' ||
    heldBy == null ||
    typeof heldBy.hostNoReply !== 'number' ||
    typeof heldBy.hostMaybe !== 'number' ||
    typeof heldBy.hostNotComing !== 'number'
  ) {
    return null;
  }

  return counts as HeadcountCounts;
}

export function asHeadcount(value: unknown): Headcount | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const counts = asHeadcountCounts(body.counts);
  const needs = body.byDietaryNeed as Record<string, unknown> | null | undefined;
  if (
    counts == null ||
    !Array.isArray(body.byGroup) ||
    typeof needs !== 'object' ||
    needs == null
  ) {
    return null;
  }
  if (
    !Array.isArray(needs.needs) ||
    needs.needs.some((row: unknown) => {
      const need = row as { kind?: unknown; code?: unknown; people?: unknown } | null;
      return (
        (need?.kind !== 'allergen' && need?.kind !== 'diet' && need?.kind !== 'access') ||
        typeof need.code !== 'string' ||
        typeof need.people !== 'number'
      );
    })
  ) {
    return null;
  }
  const byGroup = body.byGroup.map((row: unknown) => {
    const named = (row as { group?: unknown } | null)?.group;
    const group = named === null ? null : asGuestGroup(named);
    const rowCounts = asHeadcountCounts((row as { counts?: unknown } | null)?.counts);

    return rowCounts == null || (named !== null && group == null)
      ? null
      : { group, counts: rowCounts };
  });
  if (byGroup.some((row) => row == null)) return null;

  return {
    counts,
    byGroup: byGroup as Headcount['byGroup'],
    byDietaryNeed: { addsUp: false, needs: needs.needs as Headcount['byDietaryNeed']['needs'] },
  };
}

export function asGuestDetails(value: unknown): GuestDetails | null {
  const guest = asGuest(value);
  const added = (value as { added?: unknown } | null)?.added as Record<string, unknown> | undefined;
  const at = typeof added === 'object' && added != null ? text(added.at) : null;

  if (guest == null || at == null) return null;

  const { linkReplacement } = value as { linkReplacement?: unknown };

  return {
    ...guest,
    added: { at, by: text(added?.by) },
    organisationLanguage: text((value as { organisationLanguage?: unknown }).organisationLanguage),
    ...optOutsOf((value as { optOuts?: unknown }).optOuts),
    ...whatsAppConsentOf(value as { whatsAppConsent?: unknown }),
    ...replyReceiptsOf((value as { replyReceipts?: unknown }).replyReceipts),
    ...(linkReplacement !== undefined && { linkReplacement: linkReplacementOf(linkReplacement) }),
  };
}

function linkReplacementOf(value: unknown): Exclude<GuestDetails['linkReplacement'], undefined> {
  if (typeof value !== 'object' || value == null) return null;

  const replacement = value as Record<string, unknown>;
  const at = text(replacement.at);
  const notice = LINK_REPLACEMENT_NOTICES.find((known) => known === replacement.notice);

  return at == null ? null : { at, notice: notice ?? 'unknown' };
}

function replyReceiptsOf(value: unknown): { replyReceipts?: ReplyReceipt[] } {
  if (!Array.isArray(value)) return {};

  return {
    replyReceipts: value.flatMap((one: Record<string, unknown> | null) => {
      const id = text(one?.id);
      const state = text(one?.state);

      return id == null || state == null
        ? []
        : [
            {
              id,
              state: state as DeliveryState,
              reason: text(one?.reason) as NotSentReason | null,
              code: text(one?.code),
              at: text(one?.at),
            },
          ];
    }),
  };
}

function whatsAppConsentOf(value: { whatsAppConsent?: unknown }): {
  whatsAppConsent?: WhatsAppConsent | null;
} {
  if (!('whatsAppConsent' in value)) return {};
  const said = value.whatsAppConsent as Record<string, unknown> | null;
  const at = typeof said === 'object' && said != null ? text(said.at) : null;

  if (said == null || at == null) return { whatsAppConsent: null };
  const how = said.how;

  return {
    whatsAppConsent: {
      at,
      by: said.by === 'host' ? 'host' : 'guest',
      how: WHATSAPP_CONSENT_HOWS.find((known) => known === how) ?? null,
      recordedBy: text(said.recordedBy),
    },
  };
}

function optOutsOf(value: unknown): { optOuts?: GuestOptOuts } {
  if (typeof value !== 'object' || value == null) return {};
  const said = value as Record<string, unknown>;

  return {
    optOuts: { email: text(said.email), texts: text(said.texts), whatsApp: text(said.whatsApp) },
  };
}

export type CheckInState = 'before_open' | 'open' | 'ended';

export type CheckInSeat =
  | Exclude<GuestSeat, { kind: 'table' }>
  | (Extract<GuestSeat, { kind: 'table' }> & { seat?: number | null });

export interface CheckInCompanion {
  id: string;
  fullName: string | null;
  /** Erased (sc-30193): `fullName` is the API's Erased guest; absent reads as false. */
  erased?: boolean;
  state: CompanionState;
  arrival: Arrival | null;
  /** Their own taken seat (sc-60684); null for none. */
  seat: CheckInSeat | null;
}

/** A guest on the door's list: names, replies, arrivals and their own seat, never a contact, need, group or tablemate. */
export interface CheckInGuest {
  id: string;
  fullName: string;
  /** Erased (sc-30193): `fullName` is the API's Erased guest; absent reads as false. */
  erased?: boolean;
  reply: GuestReply;
  /** When the reply was recorded, in the event's zone. */
  repliedAt: string | null;
  /** The SHA-256, in hex, of the guest's check-in code (sc-1301); null for a walk-in. */
  code: string | null;
  walkIn: boolean;
  arrival: Arrival | null;
  /** Their own taken seat (sc-60684); null for none. */
  seat: CheckInSeat | null;
  companions: CheckInCompanion[];
}

export interface CheckIn {
  state: CheckInState;
  opensAt: string;
  timeZone: string;
  /** Whether anybody on the list has a taken seat: until then the door shows no seat line, and after it a person with none reads "No seat yet" (sc-60684). */
  seated: boolean;
  count: { attended: number; expected: number };
  guests: CheckInGuest[];
}

const CHECK_IN_STATES: readonly CheckInState[] = ['before_open', 'open', 'ended'];

function asCheckInSeat(value: unknown): CheckInSeat | null {
  const place = asGuestSeat(value);
  if (place?.kind !== 'table' || typeof value !== 'object' || value == null) return place;

  const seat = 'seat' in value ? whole(value.seat) : null;
  return seat == null || seat === 0 ? place : { ...place, seat };
}

function asCheckInCompanion(value: unknown): CheckInCompanion | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const state = COMPANION_STATES.find((known) => known === row.state);

  return id == null || state == null
    ? null
    : {
        id,
        fullName: text(row.fullName),
        erased: row.erased === true,
        state,
        arrival: asArrival(row.arrival),
        seat: asCheckInSeat(row.seat),
      };
}

function asCheckInGuest(value: unknown): CheckInGuest | null {
  if (typeof value !== 'object' || value == null) return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  const fullName = text(row.fullName);
  const reply = REPLIES.find((known) => known === row.reply);
  if (id == null || fullName == null || reply == null || !Array.isArray(row.companions))
    return null;
  const companions = row.companions.map(asCheckInCompanion);
  if (companions.some((one) => one == null)) return null;

  return {
    id,
    fullName,
    erased: row.erased === true,
    reply,
    repliedAt: text(row.repliedAt),
    code: text(row.code),
    walkIn: row.walkIn === true,
    arrival: asArrival(row.arrival),
    seat: asCheckInSeat(row.seat),
    companions: companions as CheckInCompanion[],
  };
}

export function asCheckIn(value: unknown): CheckIn | null {
  if (typeof value !== 'object' || value == null) return null;
  const body = value as Record<string, unknown>;
  const door = body.checkIn as Record<string, unknown> | null | undefined;
  const count = body.count as Record<string, unknown> | null | undefined;
  if (typeof door !== 'object' || door == null || typeof count !== 'object' || count == null)
    return null;
  const state = CHECK_IN_STATES.find((known) => known === door.state);
  const opensAt = text(door.opensAt);
  const timeZone = text(door.timeZone);
  const attended = whole(count.attended);
  const expected = whole(count.expected);
  if (state == null || opensAt == null || timeZone == null || attended == null || expected == null)
    return null;
  if (!Array.isArray(body.guests)) return null;
  const guests = body.guests.map(asCheckInGuest);
  if (guests.some((one) => one == null)) return null;

  return {
    state,
    opensAt,
    timeZone,
    seated: body.seated === true,
    count: { attended, expected },
    guests: guests as CheckInGuest[],
  };
}
