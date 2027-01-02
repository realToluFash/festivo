import type {
  GuestMessageChannel,
  GuestMessageCheck,
  GuestMessageDelivery,
  GuestMessageSent,
} from './guestMessages.ts';

/** A channel a guest's words arrive on; `page` is their own page (sc-3978). */
export type InboundChannel = GuestMessageChannel | 'page';

/** Where a conversation sits in Messages (sc-3976). */
export type ConversationSection = 'sending' | 'needsYou' | 'scheduled' | 'done';

export interface ConversationDone {
  by: string;
  at: string;
}

interface ConversationRowBase {
  key: string;
  at: string;
  section: ConversationSection;
  done: ConversationDone | null;
}

export interface GuestConversationRow extends ConversationRowBase {
  kind: 'guest';
  guestId: string;
  name: string | null;
  /** Left out without guests.manage. */
  address?: string | null;
  channel: InboundChannel | null;
  firstLine: string;
  tap?: WhatsAppTap;
  tag: null;
}

export interface SenderConversationRow extends ConversationRowBase {
  kind: 'sender';
  senderId: string;
  address?: string;
  channel: InboundChannel;
  firstLine: string;
  tag: 'notMatched';
}

/** A message to many: its own row is the messages list's, by `messageId`. */
export interface MessageConversationRow extends ConversationRowBase {
  kind: 'message';
  messageId: string;
  tag: 'notReached' | 'cancelled' | null;
  notReached: number | null;
}

export type ConversationRow = GuestConversationRow | SenderConversationRow | MessageConversationRow;

export interface ConversationCounts {
  waiting: number;
  notMatched: number;
}

export interface ConversationList extends ConversationCounts {
  conversations: ConversationRow[];
}

export interface TheirWords {
  id: string;
  type: 'theirs';
  kind: 'message' | 'stopped' | 'started';
  channel: InboundChannel;
  from?: string;
  text: string;
  attachmentsDropped: number;
  at: string;
}

export interface HostsAnswer {
  notice?: 'message' | 'invitation' | 'change';
  id: string;
  type: 'answer';
  text: string;
  sentBy: string;
  at: string;
  deliveries: GuestMessageDelivery[];
  pageSeenAt?: string | null;
}

export interface WhatsAppTap {
  answer: 'notComing' | 'maybe';
  recorded: boolean;
}

export interface WhatsAppTapItem extends WhatsAppTap {
  id: string;
  type: 'whatsappTap';
  at: string;
  text: string;
  language: string | null;
  receipt: GuestMessageDelivery | null;
  stoppedAt?: string | null;
}

export type ConversationItem = TheirWords | HostsAnswer | WhatsAppTapItem;

/** A sender on a guest's conversation that Soirely did not match by their own address or number alone: matched by hand, or writing from one several guests hold. */
export interface ConversationSender {
  senderId: string;
  channel: Exclude<InboundChannel, 'page'>;
  matched: 'byHand' | 'shared';
  sharedBy: number;
  address?: string;
}

export interface PageWritingStop {
  at: string;
  by: string;
  byYou: boolean;
}

export interface Conversation {
  pageWritingStop?: PageWritingStop | null;
  key: string;
  kind: 'guest' | 'sender';
  guestId?: string;
  senderId?: string;
  name?: string | null;
  language?: string;
  address?: string | null;
  triage?: 'markDone' | 'markWaiting' | null;
  items: ConversationItem[];
  senders?: ConversationSender[];
  noticeChannels: GuestMessageChannel[];
  done: ConversationDone | null;
}

/** The send check for an answer's notice, with the channels it was worked out on and the conversation's own. */
export interface AnswerCheck extends GuestMessageCheck {
  whatsAppSessionOpen?: boolean;
  smsNotice?: { parts: number; unicode: boolean } | null;
  smsStopAt?: string | null;
  channels: GuestMessageChannel[];
  ownChannels: GuestMessageChannel[];
}

export type AnswerSent = Pick<GuestMessageSent, 'id' | 'queued' | 'notSent' | 'held'>;
