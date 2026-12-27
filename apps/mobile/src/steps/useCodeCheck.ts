import { ApiError, type PhoneCodeOpening, type PhoneCodeRoute } from '@soirely/api-client';
import { type CodeReach, FULL_REACH, codeWording } from '@soirely/domain';
import { useCallback, useEffect, useState } from 'react';

import { api } from '../api.ts';
import { keysStayDown } from '../components/Field.tsx';
import {
  type CodeStatus,
  asksForCode,
  codeRefusal,
  openingStatus,
  retryAfter,
} from '../kit/code.ts';
import type { NoText } from '../kit/accountPage.ts';
import { useCountdown } from './useCountdown.ts';

export type CheckStatus = CodeStatus | { kind: 'verified'; tapped?: boolean };

export type Checked =
  { verified: true; primary: boolean } | { verified: false; refusal: CodeStatus };

/** What a resend leaves: a new code on its way, a wait the server named, nothing sent, or no way to send one. */
export type Resent = 'sent' | 'wait' | 'failed' | 'refused';

function isUndeliverable(error: unknown): boolean {
  return error instanceof ApiError && error.is('phone_code_undeliverable');
}

/** One code check on an address or a number: its opening, the WhatsApp watch, verify, resend and Text it to me instead. */
export function useCodeCheck(kind: 'email' | 'phone', id: string | undefined) {
  const email = kind === 'email';
  const [status, setStatus] = useState<CheckStatus>({ kind: 'entering' });
  const [route, setRoute] = useState<PhoneCodeRoute | null>(null);
  const { left: cooldown, restart } = useCountdown(0);
  // A new one with each failed tap, so the same words are read out again.
  const [textingFailed, setTextingFailed] = useState<object | null>(null);
  const [textedByTap, setTextedByTap] = useState<object | undefined>(undefined);
  const [reach, setReach] = useState<CodeReach>(FULL_REACH);
  // A new one with each refused tap, so the same words are read out again (sc-201615).
  const [noText, setNoText] = useState<{ which: NoText } | null>(null);
  const wording = codeWording(route, reach);

  const follow = useCallback((opening: PhoneCodeOpening): void => {
    setRoute(opening.route);
    setReach(opening);
  }, []);

  useEffect(() => {
    let live = true;
    const opening = email
      ? api
          .verificationOpening(id)
          .then((answer): PhoneCodeOpening => ({ ...answer, ...FULL_REACH, route: null }))
      : api.phoneOpening(id);

    opening
      .then((answer) => {
        if (!live) return;
        restart(answer.cooldownSeconds);
        follow(answer);
        setStatus((now) => (now.kind === 'verified' ? now : openingStatus(now, answer.codeState)));
      })
      .catch(() => {});

    return () => {
      live = false;
    };
  }, [email, id, restart, follow]);

  // While the code is on WhatsApp, the server may hand it to SMS: the line follows within a few seconds.
  useEffect(() => {
    if (email || !wording.watch) return;

    const watching = setInterval(() => {
      api
        .phoneOpening(id)
        .then(follow)
        .catch(() => {});
    }, 5000);

    return () => clearInterval(watching);
  }, [email, wording.watch, id, follow]);

  const verify = useCallback(
    /** `sendingSaid` is awaited before an answer that takes the form away (sc-166076). */
    async (code: string, sendingSaid: () => Promise<void> = async () => {}): Promise<Checked> => {
      try {
        const { primary } = await (email ? api.verifyEmail(code, id) : api.verifyPhone(code, id));
        await sendingSaid();
        setStatus({ kind: 'verified', tapped: true });

        return { verified: true, primary };
      } catch (error) {
        const refusal = codeRefusal(error);
        if (!asksForCode(refusal)) await sendingSaid();
        setStatus(refusal);

        return { verified: false, refusal };
      }
    },
    [email, id],
  );

  const resend = useCallback(async (): Promise<Resent> => {
    keysStayDown();
    setTextingFailed(null);

    try {
      restart(await (email ? api.resendVerification(id) : api.resendPhoneCode(id)));
      setStatus({ kind: 'entering' });
      setNoText(null);
      setReach((now) => ({ ...now, whatsAppFailed: false }));
      if (!email)
        void api
          .phoneOpening(id)
          .then(follow)
          .catch(() => {});

      return 'sent';
    } catch (error) {
      if (isUndeliverable(error)) {
        setNoText({ which: 'resend' });

        return 'refused';
      }

      const seconds = retryAfter(error);

      if (seconds == null) {
        setStatus({ kind: 'failed' });

        return 'failed';
      }

      restart(seconds);
      setStatus({ kind: 'entering' });

      return 'wait';
    }
  }, [email, id, restart, follow]);

  /** `refused` leaves the code, its channel and the countdown as they were, and takes the offer away. */
  const textInstead = useCallback(async (): Promise<Resent> => {
    keysStayDown();
    setTextingFailed(null);
    setTextedByTap({});

    try {
      await api.textPhoneCodeInstead(id);
      setRoute('sms_chosen');

      return 'sent';
    } catch (error) {
      setTextedByTap(undefined);
      if (isUndeliverable(error)) {
        setReach((now) => ({ ...now, textAvailable: false }));
        setNoText({ which: 'text' });

        return 'refused';
      }
      setTextingFailed({});

      return 'failed';
    }
  }, [id]);

  return {
    status,
    setStatus,
    cooldown,
    wording,
    textingFailed,
    textedByTap,
    noText,
    verify,
    resend,
    textInstead,
  };
}
