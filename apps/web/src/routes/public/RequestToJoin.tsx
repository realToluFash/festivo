import { ApiError, type RequestLinkPreview } from '@soirely/api-client';
import {
  REQUEST_MESSAGE_MAXIMUM,
  fallsOnLaterDay,
  formatDay,
  formatTimeOfDay,
  lockLiftsAt,
  requestMessageLength,
} from '@soirely/domain';
import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { ManagedBanner } from '../../components/Managed.tsx';
import { goToClosedSignup, isSignupClosed } from '../../signupClosed.ts';
import { api } from '../../api.ts';
import { AuthPage } from '../../components/AuthPage.tsx';
import { FieldError } from '../../components/FieldError.tsx';
import { OrganisationLine, SignedInAs } from '../../components/Onboarding.tsx';
import { PendingPage } from '../../components/Pending.tsx';
import { StillSignedIn } from '../../components/StillSignedIn.tsx';
import { Unreachable } from '../../components/Unreachable.tsx';
import { useFormChecks } from '../../formChecks.ts';
import { dropHeldInvitation, holdInvitation } from '../../heldInvitation.ts';
import { dateLocale } from '../../i18n/index.ts';
import { useLinkRetry } from '../../linkRetry.ts';
import { landingFor, refreshAccount, restoreSession, useSessionState } from '../../session.ts';
import { useSignOut } from '../../signOut.ts';
import { useStepFocus } from '../../stepFocus.ts';

type View =
  | { kind: 'loading' }
  | { kind: 'dead' }
  | { kind: 'unreachable' }
  | { kind: 'open'; preview: RequestLinkPreview }
  | { kind: 'sent'; preview: RequestLinkPreview }
  | { kind: 'limited'; preview: RequestLinkPreview; until: Date | null };

/** The page an organisation's request link opens (sc-562): its name, and Ask to join. */
export function RequestToJoin({ token }: { token: string }) {
  const navigate = useNavigate();
  const session = useSessionState();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [answer, arriveAtAnswer] = useStepFocus<HTMLDivElement>();
  const [answered, setAnswered] = useState(false);
  const settled = session.status === 'signedIn' || session.status === 'signedOut';
  const [heading, arrive] = useStepFocus();
  const [brought, setBrought] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryArrives = useRef(false);
  const retry = useLinkRetry(view, () => {
    retryArrives.current = true;
    setAttempt((n) => n + 1);
  });
  // Signed out, the link reads again: what it shows depended on who was asking.
  const { signOut, unreached } = useSignOut(() => {
    retryArrives.current = true;
    setAttempt((n) => n + 1);
  });

  useEffect(() => {
    dropHeldInvitation();
    void restoreSession();
  }, []);

  useEffect(() => {
    if (!settled) return;
    let current = true;

    api.requestLinkPreview(token).then(
      (preview) => {
        if (!current) return;
        setView({ kind: 'open', preview });
        if (retryArrives.current) {
          setBrought(true);
          arrive();
        }
        retryArrives.current = false;
      },
      (error: unknown) => {
        if (!current) return;
        if (isSignupClosed(error)) {
          goToClosedSignup(navigate);
          return;
        }
        const dead = error instanceof ApiError && error.is('request_link_dead');
        setView({ kind: dead ? 'dead' : 'unreachable' });
        if (dead && retryArrives.current) {
          setBrought(true);
          arrive();
        }
        retryArrives.current = false;
      },
    );

    return () => {
      current = false;
    };
  }, [settled, token, attempt, arrive, navigate]);

  function change(next: View): void {
    const dead = next.kind === 'dead';
    setView(next);
    setBrought(dead);
    if (dead) {
      arrive();
    } else {
      setAnswered(true);
      arriveAtAnswer();
    }
  }

  if (session.status === 'unreachable') return <Unreachable signedIn={false} bare />;
  if (view.kind === 'unreachable') {
    return <Unreachable signedIn={session.status === 'signedIn'} retry={retry} bare />;
  }
  if (view.kind === 'loading') return <PendingPage />;

  return (
    <AuthPage
      bare
      end={
        session.status === 'signedIn' && view.kind !== 'dead' ? (
          <SignedInAs email={session.session.email} onSignOut={() => void signOut()} />
        ) : null
      }
    >
      {view.kind === 'dead' ? (
        <Dead brought={brought} headingRef={heading} />
      ) : (
        <Asking
          token={token}
          view={view}
          signedIn={session.status === 'signedIn'}
          answer={answered ? answer : null}
          brought={brought}
          headingRef={heading}
          onChange={change}
        />
      )}
      {unreached && <StillSignedIn />}
    </AuthPage>
  );
}

