import type { Draft } from './MessagesModel.ts';

/** sc-224837: a New message whose countdown Soirely is slow to confirm, after Send or after Check status. */
export const SLOW_COUNTDOWN_STATES = [
  'slowSend',
  'slowSendSending',
  'slowSendSent',
  'slowSendUnread',
  'slowCheck',
  'slowCheckSending',
  'slowCheckSent',
  'slowCheckUnread',
] as const;

export type SlowCountdownState = (typeof SLOW_COUNTDOWN_STATES)[number];

/** What the late answer comes to: a window still open, a message on its way, one that went, or an outcome that could not be read. */
export type SlowFinds = 'open' | 'sending' | 'sent' | 'unread';

export interface Slow {
  seconds: number;
  finds: SlowFinds;
}

/** QA2 saw 7 to 11 seconds. */
export const SLOW_OPEN_SECONDS = 9;
/** Long enough for the original window to close first. */
export const SLOW_CLOSED_SECONDS = 14;
export const LEFT_AFTER_SLOW_CHECK = 3;

export const SLOW_COUNTDOWN_BOARDS: Record<SlowCountdownState, readonly [string, string]> = {
  slowSend: [
    'the check, a slow answer to Send, still open',
    'Press Send to 96 people: Waiting for confirmation… for 9 seconds, with no number and no Cancel, then Sending in 10…, with Cancel',
  ],
  slowSendSending: [
    'the check, a slow answer to Send, too late to cancel',
    'Press Send to 96 people: Waiting for confirmation… for 14 seconds, then it goes straight to Sending…, never a number or Cancel',
  ],
  slowSendSent: [
    'the check, a slow answer to Send, already sent',
    'Press Send to 96 people: Waiting for confirmation… for 14 seconds, then it opens the sent message, never a number or Cancel',
  ],
  slowSendUnread: [
    'the check, a slow answer to Send, outcome not read',
    'Press Send to 96 people: Waiting for confirmation… for 14 seconds, then Your message can no longer be cancelled. We could not load its status.; Check status finds it sent',
  ],
  slowCheck: [
    'a slow Check status, still open',
    'Press Check status: Checking message status… for 9 seconds, then Sending in 3…, with Cancel until zero',
  ],
  slowCheckSending: [
    'a slow Check status, too late to cancel',
    'Press Check status: after 14 seconds it goes straight to Sending…, never a number or Cancel',
  ],
  slowCheckSent: [
    'a slow Check status, already sent',
    'Press Check status: after 14 seconds it opens the sent message, never a number or Cancel',
  ],
  slowCheckUnread: [
    'a slow Check status, outcome not read',
    'Press Check status: after 14 seconds Your message can no longer be cancelled. We could not load its status.; Check status again finds it sent',
  ],
};

const OPENS: Record<SlowCountdownState, { after: 'send' | 'check'; finds: SlowFinds }> = {
  slowSend: { after: 'send', finds: 'open' },
  slowSendSending: { after: 'send', finds: 'sending' },
  slowSendSent: { after: 'send', finds: 'sent' },
  slowSendUnread: { after: 'send', finds: 'unread' },
  slowCheck: { after: 'check', finds: 'open' },
  slowCheckSending: { after: 'check', finds: 'sending' },
  slowCheckSent: { after: 'check', finds: 'sent' },
  slowCheckUnread: { after: 'check', finds: 'unread' },
};

export function isSlowCountdownState(state: string | null): state is SlowCountdownState {
  return state != null && (SLOW_COUNTDOWN_STATES as readonly string[]).includes(state);
}

export function slowCountdownDraft(state: SlowCountdownState, check: Draft): Draft {
  const { after, finds } = OPENS[state];
  const slow: Slow = {
    seconds: finds === 'open' ? SLOW_OPEN_SECONDS : SLOW_CLOSED_SECONDS,
    finds,
  };

  return after === 'send'
    ? { ...check, slow }
    : { ...check, slow, unsure: { finds: 'countdown', tries: 0, language: 'en' } };
}

/** The late answer, once: `draft` is as an answer in time would leave it, counting down from `seconds`. */
export function slowSettled(
  { slow, ...draft }: Draft,
  { seconds, sendingSeconds }: { seconds: number; sendingSeconds: number },
): Draft {
  switch (slow?.finds) {
    case 'sending':
      return { ...draft, step: 'sending', wait: sendingSeconds };
    case 'sent':
      return { ...draft, step: 'sent' };
    default:
      return { ...draft, step: 'countdown', seconds };
  }
}
