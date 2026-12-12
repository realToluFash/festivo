import { ApiError, type CodeState, type PhoneCodeRoute } from '@soirely/api-client';
import { codeWording } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';

import { api } from './api.ts';
import { type CodeStatus, codeRefusal, openingStatus } from './codeScreen.ts';
import { useResendCountdown } from './resendCountdown.ts';

export type Checked =
  { verified: true; primary: boolean } | { verified: false; refusal: CodeStatus };

/** What a resend leaves: a new code on its way, a wait the server named, or nothing sent. */
export type Resent = 'sent' | 'wait' | 'failed';

/** Where a code goes and how it is checked: the API's for an address or a number of your own, the demo's sample. */
export interface CodeSource {
  opening: () => Promise<{
    cooldownSeconds: number;
    codeState: CodeState;
    route: PhoneCodeRoute | null;
  }>;
  verify: (code: string) => Promise<{ primary: boolean }>;
  resend: () => Promise<number>;
  textInstead: () => Promise<void>;
}

/** The API's code check on one of your own addresses or numbers. */
export function apiCodeSource(kind: 'email' | 'phone', id?: string): CodeSource {
  return kind === 'email'
    ? {
        opening: () => api.verificationOpening(id).then((answer) => ({ ...answer, route: null })),
        verify: (code) => api.verifyEmail(code, id),
        resend: () => api.resendVerification(id),
        textInstead: () => Promise.resolve(),
      }
    : {
        opening: () => api.phoneOpening(id),
        verify: (code) => api.verifyPhone(code, id),
        resend: () => api.resendPhoneCode(id),
        textInstead: () => api.textPhoneCodeInstead(id),
      };
}

/** How long a refusal's Retry-After asks to wait, in milliseconds (RFC 9110 §10.2.3): whole seconds or a date; none or unreadable is no wait. */
export function retryAfterMs(error: unknown, now = Date.now()): number {
  const header = error instanceof ApiError ? error.response?.headers.get('Retry-After') : null;
  if (header == null || header.trim() === '') return 0;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);

  return Number.isNaN(at) ? 0 : Math.max(0, at - now);
}

/** A refused resend that says how long to wait, in seconds; null when it says nothing usable. */
export function retryAfter(error: unknown): number | null {
  const ms = retryAfterMs(error);

  return ms > 0 ? ms / 1000 : null;
}

/** A refusal that ends the check, as a sign-up that has run out: true once the page has left. */
export type Leaves = (error: unknown, when: 'opening' | 'answer') => boolean;

/** One code check: its opening, the WhatsApp watch, verify, Send a new code one at a time, and Text it to me instead. */
export function useCodeCheck(
  kind: 'email' | 'phone',
  source: CodeSource,
  { opens = true, leaves }: { opens?: boolean; leaves?: Leaves } = {},
) {
  const email = kind === 'email';
  const [status, setStatus] = useState<CodeStatus>({ kind: 'entering' });
  const [route, setRoute] = useState<PhoneCodeRoute | null>(null);
  const [primary, setPrimary] = useState<boolean | null>(null);
  const [texted, setTexted] = useState(false);
  const [textingFailed, setTextingFailed] = useState(false);
  const leavesNow = useRef(leaves);
  const refused = useRef<string | null>(null);
  const resending = useResendCountdown({
    resend: email ? 'verifyEmail.resend' : 'verifyPhone.resend',
    resendIn: email ? 'verifyEmail.resendIn' : 'verifyPhone.resendIn',
  });
  const { begin } = resending;
  const wording = codeWording(route);

  useEffect(() => {
    leavesNow.current = leaves;
  });

  useEffect(() => {
    if (!opens) return;

    let live = true;

    source
      .opening()
      .then(({ cooldownSeconds, codeState, route: sent }) => {
        if (!live) return;
        begin(cooldownSeconds);
        setRoute(sent);
        setStatus((now) => openingStatus(now, codeState));
      })
      .catch((error: unknown) => {
        if (live) leavesNow.current?.(error, 'opening');
      });

    return () => {
      live = false;
    };
  }, [opens, source, begin]);

  // While the code is on WhatsApp, the server may hand it to SMS: the line follows within a few seconds.
  useEffect(() => {
    if (email || !wording.watch) return;

    const watching = setInterval(() => {
      source
        .opening()
        .then((opening) => setRoute(opening.route))
        .catch(() => {});
    }, 5000);

    return () => clearInterval(watching);
  }, [email, wording.watch, source]);

  /** Null once the page has left. */
  async function verify(code: string): Promise<Checked | null> {
    setStatus({ kind: 'verifying' });
    try {
      const { primary } = await source.verify(code);
      setPrimary(primary);
      setStatus({ kind: 'verified' });

      return { verified: true, primary };
    } catch (error) {
      if (leaves?.(error, 'answer')) return null;

      const refusal = codeRefusal(error);
      refused.current = code;
      setStatus(refusal);

      return { verified: false, refusal };
    }
  }

  /** Null while one is already on its way, so a second press sends nothing, and once the page has left. */
  async function resend(): Promise<Resent | null> {
    let resent = null as Resent | null;

    await resending.once(async () => {
      try {
        resending.countDown(await source.resend());
        setStatus({ kind: 'entering' });
        resent = 'sent';
      } catch (error) {
        if (leaves?.(error, 'answer')) return;

        const seconds = retryAfter(error);
        resent = seconds == null ? 'failed' : 'wait';
        if (seconds == null) return;
        resending.countDown(seconds);
        setStatus({ kind: 'entering' });
      }
    });

    if (resent === 'sent' && !email)
      void source
        .opening()
        .then((opening) => setRoute(opening.route))
        .catch(() => {});

    return resent;
  }

  /** True once the code is on its way by text. */
  async function textInstead(): Promise<boolean> {
    setTextingFailed(false);

    try {
      await source.textInstead();
      setRoute('sms_chosen');
      setTexted(true);

      return true;
    } catch {
      setTextingFailed(true);

      return false;
    }
  }

  const dropWrong = (): void =>
    setStatus((now) => (now.kind === 'wrong' ? { kind: 'entering' } : now));

  /** The field now holds this code: the wrong-code line goes unless it is still the code refused. */
  const typed = (code: string): void => {
    if (code !== refused.current) dropWrong();
  };

  /** A failure the check did not see, shown as its own: a refused resend, or a step beside the check. */
  const fail = (): void => setStatus({ kind: 'failed' });

  return {
    status,
    resending,
    wording,
    primary,
    texted,
    textingFailed,
    verify,
    resend,
    textInstead,
    typed,
    pasted: dropWrong,
    fail,
  };
}

export type CodeCheck = ReturnType<typeof useCodeCheck>;
