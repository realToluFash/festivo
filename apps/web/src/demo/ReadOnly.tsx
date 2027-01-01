import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  Chevron,
  Dialog,
  RowWords,
  Tag,
  type Tell,
  TitleRow,
} from '../components/SettingsParts.tsx';
import { OfflineBox } from './DemoOffline.tsx';
import { EventsTop, NewEventWords } from '../components/EventsList.tsx';
import { EventsShell } from './EventParts.tsx';
import { EVENT_WORDS } from './events.ts';
import { type LegalLang, legalLang } from './legal.ts';
import { typedFor } from './newEvent.ts';
import { type FormHandle, NewEventForm } from './NewEventForm.tsx';
import { type Recovery, ENDED_EVENTS, kept, recoveryWords, typedOf } from './readOnlyRecovery.ts';
import { RecoveryLinks } from './RecoveryLinks.tsx';
import {
  type Email,
  ORGANISATION,
  type Page,
  type Refused,
  REFUSALS,
  REFUSED,
  RW,
  type Role,
  type Status,
  bannerOf,
  mailOf,
  owes,
  pageOf,
  type ReadOnlyStateName,
  readOnlyState,
  readOnlyStateOf,
  refuses,
  runsNormally,
  wayPastOf,
} from './readOnly.ts';
import { SIDEBAR_EVENTS } from './settings.ts';
import { useNamedIre } from './switcher.ts';
import { EVENTS } from './today.ts';
import { TodaySidebar } from './TodaySidebar.tsx';
import '../components/ruleNotices.css';
import './limitReached.css';
import './usageWarning.css';
import './readOnly.css';

const HOSTED =
  'The provider’s hosted page opens, as the Payment method card’s Update does (sc-3933).';
const LEAVES_MS = 200;
const TRIES_MS = 600;

type Where = 'banner' | 'refusal';

const isRefused = (page: Page): page is Refused => (REFUSED as readonly string[]).includes(page);

/** sc-3937: the past-due and read-only banners in the shell, Running normally beside each live event, and the refusal of new work. */
export function ReadOnly() {
  const [params] = useSearchParams();
  const name = readOnlyStateOf(params.get('state'));
  const state = readOnlyState(name);
  const page = pageOf(params.get('page')) ?? state.page;
  useNamedIre(state.recovery == null ? null : ORGANISATION);

  if (state.email != null)
    return (
      <BillingEmail key={name} email={state.email} role={state.role} phone={params.has('phone')} />
    );

  return (
    <EventsShell
      fit
      renderSide={(tell, covered) => (
        <TodaySidebar
          events={state.recovery == null ? SIDEBAR_EVENTS : ENDED_EVENTS}
          tell={tell}
          settings
          inert={covered}
        />
      )}
    >
      {(tell) => (
        <ReadOnlyPage
          key={state.recovery == null ? name : `${name}:${page}`}
          name={name}
          start={state.status}
          role={state.role}
          page={page}
          opens={state.opens}
          recovery={state.recovery}
          arrived={page !== state.page}
          lang={legalLang(params.get('lang') ?? '')}
          offline={params.has('offline')}
          tell={tell}
        />
      )}
    </EventsShell>
  );
}

