import type { GuestMessageState } from '@soirely/domain';
import type { GuestInvitationMethod } from './guests.ts';
import { ApiError } from './problem.ts';

export function followUpRefusalOf(error: unknown): string | undefined {
  if (
    error instanceof ApiError &&
    error.status === 409 &&
    error.problem.reason === 'no_follow_up_recipients'
  ) {
    return error.problem.detail ?? error.problem.title;
  }
  return undefined;
}

/** A host's messages to an event's guests (sc-3942), as the API answers them. */
export type GuestMessageAudience = 'all' | 'chosen' | 'conditions';

/** Who gets it's conditions (sc-3957), combined with AND; `groupId` null is No group. */
export type GuestCondition =
  | {
      type:
        | 'replied'
        | 'notReplied'
        | 'coming'
        | 'notComing'
        | 'notSure'
        | 'invited'
        | 'notInvited'
        | 'hasEmail'
        | 'hasMobile';
    }
  | { type: 'inGroup'; groupId: string | null };

/** A condition as the API reads it back: an `inGroup` one names its group as it is now, and says when it was deleted. */
export type ShownCondition =
  | Exclude<GuestCondition, { type: 'inGroup' }>
  | { type: 'inGroup'; groupId: string | null; group: { name: string; deleted: boolean } | null };

/** The live count and See who: each guest with the ways Soirely can tell them. */
export interface AudienceMatch {
  count: number;
  conditions: ShownCondition[];
  guests: { id: string; name: string; email: boolean; mobile: boolean }[];
}

export interface SavedAudience {
  id: string;
  name: string;
  conditions: ShownCondition[];
}

/** Saved audiences A to Z, and the event's groups A to Z for Is in group. */
export interface AudienceBook {
  audiences: SavedAudience[];
  groups: { id: string; name: string }[];
}

/** Why email can't tell a guest; `provider_blocked` and `failed` only ever end a delivery, never flag a guest. */
export type NotSentReason =
  | 'no_address'
  | 'bouncing'
  | 'complained'
  | 'unsubscribed'
  | 'opted_out'
  | 'no_whatsapp_consent'
  | 'whatsapp_notice_unavailable'
  | 'us_number'
  | 'provider_blocked'
  | 'failed'
  | 'too_late'
  | 'stopped_after_24h'
  | 'messages_stopped'
  | 'sms_destination_unavailable'
  | 'no_country_price'
  | 'no_credits'
  | SmsFailureReason;

/** Why a text failed, in the keys the API gives for a provider's code (sc-3946). */
export type SmsFailureReason =
  | 'number_not_in_use'
  | 'number_cannot_receive_texts'
  | 'phone_off'
  | 'blocked_by_network'
  | 'no_reason_given';

export type DeliveryState =
  'queued' | 'sent' | 'delivered' | 'read' | 'reported_as_spam' | 'bounced' | 'not_sent';

export interface ChangeMessageAudience {
  kind: ChangeKind | null;
  name: string | null;
  mixed: boolean;
  gone?: true;
}

export interface GuestMessageSummary {
  changeAudience?: ChangeMessageAudience;
  /** A change's banner items, in the order it reads (sc-4330); null on any other message. */
  changes?: ChangeKind[] | null;
  id: string;
  subject: string | null;
  firstLine: string;
  audience: GuestMessageAudience;
  /** The message's own copy of its conditions, when `audience` is `conditions`. */
  conditions: ShownCondition[] | null;
  /** The ways it went, email first; empty when nothing was ticked. */
  channels: GuestMessageChannel[];
  sentBy: string;
  sentAt: string;
  reached: number;
  sending: boolean;
  /** The conversation's first message, on a follow-up; null on the first itself. */
  follows: string | null;
  /** Where it stands (sc-3963): in its ten seconds, Scheduled for Later, or ended without going. */
  state: GuestMessageState;
  /** Whether a sent message had recipients and none are still on the guest list. */
  noRecipientsLeft?: boolean;
  goes: 'now' | 'countdown' | 'later';
  goesAt: string | null;
  sendsAt: string | null;
  /** When Soirely first heard a page show its countdown; null until then (sc-134137). */
  countdownShownAt: string | null;
  wentAt: string | null;
  /** The checked count in its ten seconds, current matches while scheduled, and the original audience once sent. List rows include it only for sent changes. */
  people: number | null;
  paused: boolean;
  /** How long after its time a Later message waits for its event before it is Not sent: too late. */
  tooLateAfterHours: number;
  cancelledBy: string | null;
  reason: 'event_finished' | 'messages_stopped' | null;
  endedAt: string | null;
  version: number;
  /** Soirely's invitation, whose conversation is named Invitation (sc-3971), or the hosts' own message. */
  kind: GuestMessageKind;
}

