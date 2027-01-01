import { ApiError, type CodeState, type PhoneCodeRoute } from '@soirely/api-client';

import type { CodeSource } from '../codeCheck.ts';
import { SAMPLE } from './rules.ts';

export const STATUS_MS = 3000;
const SEND_MS = 500;
const COOLDOWN = 60;

export const STATUS_CASES = [
  'statusPending',
  'statusText',
  'statusWhatsApp',
  'statusNoChannel',
  'statusWaitEnds',
  'statusExpired',
  'statusFailed',
  'statusTwoNumbers',
] as const;

export type StatusCase = (typeof STATUS_CASES)[number];

export const STATUS_CASE_NAMES: Record<StatusCase, string> = {
  statusPending: 'The status never arrives: no claim, nothing to send, Cancel works',
  statusText: 'After 3 seconds, sent by text',
  statusWhatsApp: 'After 3 seconds, sent on WhatsApp',
  statusNoChannel: 'After 3 seconds, how it was sent is not known',
  statusWaitEnds: 'The wait ends before the status arrives: a new code at once',
  statusExpired: 'After 3 seconds, the code has expired',
  statusFailed: 'The status did not load: Cancel, then Verify… asks again',
  statusTwoNumbers: 'Two numbers: Verify… the first, Cancel, then the second',
};

export interface StatusSample {
  /** How long the answer is held; null never answers. */
  after: number | null;
  route: PhoneCodeRoute | null;
  /** Seconds left of the wait as the page opens. */
  left: number;
  codeState: CodeState;
  /** The first opening fails, and each one after it answers. */
  fails: boolean;
}

const LIVE: StatusSample = {
  after: STATUS_MS,
  route: 'sms_only',
  left: 42,
  codeState: 'live',
  fails: false,
};

/** Each unverified number's status, in the order the list has them. */
export const STATUS_SAMPLES: Record<StatusCase, readonly StatusSample[]> = {
  statusPending: [{ ...LIVE, after: null }],
  statusText: [LIVE],
  statusWhatsApp: [{ ...LIVE, route: 'whatsapp' }],
  statusNoChannel: [{ ...LIVE, route: null }],
  statusWaitEnds: [{ ...LIVE, left: 2 }],
  statusExpired: [{ ...LIVE, left: 0, codeState: 'expired' }],
  statusFailed: [{ ...LIVE, fails: true }],
  statusTwoNumbers: [
    { ...LIVE, after: 8000, route: 'whatsapp', left: 55 },
    { ...LIVE, after: 1000, left: 25 },
  ],
};

export function statusCase(state: string): StatusCase | null {
  return STATUS_CASES.find((name) => name === state) ?? null;
}

export interface StatusSource extends CodeSource {
  /** The dialog closed, so the next opening asks again. */
  closed: () => void;
}

/** One number's codes for as long as the page is open, so its wait runs on while the dialog is closed. */
export function statusSource(sample: StatusSample, now: () => number = Date.now): StatusSource {
  let waitEnds = now() + sample.left * 1000;
  let { route, codeState } = sample;
  let failing = sample.fails;
  const left = () => Math.max(0, Math.ceil((waitEnds - now()) / 1000));

  return {
    opening: () => {
      const fails = failing;

      return later(sample.after, () => {
        if (fails) throw new Error('The sample’s status did not load');

        return { cooldownSeconds: left(), codeState, route };
      });
    },
    verify: (code) =>
      later(SEND_MS, () => {
        if (code !== SAMPLE.code) throw wrongCode();

        return { primary: false };
      }),
    resend: () =>
      later(SEND_MS, () => {
        waitEnds = now() + COOLDOWN * 1000;
        codeState = 'live';

        return COOLDOWN;
      }),
    textInstead: () =>
      later(SEND_MS, () => {
        route = 'sms_chosen';
      }),
    closed: () => {
      failing = false;
    },
  };
}

function wrongCode(): ApiError {
  const code = 'verification_code_invalid';

  return new ApiError({ type: `https://soirely.com/errors/${code}`, title: code, status: 422 });
}

function later<T>(after: number | null, answer: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    if (after == null) return;

    setTimeout(() => {
      try {
        resolve(answer());
      } catch (refusal) {
        reject(refusal instanceof Error ? refusal : new Error(String(refusal)));
      }
    }, after);
  });
}

/** What the dialog says of a number whose code’s way is not known: the developer adds these in every language. */
export const STATUS_WORDS = {
  pending: (shown: string) => `Loading the verification status for ${shown}…`,
  pendingNote: 'You can send a new code once the status has loaded.',
  failed: (shown: string) =>
    `We could not load the verification status for ${shown}. Choose Cancel, then Verify… to try again.`,
  failedNote: 'You cannot send a new code until the status has loaded.',
  unknown: (shown: string) => `Enter the 6-digit code for ${shown}.`,
  codeLabel: 'Code',
  blank: 'Enter the 6-digit code.',
  wrong: 'That code does not match. Check the newest message from Soirely and try again.',
} as const;