/** Unknown, switched off and replaced alike, with no organisation named. */
function Dead({
  brought,
  headingRef,
}: {
  brought: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="auth-heading">
        <h1 ref={headingRef} tabIndex={-1}>
          {t('requestToJoin.deadTitle')}
        </h1>
        <p role={brought ? undefined : 'status'}>{t('requestToJoin.deadLine')}</p>
      </div>
      <Link className="button" to="/">
        {t('requestToJoin.goHome')}
      </Link>
    </>
  );
}

function Asking({
  token,
  view,
  signedIn,
  answer,
  brought,
  headingRef,
  onChange,
}: {
  token: string;
  view: Exclude<View, { kind: 'loading' | 'dead' | 'unreachable' }>;
  signedIn: boolean;
  /** Where focus lands once Ask to join is answered; none when the page opened on its answer. */
  answer: RefObject<HTMLDivElement | null> | null;
  brought: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onChange: (next: View) => void;
}) {
  const { t } = useTranslation();
  const { preview } = view;
  const organisation = preview.organisation.name;

  return (
    <>
      <div className="auth-heading">
        <h1 ref={headingRef} tabIndex={-1}>
          {t('requestToJoin.title', { organisation })}
        </h1>
      </div>

      <OrganisationLine name={organisation} line={t('requestToJoin.requestLink')} />

      {view.kind === 'sent' && <Sent organisation={organisation} answer={answer} />}
      {view.kind === 'limited' && <Limited until={view.until} answer={answer} />}
      {view.kind === 'open' && !signedIn && <SignedOut token={token} organisation={organisation} />}
      {view.kind === 'open' && signedIn && preview.managed != null && (
        <ManagedBanner managed={preview.managed} alert />
      )}
      {view.kind === 'open' && signedIn && preview.managed == null && preview.standing != null && (
        <Standing preview={preview} answer={answer} brought={brought} />
      )}
      {view.kind === 'open' && signedIn && preview.managed == null && preview.standing == null && (
        <Ask token={token} preview={preview} onChange={onChange} />
      )}
    </>
  );
}

function SignedOut({ token, organisation }: { token: string; organisation: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Either way, the link is held so the sign-in or the new account comes back here.
  function go(to: '/sign-in' | '/register'): void {
    holdInvitation(token);
    navigate(to);
  }

  return (
    <>
      <p>{t('requestToJoin.signedOut', { organisation })}</p>
      <div className="auth-choices">
        <button className="button button-primary" type="button" onClick={() => go('/sign-in')}>
          {t('requestToJoin.signIn')}
        </button>
        <button className="button" type="button" onClick={() => go('/register')}>
          {t('requestToJoin.register')}
        </button>
      </div>
    </>
  );
}

function Ask({
  token,
  preview,
  onChange,
}: {
  token: string;
  preview: RequestLinkPreview;
  onChange: (next: View) => void;
}) {
  const { t } = useTranslation();
  const organisation = preview.organisation.name;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const asking = useRef(false);
  const [failed, setFailed] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const checks = useFormChecks(
    ['message'] as const,
    (_, value) =>
      requestMessageLength(value) > REQUEST_MESSAGE_MAXIMUM
        ? t('requestToJoin.messageLong', { count: REQUEST_MESSAGE_MAXIMUM })
        : null,
    () => document.getElementById('request-message')?.focus(),
  );
  const error = checks.errors.message ?? refused;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (asking.current || !checks.passes({ message })) return;

    asking.current = true;
    setBusy(true);
    setFailed(false);

    try {
      await api.askThroughRequestLink(token, message);
      onChange({ kind: 'sent', preview });
      // An account with no organisation now waits on this request; the session learns so.
      await refreshAccount().catch(() => {});
    } catch (problem) {
      asking.current = false;
      setBusy(false);
      settle(problem);
    }
  }

  function settle(problem: unknown): void {
    if (!(problem instanceof ApiError)) {
      setFailed(true);
      return;
    }

    if (problem.is('too_many_attempts')) {
      const until = lockLiftsAt(Number(problem.response?.headers.get('Retry-After')));
      onChange({ kind: 'limited', preview, until });
      return;
    }

    const standing = problem.is('already_a_member')
      ? 'member'
      : problem.is('join_request_waiting')
        ? 'waiting'
        : problem.is('join_request_cooling_off')
          ? 'cooling_off'
          : null;

    if (standing != null) {
      const until = problem.problem.until;
      onChange({
        kind: 'open',
        preview: {
          ...preview,
          standing,
          askAgainFrom: typeof until === 'string' ? until : preview.askAgainFrom,
        },
      });
      return;
    }

    if (problem.is('domain_managed')) {
      onChange({
        kind: 'open',
        preview: {
          ...preview,
          managed: {
            domain: problem.problem.domain ?? '',
            organisation: { id: '', name: problem.problem.organisation ?? '' },
            message: problem.problem.detail ?? '',
          },
        },
      });
      return;
    }

    if (problem.is('request_link_dead')) {
      onChange({ kind: 'dead' });
      return;
    }

    if (problem.is('validation_failed')) {
      setRefused(problem.fieldErrors().message ?? null);
      return;
    }

    setFailed(true);
  }

  return (
    <>
      {failed && (
        <div className="auth-notice" role="alert">
          <p className="auth-notice-title">{t('requestToJoin.failedTitle')}</p>
          <p>{t('requestToJoin.failedBody')}</p>
        </div>
      )}

      <form className="auth-form" noValidate onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor="request-message">
            <span className="auth-label-row">
              {t('requestToJoin.message')}
              <span className="auth-optional">{t('requestToJoin.optional')}</span>
            </span>
          </label>
          <textarea
            className={error == null ? 'input' : 'input input-wrong'}
            id="request-message"
            name="message"
            rows={4}
            value={message}
            disabled={busy}
            aria-invalid={error != null}
            aria-describedby={
              error == null ? 'request-message-help' : 'request-message-error request-message-help'
            }
            onBlur={(event) => checks.left('message', event.target.value)}
            onChange={(event) => {
              setMessage(event.target.value);
              setRefused(null);
              checks.edited('message', event.target.value);
            }}
          />
          {error != null && <FieldError id="request-message-error" message={error} />}
          <p className="field-help" id="request-message-help">
            {t('requestToJoin.messageHelp', {
              count: REQUEST_MESSAGE_MAXIMUM,
              length: requestMessageLength(message),
            })}
          </p>
        </div>

        <div className="auth-choices">
          <button className="button button-primary" type="submit" aria-busy={busy}>
            {busy ? t('requestToJoin.asking') : t('requestToJoin.ask')}
          </button>
          <p className="muted">{t('requestToJoin.whatTheySee', { organisation })}</p>
        </div>
      </form>
    </>
  );
}