export type { GuestMessageState } from '@soirely/domain';

export interface GuestMessageRow extends GuestMessageSummary {
  /** The guests it went to, each once however many ways. */
  deliveries: number;
  /** The Idempotency-Key it was sent with, on the reader's own sends (sc-203546). */
  attempt?: string;
}

/** What became of a send whose answer was lost (sc-203546): `refused` means it was never accepted and no longer can be; `unknown`, no message found included, that it still might. */
export type GuestMessageAttempt =
  { state: 'accepted'; message: GuestMessageDetails } | { state: 'refused' } | { state: 'unknown' };

export interface GuestMessageDelivery {
  recovery?: boolean;
  guestId: string;
  name: string | null;
  channel: 'email' | 'sms' | 'whatsapp';
  state: DeliveryState;
  reason: NotSentReason | null;
  country?: string | null;
  lackedPhone?: boolean;
  lacksEmail?: boolean;
  /** Why a queued text or WhatsApp message waits: its credits do not cover it yet (sc-3946). On one too late, that it waited for credits (sc-4329). */
  held?: 'credits' | null;
  /** A queued text or WhatsApp message the credits cover, waiting for 09:00 the guest's time (sc-112821). */
  waitsForMorning?: boolean;
  /** The receiving server's enhanced status code on a bounce or a complaint, "5.1.1" say. */
  code: string | null;
  at: string | null;
  /** Only for a member with guests.manage; null when the guest had none. */
  address?: string | null;
}

export interface GuestMessageDetails extends GuestMessageSummary {
  /** Of `channels`, those a sent message says it told people by: one whose notices waited for credits only once one of the first send's was handed over (sc-203693). */
  toldBy?: GuestMessageChannel[];
  /** Recipients still on the guest list for the conversation's sent first message. */
  followUpRecipients?: number | null;
  message: string;
  changePreview?: {
    title: string;
    openYourPage: string;
    items: (Omit<UntoldChange, 'guests'> & { guests: number | null })[];
    guests: number;
  };
  /** The guests it was written to, when `audience` is `chosen`; kept from the moment it was written, so a Scheduled message has them before it goes. */
  guestIds: string[];
  deliveries: GuestMessageDelivery[];
  /** The guests it went to with no channel, so no delivery: On their page only on Who it reached (sc-3966), by name. */
  untold?: { guestId: string; name: string | null }[];
  /** The guests the hosts marked as told about it, by guest id: who marked them and when (sc-3966). */
  told: Record<string, { by: string; at: string }>;
  pageSeen?: Record<string, string>;
  /** The guests Try SMS instead is offered to (sc-3966); none for a member without messages.manage. */
  textable: string[];
  /** The guests Tell on WhatsApp is offered to (sc-115363): not reached, with a mobile number that takes texts; none without both guests.manage and messages.manage. */
  whatsAppable?: string[];
  /** Not reached, with a mobile number that stopped texts (sc-3946), but for a text this message had refused for it, whose SMS line says so: their row reads Stopped texts (sc-115363); none without guests.manage. */
  textsStopped?: string[];
  /** Updated · not sent yet (sc-3966): by guest id, each address changed or added since the message's last delivery to them on that channel. */
  updated: Record<string, ('emailChanged' | 'emailAdded' | 'phoneAdded')[]>;
}

/** Resend to the {n} not reached's check (sc-3966): the send check, with who it left out and how many it includes whose delivery was not confirmed. */
export interface ResendCheck extends GuestMessageCheck {
  /** The people the resend is for, whether or not a ticked channel tells them: the {n} of None of the {n} can be told yet. */
  of: number;
  leftOutInProgress: number;
  leftOutHeld: number;
  notConfirmed: number;
}

/** Tell on WhatsApp (sc-115363): by guest id, their mobile number and the text Try SMS instead would send them, with their own link. */
export type GuestMessageWhatsApp = Record<string, { mobile: string; text: string }>;

