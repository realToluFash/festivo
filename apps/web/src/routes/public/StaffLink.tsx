import {
  ApiError,
  type ClosedStaffLink,
  type OpenStaffLink,
  type StaffLinkWindow,
} from '@soirely/api-client';
import { formatWallClock, wallOfZoned } from '@soirely/domain';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';

import { api } from '../../api.ts';
import { Brand } from '../../components/Brand.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { restoreSession } from '../../session.ts';
import {
  ownShiftLine,
  type Refusal,
  RefusedLine,
  type SignInThen,
  useCantMakeIt,
} from './CantMakeIt.tsx';
import { StaffLinkSignIn } from './StaffLinkSignIn.tsx';
import './staffLink.css';

type Load =
  | { kind: 'asking' }
  | { kind: 'gone' }
  | { kind: 'failed'; words: string | null }
  | { kind: 'shown'; window: StaffLinkWindow };

/** /w/:token (sc-3912): a person's own link to their shift, on any browser, with no sign-in. */
export function StaffLinkPage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();

  return <StaffLink key={token} token={token} asking={params.get('ask')} at={params.get('at')} />;
}

function StaffLink({
  token,
  asking,
  at,
}: {
  token: string;
  asking: string | null;
  at: string | null;
}) {
  const [load, setLoad] = useState<Load>({ kind: 'asking' });
  // A press made signed out (sc-112434): signing in first, then back to that shift's question, or to the marked shift.
  const [signingIn, setSigningIn] = useState<{ id: string; then: SignInThen } | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  // Can't make it's question, held here so it outlives a reload of the page under it (sc-115840).
  const [question, setQuestion] = useState<string | null>(asking);

  useEffect(() => {
    let current = true;
    // Whoever this browser's cookie signs in reads the link: its own account goes on, another is told whose it is.
    const ask = (seen: boolean) =>
      restoreSession()
        .then(() => api.staffLinkWindow(token, seen))
        .then(
          (window) => current && setLoad({ kind: 'shown', window }),
          (error: unknown) => {
            if (!current) return;
            if (error instanceof ApiError && error.status === 404) setLoad({ kind: 'gone' });
            else
              setLoad({
                kind: 'failed',
                words:
                  error instanceof ApiError && error.status === 429
                    ? (error.problem.detail ?? null)
                    : null,
              });
          },
        );
    const seenNow = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', seenNow);
      void ask(true);
    };

    if (document.visibilityState === 'visible') void ask(true);
    else {
      void ask(false);
      document.addEventListener('visibilitychange', seenNow);
    }

    return () => {
      current = false;
      document.removeEventListener('visibilitychange', seenNow);
    };
  }, [token]);

  // Signed in by the code: read again, so the link answers as the account's own.
  const reread = () =>
    api.staffLinkWindow(token, false).then(
      (window) => setLoad({ kind: 'shown', window }),
      () => setLoad({ kind: 'failed', words: null }),
    );

  const closed = load.kind === 'shown' && isClosed(load.window) ? load.window : null;

  // A question still open when the link ends closes as a press refused then would; when the link no longer lists shifts, it closes with nothing said.
  const [settled, setSettled] = useState(load);
  if (settled !== load) {
    setSettled(load);
    const window = load.kind === 'shown' ? load.window : null;
    if (question != null && window?.state === 'ended') {
      setRefusal('over');
      setQuestion(null);
    } else if (
      question != null &&
      (window == null || (window.state !== 'open' && !isClosed(window)))
    )
      setQuestion(null);
  }

  const signInFirst = (id: string, then: SignInThen) => {
    setSigningIn({ id, then });
    setQuestion(then === 'ask' ? id : null);
  };

  if (closed != null && signingIn != null && closed.reader !== 'yours')
    return (
      <StaffLinkSignIn
        token={token}
        link={signInOf(closed)}
        back={`/w/${token}?${signingIn.then}=${encodeURIComponent(signingIn.id)}`}
        refusal={refusal}
        onRefusal={setRefusal}
        onGone={() => setLoad({ kind: 'gone' })}
        onSignedIn={reread}
      />
    );

  if (closed != null)
    return (
      <ClosedLink
        token={token}
        link={closed}
        question={question}
        onQuestion={setQuestion}
        at={signingIn == null ? at : signingIn.then === 'at' ? signingIn.id : null}
        refusal={refusal}
        onRefusal={setRefusal}
        onSignInFirst={signInFirst}
        onMarked={(shiftId, cantMakeIt) =>
          setLoad({
            kind: 'shown',
            window: {
              ...closed,
              shifts: closed.shifts.map((one) =>
                one.id === shiftId ? { ...one, cantMakeIt } : one,
              ),
            },
          })
        }
        onReload={() => void reread()}
      />
    );

  if (load.kind === 'shown' && load.window.state === 'open')
    return (
      <StaffLinkSignIn
        token={token}
        link={load.window}
        question={question}
        onQuestion={setQuestion}
        refusal={refusal}
        onRefusal={setRefusal}
        onGone={() => setLoad({ kind: 'gone' })}
        onSignedIn={reread}
      />
    );

  return (
    <main id="content" className="wl">
      <header className="wl-bar">
        <span className="wl-brand">
          <Brand />
        </span>
      </header>
      <div className="wl-column">
        <RefusedLine refusal={refusal} />
        <Shown load={load} />
      </div>
    </main>
  );
}