function useLanding(): string {
  const session = useSessionState();

  return session.status === 'signedIn' ? landingFor(session.session.awaiting) : '/app';
}

type Answer = RefObject<HTMLDivElement | null> | null;

/** A notice that answers Ask to join takes focus in place of its button, and so is not also announced. */
function answering(answer: Answer, brought = false) {
  if (answer != null) return { ref: answer, tabIndex: -1 };
  return brought ? {} : { role: 'status' };
}

function Sent({ organisation, answer }: { organisation: string; answer: Answer }) {
  const { t } = useTranslation();
  const landing = useLanding();

  return (
    <>
      <div className="auth-notice" {...answering(answer)}>
        <p>{t('requestToJoin.sent', { organisation })}</p>
      </div>
      <Link className="button button-primary" to={landing}>
        {t('requestToJoin.carryOn')}
      </Link>
    </>
  );
}

function Limited({ until, answer }: { until: Date | null; answer: Answer }) {
  const { t } = useTranslation();
  const landing = useLanding();

  return (
    <>
      <div className="auth-notice" {...answering(answer)}>
        <p>
          {until == null
            ? t('requestToJoin.limitedLater')
            : fallsOnLaterDay(until)
              ? t('requestToJoin.limitedOnDay', {
                  day: formatDay(until, dateLocale()),
                  time: formatTimeOfDay(until, dateLocale()),
                })
              : t('requestToJoin.limited', { time: formatTimeOfDay(until, dateLocale()) })}
        </p>
      </div>
      <Link className="button" to={landing}>
        {t('requestToJoin.carryOn')}
      </Link>
    </>
  );
}

function Standing({
  preview,
  answer,
  brought,
}: {
  preview: RequestLinkPreview;
  answer: Answer;
  brought: boolean;
}) {
  const { t } = useTranslation();
  const landing = useLanding();
  const organisation = preview.organisation.name;
  const from = preview.askAgainFrom;
  const body =
    preview.standing === 'member'
      ? t('requestToJoin.member', { organisation })
      : preview.standing === 'waiting'
        ? t('requestToJoin.waiting', { organisation })
        : from == null
          ? t('requestToJoin.coolingOffLater', { organisation })
          : t('requestToJoin.coolingOff', {
              organisation,
              date: formatDay(from, dateLocale()),
            });

  return (
    <>
      <div className="auth-notice" {...answering(answer, brought)}>
        <p>{body}</p>
      </div>
      <Link className="button button-primary" to={landing}>
        {preview.standing === 'member'
          ? t('requestToJoin.open', { organisation })
          : t('requestToJoin.carryOn')}
      </Link>
    </>
  );
}
