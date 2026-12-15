import { ApiError, type SharedBudget } from '@soirely/api-client';
import { formatTimeOfDay } from '@soirely/domain';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { meshFor } from '../../mesh.ts';
import { offButton } from '../../offButton.ts';
import { GuestShell } from '../guest/GuestLayout.tsx';
import { TextAction } from '../guest/GuestParts.tsx';
import { PageLoading, PageUnreachable, Photo } from '../guest/Invitation.tsx';
import { retryAt, sharedView, updatedLine } from './sharedBudget.ts';
import './sharedBudget.css';

/** Shape only: whether a token opens anything is the API's answer. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,128}$/;
const PIECES = [1, 2, 3, 4, 5, 6, 7];

type Load =
  | { kind: 'loading' }
  | { kind: 'unreachable' }
  | { kind: 'gone' }
  | { kind: 'gate'; eventName: string; refusal: Refusal | null; tries: number }
  | { kind: 'shown'; share: SharedBudget };

/** `locked` names the time from Retry-After; `lockedSoon` had none it could use (sc-94's two 429 lines). */
type Refusal = { kind: 'wrong' } | { kind: 'locked'; until: Date } | { kind: 'lockedSoon' };

/** The page a payer, a client or a committee opens from a link, signed out, in the guest page A's frame (sc-94). */
export function SharedBudgetPage() {
  const { token } = useParams<{ token: string }>();
  const valid = token != null && TOKEN_SHAPE.test(token);

  return (
    <GuestShell token={null}>
      <div className="sh">{valid ? <Opening key={token} token={token} /> : <Gone />}</div>
    </GuestShell>
  );
}

function Opening({ token }: { token: string }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    api.openShare(token, null, { signal: controller.signal }).then(
      (opening) => {
        setRetrying(false);
        setLoad(
          opening.kind === 'share'
            ? { kind: 'shown', share: opening.share }
            : { kind: 'gate', eventName: opening.eventName, refusal: null, tries: 0 },
        );
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setRetrying(false);
        setLoad(answered(error));
      },
    );

    return () => controller.abort();
  }, [token, attempt]);

  function tryPassphrase(typed: string, eventName: string, tries: number): void {
    setBusy(true);
    api.openShare(token, typed).then(
      (opening) => {
        setBusy(false);
        setLoad(
          opening.kind === 'share'
            ? { kind: 'shown', share: opening.share }
            : { kind: 'gate', eventName, refusal: { kind: 'wrong' }, tries: tries + 1 },
        );
      },
      (error: unknown) => {
        setBusy(false);
        const next = answered(error);
        setLoad(next.kind === 'gate' ? { ...next, eventName, tries: tries + 1 } : next);
      },
    );
  }

  if (load.kind === 'gone') return <Gone />;
  if (load.kind === 'loading') return <PageLoading />;
  if (load.kind === 'unreachable')
    return (
      <PageUnreachable
        retrying={retrying}
        onRetry={() => {
          setRetrying(true);
          setAttempt((n) => n + 1);
        }}
      />
    );
  if (load.kind === 'gate')
    return (
      <Gate
        eventName={load.eventName}
        refusal={load.refusal}
        tries={load.tries}
        busy={busy}
        onTry={(typed) => tryPassphrase(typed, load.eventName, load.tries)}
      />
    );

  return <Shown share={load.share} />;
}

/** 404 is every link that opens nothing, alike (sc-94, Safety); 429 is a locked passphrase; anything else, the server was not reached. */
function answered(error: unknown): Load {
  if (error instanceof ApiError && error.status === 404) return { kind: 'gone' };
  if (error instanceof ApiError && error.status === 429) {
    const until = retryAt(Number(error.response?.headers.get('Retry-After')));

    return {
      kind: 'gate',
      eventName: '',
      refusal: until == null ? { kind: 'lockedSoon' } : { kind: 'locked', until },
      tries: 0,
    };
  }

  return { kind: 'unreachable' };
}

function Gone() {
  const { t } = useTranslation();

  return (
    <div className="gp-alone-wrap">
      <h1 className="sh-gone-title">{t('sharedBudget.goneTitle')}</h1>
      <p className="sh-gone-line">{t('sharedBudget.goneLine')}</p>
    </div>
  );
}

