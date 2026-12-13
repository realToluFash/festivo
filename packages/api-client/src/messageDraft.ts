import { type Who, QUICKS, asCondition } from '@soirely/domain';

import {
  type AssistantAnswer,
  type MessageProposal,
  type ProposalOutcome,
  asMessageProposal,
} from './assistantChat.ts';
import type { ShownCondition } from './guestMessages.ts';

export type DraftChip = 'reminder' | 'thanks';

export type CardAt = 'card' | 'discarded' | 'kept' | 'opened' | 'replaced';

export interface Composed {
  who: Who;
  subject: string;
  message: string;
}

export interface MessageCard {
  interactionId: string;
  callId: string;
  proposal: MessageProposal;
  at: CardAt;
  /** Undo was offered once New message held the draft; after that, a change to New message ends it for good. */
  armed: boolean;
  used: Composed | null;
  recorded: ProposalOutcome | null;
}

export interface ChipsIn {
  manage: boolean;
  draftingOn: boolean;
  closed: boolean;
  today: string;
  firstDay: string;
  lastDay: string;
  notReplied: number;
}

export function dayIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(at);
}

/** The event's first and last days where it happens; an end at midnight does not touch the new date (sc-98). */
export function firstAndLastDay(event: { startsAt: string; endsAt: string; timeZone: string }): {
  firstDay: string;
  lastDay: string;
} {
  const firstDay = dayIn(new Date(event.startsAt), event.timeZone);
  const lastDay = dayIn(new Date(Date.parse(event.endsAt) - 1), event.timeZone);

  return { firstDay, lastDay: lastDay < firstDay ? firstDay : lastDay };
}

/** A reminder before the first day while anyone has not replied; a thank-you from the last day on. */
export function draftChips(said: ChipsIn): DraftChip[] {
  if (!said.manage || !said.draftingOn || said.closed) return [];
  if (said.today < said.firstDay && said.notReplied >= 1) return ['reminder'];
  if (said.today >= said.lastDay) return ['thanks'];

  return [];
}

/** The composer's To for the server's conditions: none is All guests, a quick pick by itself is that pick, else Guests who…. */
export function whoOf(conditions: readonly ShownCondition[]): Who {
  if (conditions.length === 0) return { kind: 'all' };
  const read = conditions.map(asCondition);
  const only = read.length === 1 ? read[0]?.type : undefined;
  const quick = QUICKS.find((one) => one === only);

  return { kind: 'conditions', conditions: read, pick: quick ?? 'who' };
}

export function composedOf(proposal: MessageProposal): Composed | null {
  if (proposal.kind !== 'draft') return null;
  const { conditions, subject, message } = proposal.draft;

  return { who: whoOf(conditions), subject, message };
}

/** Anything the person has put in New message: a To other than All guests, a Subject or a Message. */
export function typedIn(held: Composed | null): boolean {
  if (held == null) return false;

  return held.who.kind !== 'all' || held.subject.trim() !== '' || held.message.trim() !== '';
}

export function sameWords(a: Composed, b: Composed): boolean {
  return (
    JSON.stringify([a.who, a.subject, a.message]) === JSON.stringify([b.who, b.subject, b.message])
  );
}

export function messageCardOf(
  answer: Pick<AssistantAnswer, 'interactionId'>,
  callId: string,
  result: unknown,
): MessageCard {
  return {
    interactionId: answer.interactionId,
    callId,
    proposal: asMessageProposal(result),
    at: 'card',
    armed: false,
    used: null,
    recorded: null,
  };
}

/** Undo holds until New message is next changed or left, and once it has lapsed it stays lapsed. */
export function undoStep(card: MessageCard, held: Composed | null): MessageCard {
  if (card.at !== 'replaced' || card.used == null) return card;
  const holds = held != null && sameWords(held, card.used);

  if (holds && !card.armed) return { ...card, armed: true };
  if (!holds && card.armed) return { ...card, at: 'opened', armed: false, used: null };

  return card;
}

export function outcomeOf(at: CardAt): ProposalOutcome | null {
  if (at === 'opened' || at === 'replaced') return 'accepted';
  if (at === 'discarded' || at === 'kept') return 'discarded';

  return null;
}