function Shown({ load }: { load: Load }) {
  const { t } = useTranslation();

  if (load.kind === 'asking') return null;
  if (load.kind === 'failed')
    return (
      <p className="wl-card" role="alert">
        {load.words ?? t('staffLink.failed')}
      </p>
    );
  if (load.kind === 'gone')
    return (
      <Ended
        title={t('staffLink.goneTitle')}
        body={t('staffLink.goneBody')}
        next={t('staffLink.goneNext')}
        foot={t('staffLink.foot')}
        over
      />
    );
  if (load.window.state === 'ended')
    return (
      <Ended
        title={t('staffLink.endedTitle')}
        body={t('staffLink.endedBody')}
        next={t('staffLink.endedNext')}
        foot={t('staffLink.foot')}
        over
      />
    );
  if (load.window.state === 'not_yet') {
    const locale = dateLocale();
    const wall = load.window.from == null ? null : wallOfZoned(load.window.from);

    return (
      <Ended
        title={
          wall == null
            ? t('staffLink.noShiftTitle')
            : t('staffLink.notYetTitle', {
                time: formatWallClock(wall, locale),
                day: wallDayLong(wall, locale),
              })
        }
        body={t('staffLink.notYetBody')}
        next={t('staffLink.notYetNext')}
        foot={t('staffLink.notYetFoot')}
      />
    );
  }

  return null;
}

function isClosed(window: StaffLinkWindow): window is ClosedStaffLink {
  return window.state === 'not_yet' && window.from != null;
}

/** The sign-in on the way to a press shows what an open link's does. */
function signInOf(link: ClosedStaffLink): OpenStaffLink {
  return {
    state: 'open',
    event: link.event,
    job: link.job,
    mobile: link.mobile,
    reader: link.reader,
    name: link.name,
    signedOutAt: null,
    timeZone: null,
    pastAccess: false,
  };
}

/** Before the link opens (sc-112434): the page as sc-3912 has it, with a Your shifts card under it, each shift with Can't make it. */
function ClosedLink({
  token,
  link,
  question,
  onQuestion,
  at,
  refusal,
  onRefusal,
  onSignInFirst,
  onMarked,
  onReload,
}: {
  token: string;
  link: ClosedStaffLink;
  question: string | null;
  onQuestion: (shiftId: string | null) => void;
  at: string | null;
  refusal: Refusal | null;
  onRefusal: (refusal: Refusal | null) => void;
  onSignInFirst: (shiftId: string, then: SignInThen) => void;
  onMarked: (shiftId: string, cantMakeIt: boolean) => void;
  onReload: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const wall = wallOfZoned(link.from);
  const { acts, notice, layer } = useCantMakeIt({
    token,
    organisation: link.organisation ?? '',
    longEvent: link.longEvent,
    signedIn: link.reader === 'yours',
    shifts: link.shifts,
    question: link.reader === 'yours' ? question : null,
    onQuestion,
    at: link.reader === 'yours' ? at : null,
    refusal,
    onRefusal,
    onSignInFirst,
    onMarked,
    onReload,
  });

  return (
    <main id="content" className="wl">
      <header className="wl-bar">
        <span className="wl-brand">
          <Brand />
        </span>
      </header>
      <div className="wl-column">
        {notice}
        <div className="wl-card">
          <h1 className="wl-title">
            {t('staffLink.notYetTitle', {
              time: formatWallClock(wall, locale),
              day: wallDayLong(wall, locale),
            })}
          </h1>
          <p>{t('staffLink.notYetBody')}</p>
          <p>{t('staffLink.notYetNext')}</p>
        </div>
        {link.shifts.length > 0 && (
          <section className="wl-card" aria-labelledby="cm-shifts">
            <h2 id="cm-shifts" className="cm-heading">
              {t('staffLink.cantMakeIt.yourShifts')}
            </h2>
            <ul className="cm-shifts">
              {link.shifts.map((one) => (
                <li key={one.id} className="cm-shift">
                  <p className="cm-job">{one.job}</p>
                  <p className="cm-time">{ownShiftLine(one, link.longEvent, locale, t)}</p>
                  {acts(one)}
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="wl-foot">{t('staffLink.notYetFoot')}</p>
      </div>
      {layer}
    </main>
  );
}

function Ended({
  title,
  body,
  next,
  foot,
  over = false,
}: {
  title: string;
  body: string;
  next: string;
  foot: string;
  /** Their access is over, so the way to delete the account is here and no longer on their night (sc-206806). */
  over?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="wl-card">
        <h1 className="wl-title">{title}</h1>
        <p>{body}</p>
        <p>{next}</p>
        {over && (
          <p>
            <Link className="myn-delete-link" to="/delete-account">
              {t('deleteAccount.public.title')}
            </Link>
          </p>
        )}
      </div>
      <p className="wl-foot">{foot}</p>
    </>
  );
}

/** "Saturday, Oct 24", for the wall-clock day the link opens on in the event's zone. */
function wallDayLong(wall: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${wall.slice(0, 10)}T00:00Z`));
}