/** Try SMS instead's check (sc-3966): the guest's text counted and priced, even when it waits for credits. */
export interface TrySmsCheck extends GuestMessageCheck {
  smsCredits: number;
  sms: { parts: number; unicode: boolean; characters: number } | null;
}

/** What a host ticks under Let them know by (sc-3946, WhatsApp sc-110578). */
export type GuestMessageChannel = 'email' | 'sms' | 'whatsapp';

/** An automatic send in Messages: a sent record, not a conversation. Reminders to answer's `id` is its day in the event's time zone (sc-3974); Before you come's is `before-you-come`, one send for the event (sc-4329). */
export interface AutomaticSendRow {
  id: string;
  name: 'reminders' | 'beforeYouCome';
  /** The channels it went by, email first (sc-112821). */
  channels: GuestMessageChannel[];
  sentAt: string;
  reached: number;
  /** Everyone in its audience, the guests it could not reach included. */
  deliveries: number;
  sending: boolean;
}

export interface AutomaticSendDetails extends Omit<AutomaticSendRow, 'deliveries'> {
  deliveries: GuestMessageDelivery[];
  /** Before you come's guests it reached by nothing for want of an email address (sc-4329). */
  noEmail?: number;
  /** Those guests, who have a mobile number: Who it reached's No email address group (sc-159881). */
  noEmailGuests?: string[];
  recoveryGuests?: string[];
  told?: GuestMessageDetails['told'];
  textable?: string[];
  updated?: GuestMessageDetails['updated'];
}

/** All messages: the host's own, and each day's automatic send beside them. */
export interface GuestMessageList {
  messages: GuestMessageRow[];
  automatic: AutomaticSendRow[];
}

export interface GuestMessageCheck {
  people: number;
  toldByEmail: number;
  /** Guests no ticked channel reaches, each with why per ticked channel; `reason` is the first of them. A resend check with nothing ticked lists everyone it is for, with no reason. */
  cantBeTold: {
    guestId: string;
    name: string;
    reason: NotSentReason | null;
    reasons: { channel: GuestMessageChannel; reason: NotSentReason; country?: string | null }[];
    /** SMS is not ticked and a text would have reached them (sc-3954). */
    smsOff: boolean;
  }[];
  /** Texts Soirely can send, and the guests it can't text with why; 0 and none when SMS is not ticked. */
  toldByTexts: number;
  cantBeToldByTexts: {
    guestId: string;
    name: string;
    reason: NotSentReason;
    country?: string | null;
  }[];
  /** How many of the texts wait for 09:00 their time. */
  textsWaiting: number;
  textsHeld: number;
  /** As the texts' figures, for WhatsApp: 0 and none when it is not ticked. */
  toldByWhatsApp: number;
  /** With SMS and WhatsApp both ticked, the people WhatsApp tells whom a text would have told too: left out of `toldByTexts` and the credits. */
  insteadOfTexts: number;
  cantBeToldByWhatsApp: { guestId: string; name: string; reason: NotSentReason }[];
  whatsAppWaiting: number;
  whatsAppHeld: number;
  /** The people a text or a WhatsApp message waits for at 09:00, each counted once. */
  peopleWaiting: number;
  credits: { used: number; after: number } | null;
  /** An invitation's only, while Reminders to answer go by SMS: what they would then take for the guests it texts, if none of them answers (sc-5937); 0 with the reminders off or no reminder left to send, null otherwise. */
  reminders?: number | null;
  /** An invitation's Also send Reminders to answer by SMS while that is off (sc-163997): what ticking it would add, and how many of those guests have no email address; null for no checkbox. */
  remindersTexts?: { credits: number; noEmail: number } | null;
  /** An invitation's Reminders to answer by WhatsApp (sc-181859), when it goes by WhatsApp to someone: what they would take, with this send's guests and those already due one; `noEmail` the guests who would miss them while it is off; `on` once it is on, when the figure shows alone. Null for neither. */
  remindersWhatsApp?: { credits: number; noEmail: number; on: boolean } | null;
  /** The prices this check was worked out at, sealed (sc-148721): given back on Send, so no text is held above them. */
  rates?: string | null;
  /** An invitation's guests already invited, A to Z, each with how and when (sc-3971). */
  alreadyInvited?: AlreadyInvited[];
  /** Whether the check offers Leave them out and Send again: only when leaving them out still leaves somebody. */
  alreadyInvitedChoice?: boolean;
}