function Shown({ share }: { share: SharedBudget }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const view = sharedView(t, share, locale);
  const [failed, setFailed] = useState(false);
  const photo = failed ? null : share.event.cover;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="sh-columns">
      <section
        className={`sh-cover ev-card today-cover ${photo == null ? `is-${meshFor(share.event.id)}` : 'is-photo'}`}
        aria-labelledby="sh-h1"
      >
        {photo != null && <Photo cover={photo} onFail={() => setFailed(true)} />}
        <span className="ev-scrim" aria-hidden="true" />
        {photo == null &&
          PIECES.map((piece) => (
            <span key={piece} className={`gp-piece p${piece}`} aria-hidden="true" />
          ))}
        <div className="sh-cover-inner">
          <h1 ref={heading} id="sh-h1" className="sh-cover-title" tabIndex={-1}>
            {view.title}
          </h1>
          <p className="sh-cover-name">{view.name}</p>
          <p className="sh-cover-line">{updatedLine(t, share, locale)}</p>
        </div>
      </section>
      <div className="sh-rest">
        {view.label != null && <p className="sh-label">{view.label}</p>}
        <p className="sh-figure">{view.figure}</p>
        <p className="sh-sentence">{view.sentence}</p>
        {view.blocks.map((block, index) => (
          <section
            key={index}
            className={block.loose ? 'sh-block is-loose' : 'sh-block'}
            aria-labelledby={block.head == null ? undefined : `sh-block-${index}`}
          >
            {block.head != null && (
              <h2 id={`sh-block-${index}`} className="sh-h2">
                {block.head}
              </h2>
            )}
            <dl className="sh-rows">
              {block.rows.map((row, at) => (
                <div key={at} className="sh-row">
                  <dt>
                    <span className="sh-row-title">{row.title}</span>
                    {row.line != null && <span className="sh-row-line">{row.line}</span>}
                  </dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <div className="sh-print">
          <TextAction icon={<PrintLine />} onClick={() => window.print()}>
            {t('sharedBudget.print')}
          </TextAction>
        </div>
      </div>
    </div>
  );
}

/** The board's print stroke, beside its word, so hidden. */
function PrintLine() {
  return (
    <svg
      className="gp-line"
      width={18}
      height={18}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9V2h12v7" />
      <rect x={6} y={14} width={12} height={8} rx={1} />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    </svg>
  );
}

function Gate({
  eventName,
  refusal,
  tries,
  busy,
  onTry,
}: {
  eventName: string;
  refusal: Refusal | null;
  tries: number;
  busy: boolean;
  onTry: (typed: string) => void;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const error =
    refusal == null
      ? null
      : refusal.kind === 'wrong'
        ? t('sharedBudget.wrongPassphrase')
        : refusal.kind === 'locked'
          ? t('sharedBudget.tooMany', { time: formatTimeOfDay(refusal.until, dateLocale()) })
          : t('sharedBudget.tooManySoon');

  useEffect(() => field.current?.focus(), [tries]);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (busy) return;
    onTry(typed);
  }

  return (
    <div className="gp-alone-wrap sh-gate">
      {eventName !== '' && <p className="sh-gate-event">{eventName}</p>}
      <h1 className="sh-gate-title">{t('sharedBudget.asksTitle')}</h1>
      <p className="sh-gate-line">{t('sharedBudget.asksLine')}</p>
      <form className="sh-gate-form" noValidate onSubmit={submit}>
        <div className="sh-field">
          <label htmlFor="sh-passphrase">{t('sharedBudget.passphrase')}</label>
          <div className={error == null ? 'sh-box' : 'sh-box is-wrong'}>
            <input
              ref={field}
              id="sh-passphrase"
              type="password"
              value={typed}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={error != null}
              aria-describedby={error == null ? undefined : 'sh-passphrase-error'}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          {error != null && (
            <p key={tries} id="sh-passphrase-error" className="gp-error" role="alert">
              <Glyph name="alert" size={15} weight={2.2} />
              {error}
            </p>
          )}
        </div>
        <button
          type="submit"
          className="gp-filled"
          aria-busy={busy}
          {...offButton(busy, { dim: false })}
        >
          {t('sharedBudget.open')}
        </button>
      </form>
    </div>
  );
}
