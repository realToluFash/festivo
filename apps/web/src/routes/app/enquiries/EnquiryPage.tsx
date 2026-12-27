import {
  ApiError,
  ENQUIRY_LOST_REASONS,
  type Enquiry,
  type EnquiryLostReason,
  type EnquiryNote,
  type EnquiryPerson,
  type Membership,
} from '@soirely/api-client';
import {
  enquiryLength,
  enquiryLostLine,
  enquiryLostLineTooLong,
  enquiryNoteProblem,
  ENQUIRY_LOST_LINE_MOST,
  ENQUIRY_NOTE_MOST,
  readerZoneOf,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { api } from '../../../api.ts';
import { Broken, Crumb, EditText, Quiet } from '../../../components/EventPageParts.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import {
  Ask,
  Head,
  Mark,
  RowWords,
  TextAction,
  TitleRow,
} from '../../../components/SettingsParts.tsx';
import { Toast } from '../../../components/Toast.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { useServerNow } from '../../../serverNow.ts';
import { can, useSession } from '../../../session.ts';
import { newEventFrom } from '../events/FromEnquiry.tsx';
import {
  BookConsultation,
  CancelConsultation,
  CloseLostCancels,
  type ConsultationPanel,
  ConsultationsCard,
  LeaderReadsNotice,
} from './Consultations.tsx';
import { cancelledByLost } from './consultationWords.ts';
import { DeleteFoot, ErasedChip, WarningNote, useDelete } from './EnquiryErase.tsx';
import { AssignedSelect, EnquiryForm, NoteCounter } from './EnquiryForm.tsx';
import { type FormTyped, blankTyped, counts, fieldsOf, typedOf } from './enquiryForm.ts';
import {
  LIST,
  changedWords,
  dayWords,
  enquiryPath,
  hasEnquiries,
  moneyWords,
  monthWords,
  shortDay,
  shownPhone,
  whatsAppLink,
} from './enquiryWords.ts';
import { TellOffer, TellPanel } from './TellClient.tsx';
import './enquiries.css';
import './enquiryEvent.css';

type Arrived = { id: string; notice: string | null; key: string };

function noticeOf(state: unknown): string | null {
  const notice = (state as { notice?: unknown } | null)?.notice;

  return typeof notice === 'string' ? notice : null;
}

/** ?tell= from a move or cancel notification (sc-37133): that row outlined with Tell {client} focused, and the bell's words when the bell opened it. The bell pressed again on this page arrives again, over the enquiry fetched for it; the page's own navigations, which carry no notice, do not. */
function arrivedOf(
  id: string | null,
  location: { state: unknown; key: string },
  enquiry: Enquiry,
): Arrived | null {
  if (id == null || !enquiry.consultations.some((one) => one.id === id && one.told != null))
    return null;
  return { id, notice: noticeOf(location.state), key: location.key };
}

type Said = 'saved' | 'closed' | 'reopened' | 'booked' | 'changed' | 'cancelled';

/** Why the page says first that nothing changed: Create event, Reopen or Close as lost met an enquiry that had moved on (sc-31232). */
type Refused = 'notOpen' | 'notReopened' | 'notClosed';

function refusedOf(state: unknown): Refused | null {
  return (state as { refused?: unknown } | null)?.refused === 'notOpen' ? 'notOpen' : null;
}

function saidOf(state: unknown): Said | null {
  const said = (state as { said?: unknown } | null)?.said;

  return said === 'saved' || said === 'closed' || said === 'reopened' ? said : null;
}

/** Owners and Admins manage every enquiry, as the API's viewer does: whoever holds organisation.manage. */
function managesIn(session: ReturnType<typeof useSession>): boolean {
  return can(session, 'organisation.manage');
}

function Gate({ children }: { children: (organisation: Membership) => ReactNode }) {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!hasEnquiries(organisation)) return <Navigate to="/app/events" replace />;

  return children(organisation);
}

function FormPage({
  title,
  back,
  name,
  children,
}: {
  title: string;
  back: string;
  name: string | null;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { bell } = useDeskTop();
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-page">
        <div className="ev-wide" inert={covered}>
          <Crumb to={back} back={name ?? t('enquiries.title')} name={null}>
            {bell}
          </Crumb>
          <TitleRow title={title} compact />
          {children}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

/** New enquiry (sc-31226): the client's own words become the first note, by whoever takes the call. */
export function NewEnquiry() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const manages = managesIn(session);

  return (
    <Gate>
      {(organisation) => (
        <FormPage title={t('enquiries.form.newTitle')} back={LIST} name={null}>
          <EnquiryForm
            key={organisation.id}
            organisation={organisation}
            start={blankTyped(organisation, null)}
            was={null}
            manages={manages}
            onSave={async (typed: FormTyped) => {
              const mind = typed.mind.trim();
              const made = await api.createEnquiry(organisation.id, {
                ...fieldsOf(typed),
                note: mind === '' ? null : typed.mind,
                assignedTo: manages ? typed.assignedTo : null,
              });
              void navigate(enquiryPath(made.id), { state: { said: 'saved' } });
            }}
            onCancel={() => void navigate(LIST)}
          />
        </FormPage>
      )}
    </Gate>
  );
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'gone' }
  | { kind: 'loaded'; enquiry: Enquiry };

function useEnquiry(organisationId: string, id: string) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api.enquiry(organisationId, id).then(
      (enquiry) => current && setLoad({ kind: 'loaded', enquiry }),
      (error: unknown) =>
        current &&
        setLoad(
          error instanceof ApiError && error.status === 404 ? { kind: 'gone' } : { kind: 'failed' },
        ),
    );

    return () => {
      current = false;
    };
  }, [organisationId, id, attempt]);

  return {
    load,
    put: (enquiry: Enquiry) => setLoad({ kind: 'loaded', enquiry }),
    retry: () => {
      setLoad({ kind: 'loading' });
      setAttempt((n) => n + 1);
    },
  };
}