function ReadOnlyPage({
  name,
  start,
  role,
  page,
  opens,
  recovery,
  arrived,
  lang,
  offline: startOffline,
  tell,
}: {
  name: ReadOnlyStateName;
  start: Status;
  role: Role;
  page: Page;
  opens: boolean;
  recovery: Recovery | null;
  /** By a link on the page before, as New event from Events, so nothing is typed or refused yet. */
  arrived: boolean;
  lang: LegalLang;
  offline: boolean;
  tell: Tell;
}) {
  const form = recovery != null && page === 'createEvent';
  const [given] = useState(() => (form ? kept.typed() : null));
  const [status, setStatus] = useState<Status>(() =>
    recovery != null && kept.active() ? 'paid' : start,
  );
  const handle = useRef<FormHandle>(null);
  const [leaving, setLeaving] = useState(false);
  const [offline, setOffline] = useState(startOffline);
  const [open, setOpen] = useState<Page | null>(
    isRefused(page) &&
      refuses(status) &&
      given == null &&
      (recovery == null || (!arrived && recovery.form === 'filled'))
      ? page
      : null,
  );
  const [notOpened, setNotOpened] = useState<Where | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const trying = useRef<number | undefined>(undefined);
  const banner = bannerOf(status, role);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(trying.current);
    },
    [],
  );

  useEffect(() => {
    if (form) kept.given();
  }, [form]);

  const words = recovery == null ? null : recoveryWords(lang);
  const follow = () => {
    if (handle.current != null) kept.keep(handle.current.leave());
  };
  const linksFor = (look: Where): ReactNode =>
    recovery != null &&
    role === 'manage' && (
      <RecoveryLinks look={look} sold={recovery.sold} lang={lang} onFollow={follow} />
    );

  const update = (where: Where) => {
    if (opens) {
      tell(HOSTED);
      return;
    }
    setNotOpened(null);
    window.clearTimeout(trying.current);
    trying.current = window.setTimeout(() => setNotOpened(where), TRIES_MS);
  };

  const pay = () => {
    window.clearTimeout(trying.current);
    setNotOpened(null);
    setOpen(null);
    setLeaving(true);
    if (recovery != null) kept.settle();
    timer.current = window.setTimeout(() => {
      setLeaving(false);
      setStatus('paid');
      tell(`${RW.paid} ${ORGANISATION} is active again.`);
    }, LEAVES_MS);
  };

  const work = (refused: Refused) => {
    if (refuses(status)) setOpen(refused);
    else tell(`${REFUSALS[refused].verb}: done, as today. Only read-only refuses new work.`);
  };

  return (
    <div className={form ? 'desk-page ev-page' : 'desk-page'}>
      <div className={form ? 'ev-wide ro-page' : 'ev-column ro-page'}>
        {offline && <OfflineBox onRetry={() => setOffline(false)} />}
        {banner != null && (
          <BillingBanner
            words={words?.banner ?? banner.words}
            update={banner.update && recovery == null}
            recovery={linksFor('banner')}
            leaving={leaving}
            notOpened={notOpened === 'banner'}
            onUpdate={() => update('banner')}
          />
        )}
        {recovery != null && form ? (
          <>
            <TitleRow title={EVENT_WORDS.newEvent} compact />
            <NewEventForm
              state={arrived ? null : 'whole'}
              gate={{
                organisation: ORGANISATION,
                typed: given ?? (arrived ? typedFor(null) : typedOf(recovery.form)),
                refuses: refuses(status),
                onRefused: () => setOpen('createEvent'),
                handle,
              }}
            />
          </>
        ) : (
          <PageBody
            name={name}
            page={page}
            rows={recovery == null ? ROWS : ENDED_ROWS}
            status={status}
            leaving={leaving}
            tell={tell}
            onWork={work}
          />
        )}
        <div className="lr-demo-only">
          <p>
            In the demo only. Status: <strong>{status}</strong>. Role:{' '}
            <strong>
              {role === 'manage'
                ? 'billing.read and billing.manage'
                : role === 'read'
                  ? 'billing.read only'
                  : 'no billing permission'}
            </strong>
            . The provider and the server are stood in for.{' '}
            <Link to="/demo#demo-page-37" onClick={kept.forget}>
              All the states
            </Link>
          </p>
          {owes(status) && (
            <button type="button" className="desk-text" onClick={pay}>
              The payment is made
            </button>
          )}
        </div>
      </div>
      {open === page && isRefused(page) && (
        <ReadOnlyRefusal
          refused={page}
          role={role}
          words={words}
          recovery={linksFor('refusal')}
          notOpened={notOpened === 'refusal'}
          onUpdate={() => update('refusal')}
          onBack={() => {
            window.clearTimeout(trying.current);
            setNotOpened(null);
            setOpen(null);
            if (form) requestAnimationFrame(() => handle.current?.focusCreate());
            else tell(`${REFUSALS[page].back}: the work is as it was.`);
          }}
        />
      )}
    </div>
  );
}

/** The two lines when the provider's hosted page does not open, as sc-3934's Update reads: its own alert region, no button, since the Update beside it is the retry. */
function NotOpened({ shown, boxed = false }: { shown: boolean; boxed?: boolean }) {
  const words = (
    <div className="rn-words">
      <p className="rn-title">{RW.notOpened}</p>
      <p className="rn-body">{RW.notOpenedLine}</p>
    </div>
  );
  return (
    <div
      className={boxed ? 'ro-not-opened rn-box is-attention' : 'ro-not-opened is-in-banner'}
      role="alert"
    >
      {shown &&
        (boxed ? (
          <>
            <span className="rn-mark" aria-hidden="true" />
            {words}
          </>
        ) : (
          words
        ))}
    </div>
  );
}