/** One guest of an invitation's audience who already has theirs: `how` is how they were marked invited, or `reply` when they answered first; `at` in the event's time zone. */
export interface AlreadyInvited {
  guestId: string;
  name: string;
  how: GuestInvitationMethod | null;
  by: string | null;
  at: string | null;
}

/** What a guest message is: the hosts' own words, Soirely's invitation with the hosts' optional note (sc-3971), or Soirely's prepared change with the same note (sc-4330). */
export type GuestMessageKind = 'message' | 'invitation' | 'change';

/** One item of Guests have not been told yet (sc-4330), in the order a change message reads. */
export type ChangeKind =
  | 'date'
  | 'startTime'
  | 'venue'
  | 'venueAdded'
  | 'venueGone'
  | 'venueAddressAdded'
  | 'paused'
  | 'resumed'
  | 'calledOff'
  | 'endedEarly'
  | 'tables'
  | 'menu'
  | 'link';

export type ChangeNoticeScope =
  | { kind: Exclude<ChangeKind, 'menu' | 'link'> }
  | { kind: 'menu'; noticeId: string }
  | { kind: 'link'; guestId: string };

/** `line` is the item's prepared line as its first guest reads it, in the reader's language. */
export interface UntoldChange {
  kind: ChangeKind;
  guests: number;
  line: string;
  name?: string;
}

export interface UntoldChanges {
  items: UntoldChange[];
  /** Every guest one item or more goes to, each counted once. */
  guests: number;
  /** The one guest's name, when it goes to one. */
  name: string | null;
}

/** Tell {n} guests?'s figures, or `allTold` when another press or another host already told them. */
export type ChangeNoticeCheck =
  | { allTold: true }
  | (GuestMessageCheck & UntoldChanges & { allTold: false; emailAddsAddress?: boolean });

export type ChangeNoticeSent = { allTold: true } | (GuestMessageSent & { allTold: false });

/** One guest in Choose guests: `email` only for a member with guests.manage. */
export interface PickableGuest {
  id: string;
  name: string;
  flag: 'no_address' | 'bouncing' | 'complained' | 'unsubscribed' | null;
  email?: string | null;
  /** The language Soirely's words reach them in (sc-3790). */
  language: string;
}

/** Which step of sc-3790's rule gave a guest's language. */
export type LanguageFrom = 'chose' | 'host' | 'organisation';

export interface WhatsAppInvitationAnswers {
  yes: string;
  no: string;
  maybe: string;
}

/** As one guest will see it (sc-3960): who they are greeted as, their language and why, and each channel's notice. */
export interface GuestMessagePreview {
  guest: {
    id: string;
    name: string;
    greetAs: string | null;
    language: string;
    languageFrom: LanguageFrom;
  };
  notices: (
    | { channel: 'email'; subject: string; text: string; from?: string }
    | {
        channel: 'sms';
        subject: null;
        text: string;
        parts: number;
        unicode: boolean;
        characters: number;
        firstText: boolean;
      }
    | {
        channel: 'whatsapp';
        subject: null;
        text: string;
        button: string;
        answers?: WhatsAppInvitationAnswers;
      }
  )[];
}

export interface GuestMessageInput {
  audience: GuestMessageAudience;
  guestIds?: string[];
  conditions?: GuestCondition[];
  subject?: string | null;
  message: string;
  follows?: string | null;
  /** Left out, it goes at once; `countdown` waits ten seconds, `later` until `at` (sc-3963). */
  goes?: 'now' | 'countdown' | 'later';
  at?: string | null;
  /** What is ticked under Let them know by; none is allowed and tells nobody. Left out, it is email. */
  channels?: GuestMessageChannel[];
  /** Send without (sc-114844): ticked paid channels left out, whose people are told on no other instead. */
  without?: GuestMessageChannel[];
  /** The check's own `rates`, as it gave them. */
  rates?: string | null;
  /** An invitation goes by email and SMS only, never later, with `note` in place of `message` (sc-3971). */
  kind?: GuestMessageKind;
  /** An invitation that goes to the guests already invited too: Send again, not Leave them out. */
  again?: boolean;
  note?: string | null;
  /** An invitation's Also send Reminders to answer by SMS, ticked: turns them on once it goes (sc-163997). */
  remindersBySms?: boolean;
  /** An invitation's Also send Reminders to answer by WhatsApp, ticked: turns them on once it goes (sc-181859). */
  remindersByWhatsApp?: boolean;
}