/** Edit on an enquiry's page: the same form, filled, without What they have in mind, which is a note by then. */
export function EditEnquiry() {
  return (
    <Gate>{(organisation) => <EditOf key={organisation.id} organisation={organisation} />}</Gate>
  );
}

function EditOf({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const { enquiryId = '' } = useParams();
  const navigate = useNavigate();
  const session = useSession();
  const { load, retry } = useEnquiry(organisation.id, enquiryId);
  const back = enquiryPath(enquiryId);

  if (load.kind === 'loading') return null;
  if (load.kind === 'gone')
    return (
      <EnquiryShell back={LIST} name={null}>
        <NotHere />
      </EnquiryShell>
    );
  if (load.kind === 'failed')
    return (
      <EnquiryShell back={LIST} name={null}>
        <LoadFailed onRetry={retry} />
      </EnquiryShell>
    );

  const was = load.enquiry;

  return (
    <FormPage title={t('enquiries.form.editTitle')} back={back} name={was.clientName}>
      <EnquiryForm
        organisation={organisation}
        start={typedOf(was, organisation)}
        was={was}
        manages={managesIn(session)}
        onSave={async (typed) => {
          await api.editEnquiry(organisation.id, was.id, fieldsOf(typed));
          void navigate(back, { state: { said: 'saved' } });
        }}
        onCancel={() => void navigate(back)}
      />
    </FormPage>
  );
}

function EnquiryShell({
  back,
  name,
  children,
}: {
  back: string;
  name: string | null;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { bell } = useDeskTop();
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-page">
        <div className="ev-wide enq-page con-page" inert={covered}>
          <Crumb to={back} back={t('enquiries.title')} name={name}>
            {bell}
          </Crumb>
          {children}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

function NotHere() {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="enq-gone">
      <h1 ref={heading} className="desk-title" tabIndex={-1}>
        {t('enquiries.page.notFoundTitle')}
      </h1>
      <p className="desk-line">{t('enquiries.page.notFoundLine')}</p>
      <Link className="desk-text" to={LIST}>
        <Glyph name="back" size={17} weight={2.4} />
        {t('enquiries.page.backTo')}
      </Link>
    </div>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <Broken
      action={
        <button type="button" className="button button-primary" onClick={onRetry}>
          {t('enquiries.tryAgain')}
        </button>
      }
    >
      {t('enquiries.page.loadFailed')}
    </Broken>
  );
}

/** An enquiry's page (sc-31226): Reach them, About the event, Assigned to, Notes, and Close as lost or, once lost, Reopen. */
export function EnquiryPage() {
  return (
    <Gate>{(organisation) => <PageOf key={organisation.id} organisation={organisation} />}</Gate>
  );
}

function PageOf({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const { enquiryId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { load, put, retry } = useEnquiry(organisation.id, enquiryId);
  const [said, setSaid] = useState<Said | null>(() => saidOf(location.state));
  const [cameRefused] = useState(() => refusedOf(location.state));
  const [fetchedFor, setFetchedFor] = useState(location.key);
  const bellAt = useRef(location.key);

  useEffect(() => {
    if (bellAt.current === location.key) return;
    bellAt.current = location.key;
    if (noticeOf(location.state) == null || !location.search.includes('tell=')) return;
    const key = location.key;
    api.enquiry(organisation.id, enquiryId).then(
      (fresh) => {
        if (bellAt.current !== key) return;
        put(fresh);
        setFetchedFor(key);
      },
      () => bellAt.current === key && retry(),
    );
  }, [location, organisation.id, enquiryId, put, retry]);

  useEffect(() => {
    if (saidOf(location.state) == null && refusedOf(location.state) == null) return;
    void navigate({ pathname: location.pathname }, { replace: true, state: null });
  }, [location, navigate]);

  const name =
    load.kind !== 'loaded'
      ? null
      : load.enquiry.erasedAt == null
        ? load.enquiry.clientName
        : t('enquiries.erase.erasedEnquiry');

  return (
    <EnquiryShell back={LIST} name={name}>
      {load.kind === 'failed' ? (
        <LoadFailed onRetry={retry} />
      ) : load.kind === 'gone' ? (
        <NotHere />
      ) : load.kind === 'loaded' ? (
        <Loaded
          organisationId={organisation.id}
          organisationName={organisation.name}
          enquiry={load.enquiry}
          onChanged={(enquiry, now) => {
            put(enquiry);
            if (now != null) setSaid(now);
          }}
          onReload={retry}
          fetchedFor={fetchedFor}
          cameRefused={cameRefused}
        />
      ) : null}
      {said != null && (
        <Toast
          key={said}
          words={
            {
              saved: t('enquiries.form.saved'),
              closed: t('enquiries.page.closed'),
              reopened: t('enquiries.page.reopened'),
              booked: t('enquiries.consultations.booked'),
              changed: t('enquiries.consultations.changed'),
              cancelled: t('enquiries.consultations.cancelledSaid'),
            }[said]
          }
          onClose={() => setSaid(null)}
        />
      )}
    </EnquiryShell>
  );
}

function StatusMark({ lost }: { lost: boolean }) {
  return (
    <svg
      className="enq-mark"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      {lost ? (
        <>
          <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
          <path d="M3 13 13 3" strokeLinecap="round" />
        </>
      ) : (
        <circle cx="8" cy="8" r="5.6" />
      )}
    </svg>
  );
}

const NARROW = '(width <= 40rem)';

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW).matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(NARROW);
    const on = () => setNarrow(list.matches);
    list.addEventListener('change', on);

    return () => list.removeEventListener('change', on);
  }, []);

  return narrow;
}