/** The shell's banner above the page's title: the sign-in rules' attention box, the AC's sentence as a polite status, and the white step for billing.manage. */
export function BillingBanner({
  words,
  update,
  leaving,
  notOpened = false,
  recovery = null,
  onUpdate,
}: {
  words: string;
  update: boolean;
  leaving: boolean;
  notOpened?: boolean;
  /** sc-222725's links, in place of Update payment method. */
  recovery?: ReactNode;
  onUpdate: () => void;
}) {
  return (
    <div
      className={
        leaving ? 'rn-box is-attention ro-banner is-leaving' : 'rn-box is-attention ro-banner'
      }
    >
      <span className="rn-mark" aria-hidden="true" />
      <div className="rn-main ro-banner-main">
        <p className="ro-banner-words" role="status">
          {words}
        </p>
        {update && (
          <>
            <button type="button" className="desk-step" onClick={onUpdate}>
              {RW.update}
            </button>
            <NotOpened shown={notOpened} />
          </>
        )}
        {recovery}
      </div>
    </div>
  );
}

function Running({ leaving }: { leaving: boolean }) {
  return (
    <span className={leaving ? 'desk-tag ro-running is-leaving' : 'desk-tag ro-running'}>
      <Glyph name="shield" size={13} weight={2.4} />
      {RW.running}
    </span>
  );
}

interface Row {
  name: string;
  line: string;
  phase: Parameters<typeof runsNormally>[1];
  kind: 'yes' | 'now' | 'waiting';
  word: string;
  opens: Page;
}

const ROWS: readonly Row[] = [
  {
    name: 'Ama & Kofi’s wedding',
    line: 'Saturday, Dec 12 · The Savoy, London',
    phase: 'live',
    kind: 'yes',
    word: 'Live',
    opens: 'eventView',
  },
  {
    name: 'Adébáyọ̀’s 60th birthday',
    line: 'Today · 18:00 to 23:00 · Shoreditch Town Hall, London',
    phase: 'happeningNow',
    kind: 'now',
    word: 'Happening now',
    opens: 'eventView',
  },
  {
    name: 'Q4 partner summit',
    line: 'Friday, Dec 4 · London',
    phase: 'draft',
    kind: 'waiting',
    word: 'Draft',
    opens: 'makeLive',
  },
];

const ENDED_ROWS: readonly Row[] = [
  {
    name: EVENTS.ireti.name,
    line: 'Saturday, Nov 14 · Hackney, London',
    phase: 'live',
    kind: 'yes',
    word: 'Live',
    opens: 'eventView',
  },
  {
    name: EVENTS.draft.name,
    line: 'Saturday, Jan 9',
    phase: 'draft',
    kind: 'waiting',
    word: 'Draft',
    opens: 'makeLive',
  },
];

