import {
  type Account,
  ApiError,
  ApiUnreachableError,
  phoneAwaitingCode,
  primaryEmailAddress,
} from '@soirely/api-client';
import {
  deviceCountry,
  formatPhone,
  phoneFields,
  phoneLengthProblem,
  phoneScreenCountry,
  refusedPhoneField,
} from '@soirely/domain';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';

import { api } from '../../api.ts';
import { finishWithoutPhone } from '../../finishWithoutPhone.ts';
import { noTextMessage, phoneProblemMessage } from '../../phoneProblem.ts';
import { focusWhereSent } from '../../offField.ts';
import { AuthPage } from '../../components/AuthPage.tsx';
import { ColumnBack, SignedInAs } from '../../components/Onboarding.tsx';
import { PendingPage } from '../../components/Pending.tsx';
import { Unreachable } from '../../components/Unreachable.tsx';
import { PhoneEntry } from '../../components/PhoneEntry.tsx';
import { StillSignedIn } from '../../components/StillSignedIn.tsx';
import { useSessionState } from '../../session.ts';
import { useSignOut } from '../../signOut.ts';

/** "Change your mobile number", which is also where a first number is entered. */
export function ChangePhone() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const onboarding = params.get('from') === 'onboarding';
  // Use a different number, after WhatsApp failed: it opens on the number it could not reach (sc-201615).
  const edits = (useLocation().state as { edits?: boolean } | null)?.edits === true;
  const [account, setAccount] = useState<Account | 'none' | 'unreachable' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { signOut, unreached } = useSignOut(() => navigate('/sign-in'));
  const session = useSessionState();

  useEffect(() => {
    let live = true;

    api
      .me()
      .then((me) => {
        if (live) setAccount(me);
      })
      .catch((error: unknown) => {
        if (live) setAccount(error instanceof ApiUnreachableError ? 'unreachable' : 'none');
      });

    return () => {
      live = false;
    };
  }, [attempt]);

  if (account === 'none') return <Navigate to="/sign-in" replace />;
  if (account === 'unreachable')
    return (
      <Unreachable
        signedIn={session.status === 'signedIn'}
        bare
        retry={{
          retrying: false,
          again: () => {
            setAccount(null);
            setAttempt((was) => was + 1);
          },
        }}
      />
    );
  if (account == null) return <PendingPage />;

  const current = account.phoneNumbers.find((phone) => phone.primary) ?? null;
  const draft = edits ? phoneFields(phoneAwaitingCode(account)?.number ?? '') : null;
  const { name } = account;
  const toCode = onboarding ? '/verify-phone?from=onboarding' : '/verify-phone';

  return (
    <AuthPage
      bare
      end={
        <SignedInAs email={primaryEmailAddress(account) ?? ''} onSignOut={() => void signOut()} />
      }
    >
      {current != null && <ColumnBack onClick={() => navigate(toCode)} />}
      <div className="auth-heading">
        <h1>{t('verifyPhone.changeTitle')}</h1>
        {current != null && (
          <>
            <p>
              {t(current.verified ? 'verifyPhone.nowVerified' : 'verifyPhone.nowUnverified', {
                number: formatPhone(current.number),
              })}
            </p>
            <p className="auth-tight">{t('verifyPhone.changeNotice')}</p>
          </>
        )}
      </div>

      {unreached && <StillSignedIn />}

      <NumberForm
        initialCountry={
          draft?.country ?? phoneScreenCountry(account, deviceCountry(navigator.languages))
        }
        draft={draft?.number ?? null}
        saved={current != null}
        onTexted={() => navigate(toCode)}
        onCarryOn={
          onboarding
            ? async () => {
                await finishWithoutPhone(name);
                navigate('/app');
              }
            : null
        }
      />

      {current != null && (
        <button className="link-button" type="button" onClick={() => navigate(-1)}>
          {t('verifyPhone.keep')}
        </button>
      )}
    </AuthPage>
  );
}

function NumberForm({
  initialCountry,
  draft,
  saved,
  onTexted,
  onCarryOn,
}: {
  initialCountry: string;
  /** The number it opens on, ready to edit. */
  draft: string | null;
  saved: boolean;
  onTexted: () => void;
  /** Null outside sign-up, where there is nothing to carry on to. */
  onCarryOn: (() => Promise<void>) | null;
}) {
  const { t } = useTranslation();
  const [country, setCountry] = useState(initialCountry);
  const [number, setNumber] = useState(draft ?? '');
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (draft != null) field.current?.focus();
  }, [draft]);

  function edited(): void {
    setError(null);
    setClosed(false);
  }

  async function carryOn(finish: () => Promise<void>): Promise<void> {
    if (sending) return;
    setSending(true);

    try {
      await finish();
    } catch {
      setSending(false);
      setClosed(false);
      setError(t('verifyPhone.failedBody'));
    }
  }

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (sending) return;

    const found = phoneLengthProblem(number, country);
    const problem = phoneProblemMessage(found, country, t);

    if (problem != null) {
      setClosed(false);
      setError(problem);
      document
        .getElementById(refusedPhoneField(found) === 'country' ? 'phone-country' : 'phone-number')
        ?.focus();
      return;
    }

    setSending(true);
    const land = focusWhereSent();

    try {
      await api.setPhone(country, number);
      onTexted();
    } catch (refusal) {
      setSending(false);
      land('phone-number');

      const undeliverable = refusal instanceof ApiError && refusal.is('phone_code_undeliverable');
      setClosed(undeliverable);
      if (undeliverable) {
        const key =
          onCarryOn != null
            ? 'verifyPhone.noText'
            : saved
              ? 'contacts.noTextSaved'
              : 'contacts.noTextFirst';
        setError(noTextMessage(key, number, country, t));
      } else if (refusal instanceof ApiError && refusal.is('phone_taken')) {
        setError(t('verifyPhone.taken'));
      } else if (refusal instanceof ApiError && refusal.is('validation_failed')) {
        setError(Object.values(refusal.fieldErrors())[0] ?? t('verifyPhone.failedBody'));
      } else {
        setError(t('verifyPhone.failedBody'));
      }
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={(event) => void send(event)}>
      <PhoneEntry
        label={t('verifyPhone.numberLabel')}
        country={country}
        number={number}
        error={error}
        disabled={sending}
        help={t('verifyPhone.numberHelp')}
        inputRef={field}
        closed={closed}
        onCarryOn={onCarryOn == null ? undefined : () => void carryOn(onCarryOn)}
        onCountry={(code) => {
          setCountry(code);
          edited();
        }}
        onNumber={(typed) => {
          setNumber(typed);
          edited();
        }}
      />

      <button className="button button-primary" type="submit" aria-busy={sending}>
        {sending ? t('verifyPhone.sending') : t('verifyPhone.send')}
      </button>
    </form>
  );
}