function Loaded({
  organisationId,
  organisationName,
  enquiry,
  onChanged,
  onReload,
  fetchedFor,
  cameRefused,
}: {
  organisationId: string;
  organisationName: string;
  enquiry: Enquiry;
  onChanged: (enquiry: Enquiry, said: Said | null) => void;
  onReload: () => void;
  fetchedFor: string;
  cameRefused: Refused | null;
}) {
  const narrow = useNarrow();
  const manages = managesIn(useSession());
  const deleting = useDelete({ organisationId, enquiry, stacks: narrow, onWon: onReload });

  return enquiry.erasedAt == null ? (
    <LiveLoaded
      organisationId={organisationId}
      organisationName={organisationName}
      enquiry={enquiry}
      narrow={narrow}
      manages={manages}
      deleting={deleting}
      onChanged={onChanged}
      fetchedFor={fetchedFor}
      cameRefused={cameRefused}
    />
  ) : (
    <ErasedLoaded enquiry={enquiry} manages={manages} deleting={deleting} />
  );
}

type Deleting = ReturnType<typeof useDelete>;

function LiveLoaded({
  organisationId,
  organisationName,
  enquiry,
  narrow,
  manages,
  deleting,
  onChanged,
  fetchedFor,
  cameRefused,
}: {
  organisationId: string;
  organisationName: string;
  enquiry: Enquiry;
  narrow: boolean;
  manages: boolean;
  deleting: Deleting;
  onChanged: (enquiry: Enquiry, said: Said | null) => void;
  fetchedFor: string;
  cameRefused: Refused | null;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [closing, setClosing] = useState(false);
  const [panel, setPanel] = useState<ConsultationPanel | null>(null);
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const [failed, setFailed] = useState(false);
  const [notOpen, setNotOpen] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(cameRefused);
  const title = useRef<HTMLHeadingElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [arrived, setArrived] = useState(() =>
    arrivedOf(searchParams.get('tell'), location, enquiry),
  );
  const [arrivedAt, setArrivedAt] = useState(fetchedFor);
  if (arrivedAt !== fetchedFor) {
    const again = arrivedOf(searchParams.get('tell'), location, enquiry);
    setArrivedAt(fetchedFor);
    if (again?.notice != null) setArrived(again);
  }
  const zone = readerZoneOf(useSession().timezone);
  const lost = enquiry.lost;
  const edits = enquiry.may.edit;
  const booking = panel?.kind === 'book';
  const telling = panel?.kind === 'tell' || panel?.kind === 'offer';
  const told =
    panel?.kind === 'tell' || panel?.kind === 'offer'
      ? (enquiry.consultations.find((one) => one.id === panel.id) ?? null)
      : null;

  useEffect(() => {
    if (arrived == null) title.current?.focus();
  }, [arrived]);

  async function change(
    send: () => Promise<Enquiry>,
    said: Said | null = null,
    raced: Refused | null = null,
  ): Promise<Enquiry | null> {
    setFailed(false);
    setNotOpen(false);
    setRefused(null);
    try {
      const next = await send();
      onChanged(next, said);

      return next;
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) throw error;
      if (raced != null && error instanceof ApiError && error.is('enquiry_has_event'))
        void becameEvent(raced);
      else setFailed(true);

      return null;
    }
  }

  async function becameEvent(raced: Refused): Promise<void> {
    setClosing(false);
    const now = await change(() => api.enquiry(organisationId, enquiry.id));
    if (now == null) return;
    setRefused(raced);
    window.setTimeout(() => title.current?.focus());
  }

  async function closeAsLost(reason: EnquiryLostReason, line: string | null): Promise<void> {
    const done = await change(
      () => api.closeEnquiryAsLost(organisationId, enquiry.id, reason, line),
      'closed',
      'notClosed',
    );
    if (done == null) return;
    setClosing(false);
    window.setTimeout(() => title.current?.focus());
  }

  function reopen(): void {
    void change(
      () => api.reopenEnquiry(organisationId, enquiry.id),
      'reopened',
      'notReopened',
    ).then((done) => done != null && window.setTimeout(() => closeButton.current?.focus()));
  }

  function keepOpen(): void {
    setClosing(false);
    window.setTimeout(() => closeButton.current?.focus());
  }

  const lostWords = (reason: EnquiryLostReason) =>
    t('enquiries.page.lostBecause', { reason: t(`enquiries.lostReasons.${reason}`) });

  const create =
    enquiry.status !== 'open' || lost != null ? null : enquiry.may.createEvent ? (
      <Link className="button button-primary enq-create" to={newEventFrom(enquiry.id)}>
        {t('enquiryEvent.createEvent')}
      </Link>
    ) : manages ? null : (
      <p className="desk-note enq-member-line">
        <Glyph name="info" size={17} weight={2.2} />
        {t('enquiryEvent.memberLine')}
      </p>
    );

  return (
    <>
      <header className="enq-made-head">
        <div className="enq-head enq-made-words">
          <h1 ref={title} className="desk-title" tabIndex={-1}>
            {enquiry.clientName}
          </h1>
          {enquiry.status === 'won' ? (
            <p className="enq-page-status">
              <Mark kind="yes" />
              {t('enquiryEvent.won')}
            </p>
          ) : (
            <p className={lost == null ? 'enq-page-status' : 'enq-page-status is-lost'}>
              <StatusMark lost={lost != null} />
              {lost == null ? t('enquiries.page.open') : lostWords(lost.reason)}
            </p>
          )}
        </div>
        {!narrow && create != null && <div className="enq-made-actions">{create}</div>}
      </header>
      {narrow && create}
      {refused != null && <Broken>{t(`enquiryEvent.${refused}`)}</Broken>}
      {enquiry.status === 'open' && enquiry.eventDeleted && (
        <Quiet>{t('enquiryEvent.eventDeleted')}</Quiet>
      )}
      {enquiry.status === 'won' && enquiry.event != null && (
        <section className="enq-made-card" aria-labelledby="enq-made-won">
          <h2 id="enq-made-won">{t('enquiryEvent.won')}</h2>
          <Link
            className="desk-text enq-became"
            to={`/app/events/${encodeURIComponent(enquiry.event.id)}`}
          >
            {t('enquiryEvent.became', { name: enquiry.event.name })}
            <Glyph name="chevron" size={16} weight={2.4} />
          </Link>
        </section>
      )}
      {notOpen && <Broken>{t('enquiries.consultations.notOpen')}</Broken>}
      {enquiry.erasesOn != null && (
        <WarningNote>
          {t('enquiries.erase.warning', { date: shortDay(enquiry.erasesOn, locale) })}
        </WarningNote>
      )}
      {failed && <Broken>{t('enquiries.page.changeFailed')}</Broken>}
      {lost != null && (
        <div className="enq-banner" role="note">
          <StatusMark lost />
          <div className="enq-banner-words">
            <p className="enq-banner-title">{lostWords(lost.reason)}</p>
            {lost.line != null && <p className="desk-line">{lost.line}</p>}
          </div>
          {edits && (
            <button type="button" className="button" onClick={reopen}>
              {t('enquiries.page.reopen')}
            </button>
          )}
        </div>
      )}
      {arrived?.notice != null && (
        <p className="tc-arrived" role="note">
          <Glyph name="bell" size={17} weight={2.2} />
          <span>{t('enquiries.tell.fromNotification', { words: arrived.notice })}</span>
        </p>
      )}
      {enquiry.readsAsLeader && <LeaderReadsNotice enquiry={enquiry} />}
      <div
        className={(closing || booking || telling) && !narrow ? 'enq-split is-docked' : 'enq-split'}
      >
        <div className="enq-sections" inert={closing && narrow}>
          <ReachThem enquiry={enquiry} />
          <AboutIt enquiry={enquiry} />
          <AssignedTo
            organisationId={organisationId}
            enquiry={enquiry}
            onPick={(assignedTo) =>
              void change(() => api.editEnquiry(organisationId, enquiry.id, { assignedTo }))
            }
          />
          <ConsultationsCard
            enquiry={enquiry}
            arrived={arrived}
            onOpen={(opened) => {
              setNotOpen(false);
              setClosing(false);
              setPanel(opened);
            }}
          />
          {!enquiry.readsAsLeader && (
            <Notes
              organisationId={organisationId}
              enquiry={enquiry}
              onChanged={(next) => onChanged(next, null)}
            />
          )}
          {lost == null && enquiry.status === 'open' && edits && (
            <div className="enq-foot">
              <button
                ref={closeButton}
                type="button"
                className="button enq-lose"
                aria-expanded={closing}
                onClick={() => {
                  setPanel(null);
                  setClosing(true);
                }}
              >
                {t('enquiries.page.closeAsLost')}
              </button>
            </div>
          )}
          <DeleteFoot enquiry={enquiry} manages={manages} onOpen={deleting.open} />
        </div>
        {closing && (
          <CloseAsLost
            docked={!narrow}
            cancels={cancelledByLost(enquiry.consultations)}
            onKeep={keepOpen}
            onClose={closeAsLost}
          />
        )}
        {panel?.kind === 'book' && (
          <BookConsultation
            key={panel.change?.id ?? 'new'}
            organisationId={organisationId}
            enquiry={enquiry}
            change={panel.change}
            onClose={() => setPanel(null)}
            onDone={(next) => {
              const id =
                panel.change?.id ??
                next.consultations.find(
                  (one) => !enquiry.consultations.some((was) => was.id === one.id),
                )?.id;
              setPanel(
                id == null
                  ? null
                  : { kind: 'offer', id, saved: panel.change == null ? 'booked' : 'changed' },
              );
              onChanged(next, id == null ? (panel.change == null ? 'booked' : 'changed') : null);
            }}
            onNotOpen={() => {
              setPanel(null);
              void change(() => api.enquiry(organisationId, enquiry.id)).then((now) => {
                setNotOpen(now != null);
                window.setTimeout(() => title.current?.focus());
              });
            }}
          />
        )}
        {panel?.kind === 'tell' && told != null && (
          <TellPanel
            key={told.id}
            organisationId={organisationId}
            enquiry={enquiry}
            consultation={told}
            organisationName={organisationName}
            docked={!narrow}
            onClose={() => setPanel(null)}
          />
        )}
        {panel?.kind === 'offer' && told != null && (
          <TellOffer
            consultation={told}
            saved={panel.saved}
            client={enquiry.clientName ?? ''}
            zone={zone}
            docked={!narrow}
            onTell={() => setPanel({ kind: 'tell', id: told.id })}
            onDone={() => setPanel(null)}
          />
        )}
      </div>
      {panel?.kind === 'cancel' && (
        <CancelConsultation
          organisationId={organisationId}
          enquiry={enquiry}
          consultation={panel.consultation}
          onKeep={() => setPanel(null)}
          onDone={(next) => {
            const id = panel.consultation.id;
            const offers = next.consultations.some((one) => one.id === id && one.told != null);
            setPanel(offers ? { kind: 'offer', id, saved: 'cancelled' } : null);
            onChanged(next, offers ? null : 'cancelled');
          }}
        />
      )}
      {deleting.dialog}
    </>
  );
}

