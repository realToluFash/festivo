import {
  type Account,
  ApiUnreachableError,
  phoneAwaitingCode,
  primaryEmailAddress,
} from '@soirely/api-client';
import { cleanCode, codeDigits, codeProblem, formatPhone } from '@soirely/domain';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import { noTextWords, verifyWords } from '../../accountPage.ts';
import { api } from '../../api.ts';
import { apiCodeSource, useCodeCheck } from '../../codeCheck.ts';
import { selectCode } from '../../codeScreen.ts';
import { AuthPage } from '../../components/AuthPage.tsx';
import {
  BackToAccount,
  BackToAccountButton,
  RemoveInAccount,
} from '../../components/BackToAccount.tsx';
import { ResendLine, SignedInAs, StepLine, Tick } from '../../components/Onboarding.tsx';
import { PendingPage } from '../../components/Pending.tsx';
import { Unreachable } from '../../components/Unreachable.tsx';
import { StillSignedIn } from '../../components/StillSignedIn.tsx';
import { finishWithoutPhone } from '../../finishWithoutPhone.ts';
import { refreshAccount, useSessionState } from '../../session.ts';
import { useFocusOnceShown, useFocusWhenGone, useStepFocus } from '../../stepFocus.ts';
import { FieldError } from '../../components/FieldError.tsx';
import { PasteCode } from '../../components/PasteCode.tsx';
import { focusWhereSent } from '../../offField.ts';
import { useSignOut } from '../../signOut.ts';