export interface GuestMessageSent {
  id: string;
  goesAt: string | null;
  /** On a send's answer: the time its bubble shows, the same the conversation's read gives it (sc-171771). */
  sentAt?: string;
  queued: { email?: number; sms?: number; whatsapp?: number };
  notSent: { email?: number; sms?: number; whatsapp?: number };
  /** What waits for credits, and the guests it waits for, each counted once (sc-3932). */
  held?: { sms: number; whatsapp: number; guests: number };
  /** A message in its ten seconds as a read of it gives it, so its countdown shows from this answer (sc-134137). */
  message?: GuestMessageDetails;
}

/** One row of Waiting for credits (sc-3932): a host's message by its id, an automatic send by its name, or the text before a cue by the cue's title, for the cue's owner and with no guest (sc-201663). */
export interface HeldMessage {
  id: string;
  guestId: string | null;
  guestName: string | null;
  channel: 'sms' | 'whatsapp';
  messageId: string | null;
  automatic: string | null;
  cue: string | null;
}

/** Edit on a Scheduled message: refused with 412 and `changedBy` after a colleague's save, 409 and `state` once it has ended. */
export interface GuestMessageEdit {
  subject: string | null;
  message: string;
  at?: string | null;
}

/** What a message is called where it has no Subject: its first line. */
export function guestMessageTitle(
  message: Pick<GuestMessageSummary, 'subject' | 'firstLine'>,
): string {
  const subject = message.subject?.trim() ?? '';

  return subject === '' ? message.firstLine : subject;
}

/** One row of the Automatic messages card (sc-3974); `next` and `waiting` only while it is on. */
export interface AutomaticMessageRow {
  key: 'reminders';
  on: boolean;
  /** Published and not unavailable: the switch can be pressed by someone with messages.manage. */
  available: boolean;
  /** No reply-by date, no picks close, and the 14-days ask already passed. */
  unavailable: boolean;
  noReplyBy: boolean;
  /** The send time, "10:00", in the event's time zone. */
  time: string;
  /** The first day still ahead, Y-m-d in the event's time zone, with how many it would go to as things stand. */
  next: { date: string; count: number } | null;
  /** Every send waiting, which the off confirm counts. */
  waiting: number;
  /** Its second switch, Also by SMS (sc-163997). */
  texts: boolean;
  /** The figure beside Also by SMS: on, what its texts still to go take (sc-5937); off, what switching it on would add; null for none to show. */
  textsCredits?: number | null;
  /** Its third switch, Also by WhatsApp (sc-181859). */
  whatsApp?: boolean;
  /** The figure beside Also by WhatsApp: on, what its messages still to go take; off, what switching it on would add; 0 for none to show. */
  whatsAppCredits?: number;
  /** With the main switch off, each day saved asks (sc-1363) are still due, Y-m-d in the event's time zone, with how many guests. */
  savedAsks?: { date: string; count: number }[];
}

/** Before you come's row (sc-4329): `next` while the day's send waits, `sent` once it has gone; `texts` is its second switch, Also by SMS and WhatsApp. */
export interface BeforeYouComeRow {
  key: 'beforeYouCome';
  on: boolean;
  /** Published: both switches can be pressed by someone with messages.manage. */
  available: boolean;
  texts: boolean;
  time: string;
  next: { date: string; count: number } | null;
  /** The day it went, Y-m-d in the event's time zone, and every guest it has reached since. */
  sent: { date: string; count: number } | null;
  /** The Coming guests it can reach and has not yet sent to, which the off confirm counts. */
  waiting: number;
  /** The figure beside its second switch (sc-5937): on, what its texts take; off, what switching them on would add, or after the day's send what texting the guests it missed would take; null for none to show. */
  textsCredits?: number | null;
}

/** A scheduled automatic send the free credits cannot cover, warned about once (sc-163882). */
export interface CreditsWarning {
  id: string;
  message: 'reminders' | 'beforeYouCome';
  /** When the send goes, ISO 8601. */
  sendsAt: string;
  timeZone: string;
  /** That one send's credits: not the message's other sends, nor the sends before it. */
  credits: number;
}

export interface AutomaticMessages {
  published: boolean;
  rows: (AutomaticMessageRow | BeforeYouComeRow)[];
  /** In the order the sends go. */
  creditsWarnings?: CreditsWarning[];
}
