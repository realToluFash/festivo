import type { ChannelKey } from './MessagesWords.ts';
import type { Draft } from './MessagesModel.ts';

/** sc-203546: a New message whose Send reached Soirely, or may have, and whose answer the app never got. */
export const UNSURE_SEND_STATES = [
  'sendUnsure',
  'sendUnsureStill',
  'sendUnsureSent',
  'sendUnsureNobody',
  'sendUnsureRefused',
  'sendUnsureNoAccess',
  'sendUnsureEmailOnly',
] as const;

export type UnsureSendState = (typeof UNSURE_SEND_STATES)[number];

/** What the demo's next Check status finds of the original attempt; `nothing` leaves it unconfirmed. */
export type SendFinds = 'countdown' | 'sent' | 'nobody' | 'nothing' | 'refused' | 'noAccess';

export interface UnsureSend {
  finds: SendFinds;
  lookIn?: number;
  tries: number;
}

export const LOOK_SECONDS = 2;
export const FOUND_AT_SECONDS = 6;

export const UNSURE_SEND_WORDS = {
  status: 'We cannot yet confirm whether the message was sent.',
  before: 'Check its status before you send it again.',
  still: 'We still cannot confirm whether the message was sent.',
  again: 'Check again in a moment.',
  check: 'Check status',
  checking: 'Checking status…',
} as const;

export const UNSURE_SEND_BOARDS: Record<UnsureSendState, readonly [string, string]> = {
  sendUnsure: [
    'the check, the answer to Send lost, still counting',
    'Send waits, then We cannot yet confirm…; Check status finds Sending in 6…, with Cancel',
  ],
  sendUnsureStill: [
    'the check, send unconfirmed, nothing found',
    'Check status cannot tell and is offered again; the second finds it sent',
  ],
  sendUnsureSent: [
    'the check, send unconfirmed, then it went',
    'Check status opens the sent message, with Who it reached',
  ],
  sendUnsureNobody: [
    'the check, send unconfirmed, then nobody matched',
    'Check status opens what Soirely recorded: no guest matched, so it sent nothing',
  ],
  sendUnsureRefused: [
    'the check, send unconfirmed, then never accepted',
    'Not sent. Try again in a moment.; Send, Later… and Change it are back, the message kept',
  ],
  sendUnsureNoAccess: [
    'the check, send unconfirmed, access gone',
    'Check status opens You do not have access to this, with nothing of the message',
  ],
  sendUnsureEmailOnly: [
    'the check at 0 credits, the answer to Send by email only lost',
    'Press Send by email only; the three ticks stay, and Check status finds it going by Email',
  ],
};

const OPENS: Record<UnsureSendState, { opens: 'check' | 'waiting' | 'unsure'; finds: SendFinds }> =
  {
    sendUnsure: { opens: 'waiting', finds: 'countdown' },
    sendUnsureStill: { opens: 'unsure', finds: 'nothing' },
    sendUnsureSent: { opens: 'unsure', finds: 'sent' },
    sendUnsureNobody: { opens: 'unsure', finds: 'nobody' },
    sendUnsureRefused: { opens: 'unsure', finds: 'refused' },
    sendUnsureNoAccess: { opens: 'unsure', finds: 'noAccess' },
    sendUnsureEmailOnly: { opens: 'check', finds: 'countdown' },
  };

export function isUnsureSendState(state: string | null): state is UnsureSendState {
  return state != null && (UNSURE_SEND_STATES as readonly string[]).includes(state);
}

export function unsureSendDraft(state: UnsureSendState, check: Draft, answerIn: number): Draft {
  const { opens, finds } = OPENS[state];
  if (opens === 'unsure') return { ...check, unsure: { finds, tries: 0 } };

  return {
    ...check,
    loses: finds,
    ...(opens === 'waiting' ? { going: 'waiting' as const, answerIn } : {}),
  };
}

export function sendUnsure(draft: Draft): boolean {
  return draft.step === 'check' && draft.unsure != null;
}

export function looking(draft: Draft): boolean {
  return sendUnsure(draft) && draft.unsure?.lookIn != null;
}

/** The line in the check; an unconfirmed send claims neither that it went nor that it did not. */
export function unsureLine(unsure: UnsureSend): string {
  if (unsure.lookIn != null) return UNSURE_SEND_WORDS.checking;

  return unsure.tries > 0 ? UNSURE_SEND_WORDS.still : UNSURE_SEND_WORDS.status;
}

export function unsureNext(unsure: UnsureSend): string | null {
  if (unsure.lookIn != null) return null;

  return unsure.tries > 0 ? UNSURE_SEND_WORDS.again : UNSURE_SEND_WORDS.before;
}

/** Soirely's answer to Send never came: the check stays as pressed, with the original attempt to look up. */
export function answerLost(draft: Draft, finds: SendFinds): Draft {
  const { loses: _loses, ...rest } = draft;

  return { ...rest, unsure: { finds, tries: 0 } };
}

/** Check status; a press while one is running starts no other. */
export function lookedUp(draft: Draft): Draft {
  return draft.unsure == null || looking(draft)
    ? draft
    : { ...draft, unsure: { ...draft.unsure, lookIn: LOOK_SECONDS } };
}

export function accessGone(draft: Draft): boolean {
  return draft.unsure?.finds === 'noAccess' && draft.unsure.lookIn === 1;
}

/** The channels the attempt itself goes by: those ticked, less any its Send without left out. */
export function attemptChannels(draft: Draft): Record<ChannelKey, boolean> {
  const drops = draft.without ?? [];
  const { email, sms, wa } = draft.channels;

  return {
    email: email && !drops.includes('email'),
    sms: sms && !drops.includes('sms'),
    wa: wa && !drops.includes('wa'),
  };
}

/** A second of a Check status, then what it found of the original attempt; it never makes another. */
export function lookTicked(draft: Draft, today: string): Draft {
  const { unsure, ...rest } = draft;
  if (unsure?.lookIn == null) return draft;
  if (unsure.lookIn > 1) return { ...rest, unsure: { ...unsure, lookIn: unsure.lookIn - 1 } };
  const { without: _without, ...kept } = rest;
  const attempt: Draft = { ...kept, channels: attemptChannels(draft), cancelled: false };

  switch (unsure.finds) {
    case 'countdown':
      return { ...attempt, step: 'countdown', seconds: FOUND_AT_SECONDS };
    case 'sent':
      return { ...attempt, step: 'sent' };
    case 'nobody':
      return {
        ...attempt,
        step: 'scheduled',
        outcome: 'nobody',
        at: { date: today, time: draft.time },
      };
    case 'refused':
      return { ...kept, going: 'refused' };
    case 'nothing':
      return { ...rest, unsure: { finds: 'sent', tries: unsure.tries + 1 } };
    case 'noAccess':
      return draft;
  }
}