function PageBody({
  name,
  page,
  rows,
  status,
  leaving,
  tell,
  onWork,
}: {
  name: ReadOnlyStateName;
  page: Page;
  rows: readonly Row[];
  status: Status;
  leaving: boolean;
  tell: Tell;
  onWork: (refused: Refused) => void;
}) {
  const running = runsNormally(status, 'live');
  const live = rows.find((row) => row.phase === 'live')!;
  const draft = rows.find((row) => row.phase === 'draft')!;

  if (page === 'events')
    return (
      <div>
        <EventsTop
          newEvent={
            <Link className="ev-new" to={`/demo/read-only?state=${name}&page=createEvent`}>
              <NewEventWords />
            </Link>
          }
        />
        <ul className="desk-rows ro-rows">
          {rows.map((row) => (
            <li key={row.name}>
              <Link
                className="desk-row ev-row"
                to={`/demo/read-only?state=${name}&page=${row.opens}`}
              >
                <span className="ro-thumb" aria-hidden="true" />
                <RowWords
                  title={row.name}
                  tag={
                    <>
                      <Tag kind={row.kind} word={row.word} />
                      {runsNormally(status, row.phase) && <Running leaving={leaving} />}
                    </>
                  }
                  lines={[row.line]}
                />
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );

  if (page === 'eventView' || page === 'guests')
    return (
      <div className="ro-body">
        <TitleRow title={page === 'guests' ? 'Guests' : live.name} />
        <p className="ro-tags">
          <Tag kind="yes" word="Live" />
          {running && <Running leaving={leaving} />}
        </p>
        <p className="desk-line">
          {page === 'guests' ? `${live.name} · ${live.line.split(' · ')[0]}` : live.line}
        </p>
        <div className="ro-actions">
          {(page === 'guests' ? ['Add guest', 'Import'] : ['Send a message']).map((verb) => (
            <button
              key={verb}
              type="button"
              className="button"
              onClick={() => tell(`${verb}: works as before. A live event is never refused.`)}
            >
              <span className="button-label">{verb}</span>
            </button>
          ))}
        </div>
      </div>
    );

  const refusal = REFUSALS[page];

  return (
    <div className="ro-body">
      <TitleRow title={refusal.on} />
      <p className="desk-line">
        {page === 'invite'
          ? `Settings · Members · ${ORGANISATION}`
          : page === 'createEvent'
            ? 'The New event form, filled in'
            : `${draft.name} · ${draft.line.split(' · ')[0]} · Draft`}
      </p>
      <p className="desk-line">The page the work is made on, as a shell.</p>
      <div className="ro-actions">
        <button type="button" className="button button-primary" onClick={() => onWork(page)}>
          <span className="button-label">{refusal.verb}</span>
        </button>
      </div>
    </div>
  );
}

/** sc-3930's parts in its order: what happened, what is safe, the way past, and the one way back. */
export function ReadOnlyRefusal({
  refused,
  role,
  safe,
  words = null,
  recovery = null,
  notOpened = false,
  onUpdate,
  onBack,
}: {
  refused: Refused;
  role: Role;
  safe?: string | undefined;
  /** sc-222725's refusal, in the language asked for. */
  words?: ReturnType<typeof recoveryWords> | null;
  recovery?: ReactNode;
  notOpened?: boolean;
  onUpdate: () => void;
  onBack: () => void;
}) {
  const refusal = REFUSALS[refused];
  const form = refused === 'createEvent';

  return (
    <Dialog
      title={words?.title(ORGANISATION) ?? RW.title(ORGANISATION)}
      verb={null}
      cancel={false}
      onDismiss={onBack}
      onConfirm={onBack}
    >
      <div className={words == null ? 'lr lr-hard-limit' : 'lr lr-hard-limit ro-refusal'}>
        <p className="lr-safe">
          <Glyph name="shield" size={16} weight={2.2} />
          {safe ?? (form ? words?.safe : null) ?? refusal.safe}
        </p>
        {wayPastOf(role, 'web') === 'pay' && words != null ? (
          recovery
        ) : wayPastOf(role, 'web') === 'pay' ? (
          <div className="ro-way-past">
            <div className="lr-plan">
              <button type="button" className="button button-primary" onClick={onUpdate}>
                <span className="button-label">{RW.update}</span>
              </button>
            </div>
            <NotOpened shown={notOpened} boxed />
          </div>
        ) : (
          <p className="desk-line is-ink">{words?.ask ?? RW.ask}</p>
        )}
        <div className="lr-back">
          <button type="button" className="button" onClick={onBack}>
            <span className="button-label">{(form ? words?.back : null) ?? refusal.back}</span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function BillingEmail({ email, role, phone }: { email: Email; role: Role; phone: boolean }) {
  const mail = mailOf(email, role);
  const [told, setTold] = useState(false);

  return (
    <div className="uw-mail-page">
      {mail != null && (
        <div className={phone ? 'uw-mail uw-mail-phone' : 'uw-mail'}>
          <div className="uw-mail-top">
            <p className="uw-mail-subject">{mail.subject}</p>
            <p className="demo-muted">
              From [Soirely] · To {role === 'read' ? 'Tunde Bello' : 'Folake Adeyemi'}
            </p>
          </div>
          <article className="uw-mail-body" aria-label={mail.subject}>
            <h1>{ORGANISATION}</h1>
            {mail.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            {mail.update && (
              <a
                className="uw-mail-button"
                href="/demo/read-only"
                onClick={(click) => {
                  click.preventDefault();
                  setTold(true);
                }}
              >
                {RW.update}
              </a>
            )}
            <p className="demo-muted">[Footer, as on sc-5937’s email]</p>
          </article>
        </div>
      )}
      <div className="uw-demo-only">
        <p>
          The demo only. Each email goes once, to people with billing.read: past due, read-only and
          paid. Its body is its banner’s words.
        </p>
        <p role="status">{told ? HOSTED : ''}</p>
        <Link className="desk-text" to="/demo#demo-page-37">
          All the states
        </Link>
      </div>
    </div>
  );
}