/** Read only, and only what the counts kept: no Reach them, no Notes, no Edit, the date a month (sc-31235). */
function ErasedLoaded({
  enquiry,
  manages,
  deleting,
}: {
  enquiry: Enquiry;
  manages: boolean;
  deleting: Deleting;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const title = useRef<HTMLHeadingElement>(null);
  const reason = enquiry.lost?.reason ?? null;
  const status =
    reason == null
      ? t('enquiries.page.lost')
      : t('enquiries.page.lostBecause', { reason: t(`enquiries.lostReasons.${reason}`) });
  const facts: [string, string, string | null, boolean][] = [
    [
      'type',
      t('enquiries.form.type'),
      enquiry.eventType == null ? null : t(`eventTypes.${enquiry.eventType}`),
      false,
    ],
    [
      'date',
      t('enquiries.form.date'),
      enquiry.month == null ? null : monthWords(enquiry.month, locale),
      false,
    ],
    [
      'guests',
      t('enquiries.form.guests'),
      enquiry.guests == null ? null : enquiry.guests.toLocaleString(locale),
      false,
    ],
    [
      'budget',
      t('enquiries.form.budget'),
      enquiry.budget == null ? null : moneyWords(enquiry.budget, locale),
      true,
    ],
    [
      'foundVia',
      t('enquiries.form.foundVia'),
      enquiry.foundVia == null ? null : t(`enquiries.sources.${enquiry.foundVia}`),
      false,
    ],
  ];
  const dates: [string, string | null][] = [
    [t('enquiries.erase.created'), enquiry.createdAt],
    [t('enquiries.erase.closedAsLost'), enquiry.closedAt],
  ];

  useEffect(() => title.current?.focus(), []);

  return (
    <>
      <header className="enq-head">
        <h1 ref={title} className="desk-title" tabIndex={-1}>
          {t('enquiries.erase.erasedEnquiry')}
        </h1>
        <p className="enq-page-status is-lost">
          <StatusMark lost />
          {status}
        </p>
      </header>
      <div className="enq-banner enq-erased-banner" role="note">
        <div className="enq-banner-words">
          <p className="enq-banner-title">
            <ErasedChip />
          </p>
          <p className="desk-line">
            {t('enquiries.erase.erasedLine', {
              date: shortDay(enquiry.erasedAt ?? enquiry.changedAt, locale),
            })}
          </p>
        </div>
      </div>
      <div className="enq-split">
        <div className="enq-sections">
          <Card title={t('enquiries.page.about')}>
            <dl className="enq-facts">
              {facts.map(([key, label, value, money]) => (
                <div key={key} className="enq-fact">
                  <dt>{label}</dt>
                  <dd className={value == null ? 'is-quiet' : money ? 'is-money' : undefined}>
                    {value ?? t('enquiries.form.notGiven')}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card title={t('enquiries.form.assignedTo')}>
            <p className="desk-line enq-erased-who">
              {enquiry.assignedTo?.you === true
                ? t('enquiries.page.assignedYou')
                : (enquiry.assignedTo?.name ?? t('enquiries.notAssigned'))}
            </p>
          </Card>
          <Card title={t('enquiries.erase.dates')}>
            <dl className="enq-facts">
              {dates.map(([label, at]) =>
                at == null ? null : (
                  <div key={label} className="enq-fact">
                    <dt>{label}</dt>
                    <dd>{shortDay(at, locale)}</dd>
                  </div>
                ),
              )}
            </dl>
          </Card>
          {enquiry.consultations.length > 0 && (
            <ConsultationsCard enquiry={enquiry} arrived={null} onOpen={() => undefined} />
          )}
          <DeleteFoot enquiry={enquiry} manages={manages} onOpen={deleting.open} />
        </div>
      </div>
      {deleting.dialog}
    </>
  );
}

function Card({
  title,
  children,
  after,
}: {
  title: string;
  children: ReactNode;
  after?: ReactNode;
}) {
  const id = useId();

  return (
    <section className="desk-block enq-card" aria-labelledby={id}>
      <Head title={<span id={id}>{title}</span>}>{after}</Head>
      {children}
    </section>
  );
}

function ReachThem({ enquiry }: { enquiry: Enquiry }) {
  const { t } = useTranslation();
  const way = enquiry.bestWay;
  const phone = enquiry.phone?.number ?? null;

  return (
    <Card title={t('enquiries.page.reach')}>
      <ul className="enq-reach">
        {phone != null && (
          <li>
            <a className="desk-text" href={`tel:${phone}`}>
              <Glyph name="phone" size={17} weight={2.3} />
              {t('enquiries.page.call', { phone: shownPhone(phone) })}
            </a>
          </li>
        )}
        {enquiry.email != null && (
          <li>
            <a className="desk-text" href={`mailto:${enquiry.email}`}>
              <Glyph name="mail" size={17} weight={2.3} />
              {enquiry.email}
            </a>
          </li>
        )}
      </ul>
      {way === 'whatsapp' && phone != null && (
        <a
          className="button enq-whatsapp"
          href={whatsAppLink(phone)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Glyph name="message" size={17} weight={2.3} />
          {t('enquiries.page.whatsapp')}
        </a>
      )}
      {way != null && (
        <p className="desk-line">
          {t('enquiries.page.bestWayLine', { way: t(`enquiries.bestWays.${way}`) })}
        </p>
      )}
    </Card>
  );
}

function AboutIt({ enquiry }: { enquiry: Enquiry }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const rows: [string, string, string | null, 'quiet' | 'money' | null][] = [
    [
      'type',
      t('enquiries.form.type'),
      enquiry.eventType == null ? null : t(`eventTypes.${enquiry.eventType}`),
      null,
    ],
    [
      'date',
      t('enquiries.form.date'),
      enquiry.date == null ? t('enquiries.noDate') : dayWords(enquiry.date, locale),
      enquiry.date == null ? 'quiet' : null,
    ],
    [
      'guests',
      t('enquiries.form.guests'),
      enquiry.guests == null ? null : enquiry.guests.toLocaleString(locale),
      null,
    ],
    ['where', t('enquiries.form.where'), enquiry.where, null],
    [
      'budget',
      t('enquiries.form.budget'),
      enquiry.budget == null ? null : moneyWords(enquiry.budget, locale),
      'money',
    ],
    [
      'foundVia',
      t('enquiries.form.foundVia'),
      enquiry.foundVia == null ? null : t(`enquiries.sources.${enquiry.foundVia}`),
      null,
    ],
  ];

  return (
    <Card
      title={t('enquiries.page.about')}
      after={
        enquiry.may.edit && (
          <Link className="button enq-edit" to={`${enquiryPath(enquiry.id)}/edit`}>
            {t('enquiries.page.edit')}
          </Link>
        )
      }
    >
      <dl className="enq-facts">
        {rows.map(([key, label, value, look]) => (
          <div key={key} className="enq-fact">
            <dt>{label}</dt>
            <dd
              className={
                value == null || look === 'quiet'
                  ? 'is-quiet'
                  : look === 'money'
                    ? 'is-money'
                    : undefined
              }
            >
              {value ?? t('enquiries.form.notGiven')}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function AssignedTo({
  organisationId,
  enquiry,
  onPick,
}: {
  organisationId: string;
  enquiry: Enquiry;
  onPick: (membershipId: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [people, setPeople] = useState<EnquiryPerson[] | null>(null);
  const assigns = enquiry.may.assign;

  useEffect(() => {
    if (!assigns) return undefined;
    let current = true;
    api.enquiryAssignees(organisationId).then(
      (found) => current && setPeople(found),
      () => current && setPeople([]),
    );

    return () => {
      current = false;
    };
  }, [assigns, organisationId]);

  if (!assigns)
    return (
      <Card title={t('enquiries.form.assignedTo')}>
        <p className="desk-line">
          {enquiry.assignedTo?.you === true
            ? t('enquiries.page.assignedYou')
            : (enquiry.assignedTo?.name ?? t('enquiries.notAssigned'))}
        </p>
      </Card>
    );

  const current = enquiry.assignedTo;
  const listed =
    people == null ||
    current == null ||
    people.some((one) => one.membershipId === current.membershipId)
      ? people
      : [current, ...people];

  return (
    <Card title={t('enquiries.form.assignedTo')}>
      <AssignedSelect
        id={id}
        value={current?.membershipId ?? null}
        people={listed}
        unseenLabel
        onChange={onPick}
      />
    </Card>
  );
}

/** Notes newest first; only a note's author has Edit on it. */
function Notes({
  organisationId,
  enquiry,
  onChanged,
}: {
  organisationId: string;
  enquiry: Enquiry;
  onChanged: (enquiry: Enquiry) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const notes = enquiry.notes;
  const edits = enquiry.may.edit;

  const problemWords = (text: string): string | null => {
    const problem = enquiryNoteProblem(text);
    if (problem === 'blank') return t('enquiries.page.noteEmpty');

    return problem === 'long' ? t('enquiries.page.noteLong', { most: ENQUIRY_NOTE_MOST }) : null;
  };

  async function add(): Promise<void> {
    if (sending) return;
    const problem = problemWords(draft);
    setDraftError(problem);
    if (problem != null) {
      box.current?.focus();
      return;
    }
    setSending(true);
    try {
      onChanged(await api.addEnquiryNote(organisationId, enquiry.id, draft));
      setDraft('');
    } catch (error) {
      setDraftError(
        error instanceof ApiError && error.status === 422
          ? (error.problem.violations?.[0]?.message ?? t('enquiries.page.changeFailed'))
          : t('enquiries.page.changeFailed'),
      );
      box.current?.focus();
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="desk-block enq-card" aria-labelledby={`${id}-head`}>
      <div className="desk-head">
        <h2 id={`${id}-head`} tabIndex={-1}>
          {t('enquiries.page.notes', { n: notes.length })}
        </h2>
      </div>
      {edits && (
        <div className="enq-add">
          <NoteBox
            id={`${id}-add`}
            label={t('enquiries.page.addNote')}
            value={draft}
            error={draftError}
            areaRef={box}
            onChange={(text) => {
              setDraft(text);
              if (draftError != null) setDraftError(problemWords(text));
            }}
          />
          <button
            type="button"
            className="button enq-add-button"
            aria-disabled={sending || undefined}
            onClick={() => void add()}
          >
            {t('enquiries.page.addNoteButton')}
          </button>
        </div>
      )}
      {notes.length > 0 && (
        <ul className="enq-notes">
          {notes.map((note) => (
            <NoteRow
              key={note.id}
              note={note}
              mine={edits && note.author?.you === true}
              editing={editing === note.id}
              problemWords={problemWords}
              onEdit={() => setEditing(note.id)}
              onDone={async (text) => {
                if (text == null || text === note.text) {
                  setEditing(null);
                  return null;
                }
                try {
                  onChanged(await api.editEnquiryNote(organisationId, enquiry.id, note.id, text));
                  setEditing(null);

                  return null;
                } catch (error) {
                  return error instanceof ApiError && error.status === 422
                    ? (error.problem.violations?.[0]?.message ?? t('enquiries.page.changeFailed'))
                    : t('enquiries.page.changeFailed');
                }
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function NoteRow({
  note,
  mine,
  editing,
  problemWords,
  onEdit,
  onDone,
}: {
  note: EnquiryNote;
  mine: boolean;
  editing: boolean;
  problemWords: (text: string) => string | null;
  onEdit: () => void;
  onDone: (text: string | null) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const now = useServerNow();
  const locale = dateLocale();
  const [text, setText] = useState(note.text);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const row = useRef<HTMLLIElement>(null);
  const was = useRef(editing);

  useEffect(() => {
    if (editing) area.current?.focus();
    else if (was.current) row.current?.querySelector<HTMLButtonElement>('button')?.focus();
    was.current = editing;
  }, [editing]);

  const by = t('enquiries.page.noteBy', {
    name: note.author?.name ?? '',
    when: changedWords(note.writtenAt, now, locale),
  });

  if (editing)
    return (
      <li ref={row} className="enq-note is-editing">
        <NoteBox
          id={`${id}-edit`}
          label={t('enquiries.page.editNoteLabel')}
          unseen
          value={text}
          error={error}
          areaRef={area}
          onChange={(next) => {
            setText(next);
            if (error != null) setError(problemWords(next));
          }}
        />
        <div className="enq-note-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              const problem = problemWords(text);
              setError(problem);
              if (problem != null) {
                area.current?.focus();
                return;
              }
              void onDone(text.trim()).then((refused) => {
                if (refused == null) return;
                setError(refused);
                area.current?.focus();
              });
            }}
          >
            {t('enquiries.page.saveNote')}
          </button>
          <TextAction
            label={t('enquiries.page.cancel')}
            onClick={() => {
              setText(note.text);
              setError(null);
              void onDone(null);
            }}
          />
        </div>
      </li>
    );

  return (
    <li ref={row} className="enq-note">
      <p className="enq-note-text">{note.text}</p>
      <p className="enq-note-by">
        {by}
        {note.editedAt != null && (
          <span className="enq-edited">
            {' · '}
            <Glyph name="pen" size={13} weight={2.3} />
            {t('enquiries.page.edited')}
          </span>
        )}
      </p>
      {mine && <TextAction label={t('enquiries.page.editNote')} onClick={onEdit} />}
    </li>
  );
}

function NoteBox({
  id,
  label,
  unseen = false,
  value,
  error,
  areaRef,
  onChange,
}: {
  id: string;
  label: string;
  unseen?: boolean;
  value: string;
  error: string | null;
  areaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
}) {
  const length = enquiryLength(value);
  const counting = counts(length);

  return (
    <div className="desk-field">
      <label htmlFor={id} className={unseen ? 'desk-unseen' : 'desk-label'}>
        {label}
      </label>
      <div className={error == null ? 'desk-box ev-note-box' : 'desk-box ev-note-box is-wrong'}>
        <textarea
          ref={areaRef}
          id={id}
          rows={3}
          value={value}
          aria-invalid={error != null}
          aria-describedby={
            [error == null ? null : `${id}-error`, counting ? `${id}-count` : null]
              .filter(Boolean)
              .join(' ') || undefined
          }
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
      {counting && <NoteCounter id={`${id}-count`} length={length} />}
    </div>
  );
}

/** Docked beside the page at a desk; at 40rem and under it is the web's confirm, which stacks its two buttons. */
function CloseAsLost({
  docked,
  cancels,
  onKeep,
  onClose,
}: {
  docked: boolean;
  cancels: number;
  onKeep: () => void;
  onClose: (reason: EnquiryLostReason, line: string | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [reason, setReason] = useState<EnquiryLostReason | null>(null);
  const [line, setLine] = useState('');
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRadio = useRef<HTMLInputElement>(null);
  const lineField = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const keep = useRef(onKeep);
  const reasonError = tried && reason == null ? t('enquiries.page.chooseWhy') : null;
  const lineError =
    tried && enquiryLostLineTooLong(line)
      ? t('enquiries.page.anythingLong', { most: ENQUIRY_LOST_LINE_MOST })
      : refused;

  useEffect(() => {
    if (docked) heading.current?.focus();
  }, [docked]);

  useEffect(() => {
    keep.current = onKeep;
  });

  useEffect(() => {
    const around = panel.current;
    if (around == null) return undefined;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      keep.current();
    };
    around.addEventListener('keydown', keys);

    return () => around.removeEventListener('keydown', keys);
  }, [docked]);

  function confirm(): void {
    setTried(true);
    setRefused(null);
    if (reason == null) {
      firstRadio.current?.focus();
      return;
    }
    if (enquiryLostLineTooLong(line)) {
      lineField.current?.focus();
      return;
    }
    onClose(reason, enquiryLostLine(line)).catch((error: unknown) => {
      if (error instanceof ApiError) {
        setRefused(error.problem.violations?.[0]?.message ?? null);
        lineField.current?.focus();
      }
    });
  }

  const fields = (
    <>
      <CloseLostCancels count={cancels} />
      <fieldset
        className="enq-why"
        aria-describedby={reasonError == null ? undefined : `${id}-why-error`}
      >
        <legend className="desk-label">{t('enquiries.page.why')}</legend>
        {reasonError != null && (
          <p id={`${id}-why-error`} className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {reasonError}
          </p>
        )}
        <ul className="desk-rows">
          {ENQUIRY_LOST_REASONS.map((one, at) => (
            <li key={one}>
              <label
                className={one === reason ? 'desk-row ev-choice is-picked' : 'desk-row ev-choice'}
              >
                <RowWords title={t(`enquiries.lostReasons.${one}`)} />
                <input
                  ref={at === 0 ? firstRadio : undefined}
                  type="radio"
                  className="desk-radio"
                  name={`${id}-why`}
                  checked={one === reason}
                  onChange={() => setReason(one)}
                />
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <EditText
        id={`${id}-line`}
        label={t('enquiries.page.anything')}
        optional
        value={line}
        error={lineError}
        inputRef={lineField}
        onChange={setLine}
      />
    </>
  );

  if (!docked)
    return (
      <Ask
        title={t('enquiries.page.panelTitle')}
        line={t('enquiries.page.panelLine')}
        keep={t('enquiries.page.keepOpen')}
        go={t('enquiries.page.confirm')}
        onKeep={onKeep}
        onGo={confirm}
      >
        {fields}
      </Ask>
    );

  return (
    <aside ref={panel} className="enq-panel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} ref={heading} className="enq-panel-title" tabIndex={-1}>
        {t('enquiries.page.panelTitle')}
      </h2>
      <p className="desk-line">{t('enquiries.page.panelLine')}</p>
      {fields}
      <div className="enq-panel-actions">
        <TextAction label={t('enquiries.page.keepOpen')} onClick={onKeep} />
        <button type="button" className="button enq-lose" onClick={confirm}>
          {t('enquiries.page.confirm')}
        </button>
      </div>
    </aside>
  );
}