/** "Check your messages": the code texted to the primary phone, under email's rules and with its parts. */
export function VerifyPhone() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // A number added from Settings > Account (sc-113), by its id: verified there, then back to Account.
  const alternative = params.get('phone') ?? undefined;
  const onboarding = params.get('from') === 'onboarding' && alternative == null;
  const [account, setAccount] = useState<Account | 'none' | 'unreachable' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { signOut, unreached } = useSignOut(() => navigate('/sign-in'));
  const session = useSessionState();
  // A try again after the API was out of reach opens the code check afresh, with a new source.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const source = useMemo(() => apiCodeSource('phone', alternative), [alternative, attempt]);
  const check = useCodeCheck('phone', source);
  const { status, resending, wording } = check;
  const [codeError, setCodeError] = useState<'blank' | 'short' | null>(null);
  const [doneHeading, arriveAtDone] = useStepFocus();
  const [bannerTitle, arriveAtBanner] = useStepFocus<HTMLParagraphElement>();
  const [failedNotice, arriveAtFailed] = useStepFocus<HTMLDivElement>();
  const [answered, setAnswered] = useState(false);
  const [textedLine, arriveAtTexted] = useStepFocus<HTMLParagraphElement>();
  const land = useFocusOnceShown();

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

  // Before the route is known no button was there to go, and the line saying where the code went is read first.
  useFocusWhenGone(check.routeKnown && (wording.offerText || !wording.fromWhatsApp), () =>
    document.getElementById('code'),
  );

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

  const phone =
    alternative == null
      ? phoneAwaitingCode(account)
      : (account.phoneNumbers.find((held) => held.id === alternative) ?? null);
  if (phone == null && alternative != null) return <Navigate to="/app/account" replace />;
  if (phone == null)
    return <Navigate to={onboarding ? '/phone?from=onboarding' : '/phone'} replace />;

  const number = formatPhone(phone.number);
  const verified = status.kind === 'verified' || phone.verified;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const typed = String(new FormData(event.currentTarget).get('code') ?? '');
    const problem = codeProblem(typed);

    if (problem != null) {
      setCodeError(problem);
      document.getElementById('code')?.focus();
      return;
    }

    const code = cleanCode(typed);

    setCodeError(null);
    setAnswered(false);
    const landWhereSent = focusWhereSent();
    const checked = await check.verify(code);

    if (checked == null) return;
    if (checked.verified) return arriveAtDone();

    const { refusal } = checked;
    if (refusal.kind === 'expired' || refusal.kind === 'exhausted') {
      setAnswered(true);
      arriveAtBanner();
    }
    if (refusal.kind === 'wrong') {
      landWhereSent('code');
      selectCode();
    }
  }

  async function resend(inPlace: boolean): Promise<void> {
    const resent = await check.resend();

    if (resent == null) return;
    if (resent === 'refused') {
      document.getElementById('code')?.focus();
      return;
    }
    if (resent === 'failed') {
      check.fail();
      setAnswered(inPlace);
      if (inPlace) arriveAtFailed();
      return;
    }

    setAnswered(false);
    if (inPlace) land(() => document.getElementById('code'));
  }

  async function carryOn(): Promise<void> {
    await refreshAccount();
    navigate('/app');
  }

  async function withoutPhone(name: string): Promise<void> {
    try {
      await finishWithoutPhone(name);
      navigate('/app');
    } catch {
      check.fail();
    }
  }

  async function textInstead(): Promise<void> {
    const answer = await check.textInstead();
    if (answer === 'texted') arriveAtTexted();
    if (answer === 'refused') document.getElementById('code')?.focus();
  }

  const entering = ['entering', 'verifying', 'wrong', 'failed'].includes(status.kind);
  const dead = status.kind === 'expired' || status.kind === 'exhausted';
  const words = verifyWords(wording.line, number, t);
  const fieldError =
    codeError != null ? words[codeError] : status.kind === 'wrong' ? words.wrong : null;
  const line = words.lead;
  const refusedWords = noTextWords(
    check.noText,
    { spent: dead, undelivered: wording.undelivered },
    t,
  );
  const refusal = (
    <div className="code-refused" role="status">
      {refusedWords != null && <FieldError id="code-refused" quiet message={refusedWords} />}
    </div>
  );

  return (
    <AuthPage
      bare
      end={
        alternative == null ? (
          <SignedInAs email={primaryEmailAddress(account) ?? ''} onSignOut={() => void signOut()} />
        ) : undefined
      }
    >
      {alternative != null && !verified && <BackToAccount />}

      {verified ? (
        <>
          <div className="auth-heading">
            {onboarding && <StepLine step={2} />}
            <div className="auth-done">
              <Tick size={26} />
              <h1 ref={doneHeading} tabIndex={-1}>
                {t('verifyPhone.doneTitle')}
              </h1>
            </div>
            <p>
              {alternative == null
                ? t('verifyPhone.doneBody', { number })
                : (check.primary ?? phone.primary)
                  ? t('contacts.verifiedPrimaryPhone', { number })
                  : t('verifyPhone.doneBodyAlternative', { number })}
            </p>
          </div>
          {alternative == null ? (
            <button className="button button-primary" type="button" onClick={() => void carryOn()}>
              {t('verifyPhone.continue')}
            </button>
          ) : (
            <BackToAccountButton verified={alternative} />
          )}
        </>
      ) : (
        <>
          <div className="auth-heading">
            {onboarding && <StepLine step={2} />}
            <h1>{t('verifyPhone.title')}</h1>
            {/* One live element whose text changes, so a fallback is announced without moving focus. */}
            {!wording.undelivered && (
              <p
                aria-live={check.texted ? 'off' : 'polite'}
                ref={textedLine}
                tabIndex={check.texted ? -1 : undefined}
              >
                {line}
              </p>
            )}
            <div role="status">
              {wording.undelivered && (
                <FieldError
                  id="code-undelivered"
                  quiet
                  message={t('verifyPhone.undelivered', { number })}
                />
              )}
            </div>
            {dead && (
              <div className="auth-notice" role={answered ? undefined : 'alert'}>
                <p
                  className="auth-notice-title"
                  ref={bannerTitle}
                  tabIndex={answered ? -1 : undefined}
                  aria-describedby={answered ? 'dead-body' : undefined}
                >
                  {status.kind === 'expired'
                    ? t('verifyPhone.expiredTitle')
                    : t('verifyPhone.exhaustedTitle')}
                </p>
                <p id="dead-body">
                  {status.kind === 'expired'
                    ? t('verifyPhone.expiredBody')
                    : t('verifyPhone.exhaustedBody')}
                </p>
              </div>
            )}
            {status.kind === 'failed' && (
              <div
                className="auth-notice"
                role={answered ? undefined : 'alert'}
                ref={failedNotice}
                tabIndex={answered ? -1 : undefined}
              >
                <p className="auth-notice-title">{t('verifyPhone.failedTitle')}</p>
                <p>{t('verifyPhone.failedBody')}</p>
              </div>
            )}
          </div>

          {dead && (
            <>
              <button
                className="button button-primary"
                type="button"
                onClick={() => void resend(true)}
              >
                {t('verifyPhone.resend')}
              </button>
              {refusal}
            </>
          )}

          {entering && (
            <>
              <form className="auth-form" noValidate onSubmit={(event) => void submit(event)}>
                <div className={fieldError == null ? 'field' : 'field field-wrong'}>
                  <label htmlFor="code">{words.codeLabel}</label>
                  <input
                    className={
                      fieldError == null ? 'input code-field' : 'input code-field input-wrong'
                    }
                    id="code"
                    name="code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-invalid={fieldError != null}
                    aria-describedby={fieldError == null ? undefined : 'code-error'}
                    onChange={(event) => {
                      event.target.value = codeDigits(event.target.value);
                      check.typed(event.target.value);
                      setCodeError(null);
                    }}
                  />
                  {fieldError != null && <FieldError id="code-error" message={fieldError} />}
                </div>
                <PasteCode field="code" onFound={check.pasted} />

                <button
                  className="button button-primary"
                  type="submit"
                  aria-busy={status.kind === 'verifying'}
                >
                  {status.kind === 'verifying'
                    ? t('verifyPhone.submitting')
                    : t('verifyPhone.submit')}
                </button>
              </form>

              <ResendLine
                resending={resending}
                note={t('verifyPhone.resendNote')}
                onResend={() => void resend(false)}
              >
                {wording.offerText && (
                  <button className="link-button" type="button" onClick={() => void textInstead()}>
                    {t('verifyPhone.textInstead')}
                  </button>
                )}
                {check.textingFailed && (
                  <FieldError
                    id="text-instead-error"
                    message={t('verifyPhone.textInsteadFailed')}
                  />
                )}
                {refusal}
              </ResendLine>
            </>
          )}

          {alternative == null ? (
            <div className="auth-asides">
              <p className="auth-aside">
                <span>
                  {t(wording.undelivered ? 'verifyPhone.haveAnother' : 'verifyPhone.wrongNumber')}
                </span>
                <Link
                  className="link-button"
                  to={onboarding ? '/phone?from=onboarding' : '/phone'}
                  state={{ edits: wording.undelivered }}
                >
                  {t(wording.undelivered ? 'verifyPhone.useAnother' : 'verifyPhone.changeIt')}
                </Link>
              </p>
              {onboarding && (
                <p className="auth-aside">
                  <span>
                    {t(wording.undelivered ? 'verifyPhone.noOther' : 'verifyPhone.cantGetTexts')}
                  </span>
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => void withoutPhone(account.name)}
                  >
                    {t('verifyPhone.carryOnWithout')}
                  </button>
                </p>
              )}
            </div>
          ) : (
            <RemoveInAccount kind="phone" />
          )}

          {unreached && <StillSignedIn />}
        </>
      )}
    </AuthPage>
  );
}
