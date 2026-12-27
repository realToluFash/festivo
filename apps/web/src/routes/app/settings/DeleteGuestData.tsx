import {
  ApiError,
  GUEST_DATA_PERIODS,
  type GuestDataHold,
  type GuestDataPeriod,
  type GuestDataRetentionPage,
  type Membership,
  type RunEvent,
} from '@soirely/api-client';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { EnterpriseLockStep } from '../../../components/EnterpriseLockStep.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import {
  Ask,
  BackRow,
  Card,
  CardStep,
  Choices,
  DeskPage,
  Dialog,
  Field,
  Head,
  Note,
  OnCard,
  RowWords,
  Says,
  TextAction,
  TitleRow,
} from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { focusWhenFree, useDeskLayers } from '../../../layers.ts';
import { can, useSession } from '../../../session.ts';
import { Forbidden } from '../Forbidden.tsx';
import {
  type DayWords,
  type HoldRefusal,
  REASON_MOST,
  type RefusalWords,
  cardOf,
  doorWords,
  dueWords,
  holdRefusalWords,
  isFixed,
  pageRefusalWords,
  periodWords,
  questionOf,
  reasonFault,
  releasedWords,
  reportWords,
} from './deleteGuestData.ts';
import { DATA_AND_CONTROL } from './ExportAllData.tsx';
import { useGuestDataRetention } from './useGuestDataRetention.ts';
import '../../../components/SettingsParts.css';
import './deleteGuestData.css';

export const DELETE_GUEST_DATA = `${DATA_AND_CONTROL}/delete-guest-data`;

type Refusal = 'owner_required' | 'plan_required';

/** Data and control › Delete guest data after an event at a desk (sc-30194), as the design demo's /demo/settings/data-and-control/delete-guest-data draws it. */
export function DeleteGuestData() {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!can(session, 'organisation.manage')) return <Forbidden />;

  return (
    <GuestDataDesk key={organisation.id} organisation={organisation} zone={session.timezone} />
  );
}

function GuestDataDesk({ organisation, zone }: { organisation: Membership; zone: string | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const desk = useDeskTop();
  const { layers, covered, setHost } = useDeskLayers();
  const title = useRef<HTMLHeadingElement>(null);
  const { load, show, reload, refreshing } = useGuestDataRetention(organisation.id, title);
  const day: DayWords = (at, year = false) =>
    new Intl.DateTimeFormat(dateLocale(), {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      ...(year ? { year: 'numeric' } : {}),
      timeZone: zone ?? 'UTC',
    }).format(new Date(at));

  return (
    <DeskPage layers={layers}>
      <div className="desk-column" inert={covered}>
        {refreshing && <Refreshing />}
        <BackRow
          to={t('dataControl.title')}
          onBack={() => void navigate(DATA_AND_CONTROL)}
          bell={desk.bell}
        />
        <TitleRow title={t('guestData.title')} titleRef={title} underBack />
        {load.kind === 'loading' && <Loading />}
        {load.kind === 'failed' && (
          <div className="desk-failed" role="alert">
            <h2>{t('guestData.failed')}</h2>
            <p className="desk-line">{t('dataControl.failedLine')}</p>
            <TextAction label={t('dataControl.tryAgain')} onClick={reload} />
          </div>
        )}
        {load.kind === 'loaded' && (
          <Loaded
            page={load.page}
            organisation={organisation}
            day={day}
            onPage={show}
            onStale={reload}
          />
        )}
      </div>
      <div ref={setHost} className="desk-layers" />
    </DeskPage>
  );
}

function Loading() {
  const { t } = useTranslation();

  return (
    <div className="desk-loading" role="status" aria-label={t('guestData.loading')}>
      <span className="desk-unseen">{t('guestData.loading')}</span>
      <span className="desk-sunk is-card" aria-hidden="true" />
      <ul className="desk-rows" aria-hidden="true">
        {[1, 2].map((bar) => (
          <li key={bar} className="desk-row is-bones">
            <span className="desk-row-words">
              <span className={`desk-sunk is-title b${bar}`} />
              <span className={`desk-sunk is-line b${bar}`} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Loaded({
  page,
  organisation,
  day,
  onPage,
  onStale,
}: {
  page: GuestDataRetentionPage;
  organisation: Membership;
  day: DayWords;
  onPage: (page: GuestDataRetentionPage) => void;
  /** A refusal means the page drawn is no longer true (the plan, a role or the run changed elsewhere): it is drawn again as it now is. */
  onStale: () => void;
}) {
  const { t } = useTranslation();
  const [said, setSaid] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<GuestDataPeriod | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [refused, setRefused] = useState<RefusalWords | null>(null);
  const [holdRefused, setHoldRefused] = useState<RefusalWords | null>(null);
  const [busy, setBusy] = useState(false);
  const [holding, setHolding] = useState<RunEvent | null>(null);
  const period = useRef<HTMLButtonElement>(null);
  const saidLines = useRef<HTMLDivElement>(null);
  const enterprise = page.plan === 'enterprise';
  const fixed = isFixed(page);
  const locked = !enterprise && !fixed;
  const kept = page.plan === 'left';
  const changes = page.ownerChanges && enterprise;
  const card = cardOf(t, page, organisation.name, day, said);
  const toSaid = () => focusWhenFree(() => saidLines.current);
  const ended = (event: RunEvent) => t('guestData.ended', { day: day(event.endedAt, true) });

  async function setPeriod(days: GuestDataPeriod | null): Promise<boolean> {
    setBusy(true);

    try {
      onPage(await api.setGuestDataPeriod(organisation.id, days));

      return true;
    } catch (error) {
      if (error instanceof ApiError && (error.is('owner_required') || error.is('plan_required'))) {
        const code = error.code as Refusal;

        if (days != null) setRefusal(code);
        else {
          setSaid(null);
          setRefused(pageRefusalWords(t, code, ''));
          onStale();
          toSaid();
        }
      }

      return false;
    } finally {
      setBusy(false);
    }
  }

  const pick = (picked: GuestDataPeriod | null) => {
    setMenu(false);
    setRefused(null);
    if (picked === page.periodDays) return;
    if (picked != null) {
      setRefusal(null);
      setAsking(picked);

      return;
    }
    void setPeriod(null).then((done) => {
      if (done) {
        setSaid(t('guestData.turnedOff'));
        toSaid();
      }
    });
  };

  /** A refusal draws the page again as it now is; a call that did not arrive leaves it as it was, to press again. */
  async function send(
    call: () => Promise<GuestDataRetentionPage>,
  ): Promise<GuestDataRetentionPage | ApiError | null> {
    setBusy(true);

    try {
      const answer = await call();

      onPage(answer);

      return answer;
    } catch (error) {
      if (!(error instanceof ApiError)) return null;
      onStale();

      return error;
    } finally {
      setBusy(false);
    }
  }

  async function release(hold: GuestDataHold): Promise<void> {
    setRefused(null);
    const sent = await send(() => api.releaseGuestData(organisation.id, hold.eventId));

    if (sent == null) return;
    if (sent instanceof ApiError) {
      const code = sent.is('not_found') ? 'not_held' : sent.code;

      if (code === 'not_held' || code === 'owner_required' || code === 'plan_required') {
        setSaid(null);
        setRefused(pageRefusalWords(t, code, hold.name));
        toSaid();
      }

      return;
    }
    setSaid(releasedWords(t, sent, hold));
    toSaid();
  }

  async function hold(event: RunEvent, reason: string): Promise<void> {
    const sent = await send(() => api.holdGuestData(organisation.id, event.id, reason.trim()));

    if (sent == null) return;
    if (sent instanceof ApiError) {
      const code: HoldRefusal | null = sent.is('not_found')
        ? 'not_in_next_run'
        : sent.is('plan_required')
          ? 'plan_required'
          : null;

      if (code != null) setHoldRefused(holdRefusalWords(t, code, event.name));
      else setHolding(null);

      return;
    }
    setHolding(null);
    setSaid(t('guestData.heldBack', { event: event.name }));
    toSaid();
  }

  const closeHold = () => {
    setHolding(null);
    setHoldRefused(null);
  };

  return (
    <>
      <Card>
        <div ref={saidLines} className="desk-said-lines" tabIndex={-1} aria-live="polite">
          <Says>{card.says}</Says>
          <OnCard>{card.line}</OnCard>
        </div>
        {refused != null && <Refused words={refused} />}
        {card.step === 'contact' && <EnterpriseLockStep page="guest_data_deletion" />}
        {card.step === 'choose' && (
          <CardStep label={t('guestData.choose')} onClick={() => setMenu(true)} />
        )}
      </Card>
      <section className="desk-block">
        <Head title={t('guestData.howLong')}>
          {locked && (
            <span className="desk-tag">
              <Glyph name="lock" size={13} weight={2.4} />
              {t('guestData.locked')}
            </span>
          )}
          {changes ? (
            <PeriodMenu
              period={page.periodDays}
              button={period}
              open={menu}
              onOpen={() => setMenu(true)}
              onClose={() => setMenu(false)}
              onPick={pick}
            />
          ) : (
            <span className="data-value">{periodWords(t, page.periodDays)}</span>
          )}
        </Head>
        <p className="desk-foot">{t('guestData.counted')}</p>
        {kept && <p className="desk-foot">{t('guestData.keptFoot')}</p>}
        {!changes && enterprise && <p className="desk-foot">{t('guestData.ownerOnly')}</p>}
        {fixed && <p className="desk-foot">{t('guestData.fixedFoot')}</p>}
      </section>
      {!locked && page.nextRun != null && (
        <section className="desk-block">
          <Head title={t('guestData.nextRun', { when: page.nextRun.written })} />
          <NextRun
            run={page.nextRun.events}
            linesOf={(event) =>
              fixed
                ? [
                    ended(event),
                    dueWords(t, event),
                    ...doorWords(t, event),
                    ...reportWords(t, event),
                  ]
                : [ended(event)]
            }
            busy={busy}
            onHold={
              fixed
                ? null
                : (event) => {
                    setRefused(null);
                    setHolding(event);
                  }
            }
          />
          {!fixed && page.nextRun.events.length > 0 && (
            <p className="desk-foot">{t('guestData.holdFoot')}</p>
          )}
          {fixed && page.nextRun.events.some((event) => event.guests) && (
            <p className="desk-foot">{t('guestData.exportFirst')}</p>
          )}
          {fixed && page.nextRun.events.some((event) => event.staffing || event.service) && (
            <p className="desk-foot">
              {page.nextRun.events.some((event) => event.service)
                ? t('guestData.staffServiceGone')
                : t('guestData.staffGone')}
            </p>
          )}
          {fixed && page.nextRun.events.some((event) => event.staffing) && (
            <>
              <p className="desk-foot">
                {page.ownerChanges ? t('guestData.staffOwner') : t('guestData.staffAdmin')}
              </p>
              {page.ownerChanges && (
                <Link className="desk-text" to={`${DATA_AND_CONTROL}/export`}>
                  {t('exportAllData.title')}
                  <Glyph name="chevron" size={16} weight={2.4} />
                </Link>
              )}
            </>
          )}
        </section>
      )}
      {page.plan !== 'free' && page.held.length > 0 && (
        <section className="desk-block">
          <Head title={t('guestData.held')} />
          <HeldBack
            held={page.held}
            busy={busy}
            onRelease={locked ? null : (one) => void release(one)}
          />
          <p className="desk-foot">
            {locked ? t('guestData.heldKept') : t('guestData.releaseFoot')}
          </p>
        </section>
      )}
      {asking != null && (
        <QuestionDialog
          page={page}
          asking={asking}
          refusal={refusal}
          busy={busy}
          ended={ended}
          onPick={(picked) => {
            setRefusal(null);
            setAsking(picked);
          }}
          onCancel={() => {
            setAsking(null);
            focusWhenFree(() => period.current);
          }}
          onConfirm={() =>
            void setPeriod(asking).then((done) => {
              if (!done) return;
              setAsking(null);
              setSaid(null);
              toSaid();
            })
          }
        />
      )}
      {holding != null && (
        <HoldDialog
          event={holding}
          ended={ended}
          busy={busy}
          refused={holdRefused}
          onCancel={closeHold}
          onHold={(reason) => hold(holding, reason)}
        />
      )}
    </>
  );
}

/** A menu rather than a native select: choosing Off applies at once, so arrowing past it must not. */
function PeriodMenu({
  period,
  button,
  open,
  onOpen,
  onClose,
  onPick,
}: {
  period: GuestDataPeriod | null;
  button: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onPick: (period: GuestDataPeriod | null) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const menu = useRef<HTMLUListElement>(null);
  const periods: readonly (GuestDataPeriod | null)[] = [null, ...GUEST_DATA_PERIODS];

  useEffect(() => {
    if (!open) return;

    const items = () => [
      ...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitemradio]') ?? []),
    ];
    const close = (back: boolean) => {
      onClose();
      if (back) button.current?.focus();
    };
    const keys = (event: KeyboardEvent) => {
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);

      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      } else if (event.key === 'Tab') close(false);
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        all[(at + step + all.length) % all.length]?.focus();
      }
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;

      if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false);
    };

    items()
      .find((item) => item.getAttribute('aria-checked') === 'true')
      ?.focus();
    document.addEventListener('keydown', keys);
    document.addEventListener('pointerdown', outside);

    return () => {
      document.removeEventListener('keydown', keys);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open, onClose, button]);

  return (
    <div className="desk-menu-at">
      <button
        ref={button}
        type="button"
        className="desk-filter"
        aria-label={`${t('guestData.title')}: ${periodWords(t, period)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? onClose() : onOpen())}
      >
        {periodWords(t, period)}
        <Glyph name={open ? 'chevup' : 'chevdown'} size={16} weight={2.4} />
      </button>
      {open && (
        <ul
          ref={menu}
          id={`${id}-menu`}
          className="desk-menu"
          role="menu"
          aria-label={t('guestData.title')}
        >
          {periods.map((one) => (
            <li key={one ?? 'off'} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={one === period}
                tabIndex={-1}
                className="desk-menu-item"
                onClick={() => {
                  button.current?.focus();
                  onPick(one);
                }}
              >
                <span className="desk-menu-tick">
                  {one === period && <Glyph name="tick" size={16} weight={2.6} />}
                </span>
                <span className="today-grow">{periodWords(t, one)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NextRun({
  run,
  linesOf,
  busy,
  onHold,
}: {
  run: readonly RunEvent[];
  linesOf: (event: RunEvent) => string[];
  busy: boolean;
  /** Null off Enterprise: nobody can hold an event back there. */
  onHold: ((event: RunEvent) => void) | null;
}) {
  const { t } = useTranslation();

  if (run.length === 0)
    return (
      <ul className="desk-rows">
        <li className="desk-row">
          <RowWords title={t('guestData.emptyRun')} lines={[t('guestData.emptyRunLine')]} />
        </li>
      </ul>
    );

  return (
    <ul className="desk-rows">
      {run.map((event) => (
        <li key={event.id} className="desk-row data-run">
          <RowWords title={event.name} lines={linesOf(event)} />
          {onHold == null && event.service && event.serviceReport && (
            <Link
              className="desk-text"
              aria-label={t('guestData.openServiceReportLabel', { event: event.name })}
              to={`/app/events/${encodeURIComponent(event.id)}/how-service-went`}
            >
              {t('guestData.openServiceReport')}
              <Glyph name="chevron" size={16} weight={2.4} />
            </Link>
          )}
          {onHold != null && (
            <button
              type="button"
              className="desk-text"
              aria-label={t('guestData.holdBackLabel', { event: event.name })}
              disabled={busy}
              onClick={() => onHold(event)}
            >
              {t('guestData.holdBack')}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function HeldBack({
  held,
  busy,
  onRelease,
}: {
  held: readonly GuestDataHold[];
  busy: boolean;
  /** Null once it has left Enterprise: the holds are kept, read only. */
  onRelease: ((hold: GuestDataHold) => void) | null;
}) {
  const { t } = useTranslation();

  return (
    <ul className="desk-rows">
      {held.map((hold) => (
        <li key={hold.eventId} className="desk-row data-held">
          <RowWords
            title={hold.name}
            lines={[
              t('guestData.heldLine', { by: hold.by, when: hold.held }),
              t('guestData.reasonLine', { reason: hold.reason }),
            ]}
          />
          {onRelease != null && (
            <button
              type="button"
              className="desk-text"
              aria-label={t('guestData.releaseLabel', { event: hold.name })}
              disabled={busy}
              onClick={() => onRelease(hold)}
            >
              {t('guestData.release')}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The question: the count follows the period as it is picked, and nothing changes before the verb. */
function QuestionDialog({
  page,
  asking,
  refusal,
  busy,
  ended,
  onPick,
  onCancel,
  onConfirm,
}: {
  page: GuestDataRetentionPage;
  asking: GuestDataPeriod;
  refusal: Refusal | null;
  busy: boolean;
  ended: (event: RunEvent) => string;
  onPick: (period: GuestDataPeriod) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const none = useRef<HTMLElement>(null);
  const same = asking === page.periodDays;
  const question = questionOf(t, page, asking);

  return (
    <Dialog
      title={t('guestData.ask')}
      verb={question?.verb ?? t('guestData.turnOn')}
      red
      on={!same && refusal == null && !busy}
      first={none}
      onDismiss={onCancel}
      onConfirm={onConfirm}
    >
      <Choices
        legend={t('guestData.title')}
        hideLegend
        choices={GUEST_DATA_PERIODS.map((days) => ({
          id: String(days),
          name: periodWords(t, days),
          now: days === page.periodDays,
        }))}
        picked={String(asking)}
        onPick={(name) => onPick(Number(name) as GuestDataPeriod)}
      />
      {refusal != null ? (
        <Refused words={pageRefusalWords(t, refusal, '')}>
          {refusal === 'plan_required' && <EnterpriseLockStep page="guest_data_deletion" />}
        </Refused>
      ) : same ? (
        <Note>{t('guestData.samePeriod')}</Note>
      ) : (
        question != null && (
          <div className="desk-after" aria-live="polite">
            <Note strong>{question.line}</Note>
            {question.events.length > 0 && (
              <ul className="desk-rows data-question-events">
                {question.events.map((event) => (
                  <li key={event.id} className="desk-row">
                    <RowWords title={event.name} lines={[ended(event)]} />
                  </li>
                ))}
              </ul>
            )}
            {question.replaces != null && <Note>{question.replaces}</Note>}
            <Note>{question.emailed}</Note>
            <Note>{t('guestData.gone')}</Note>
          </div>
        )
      )}
    </Dialog>
  );
}

/** A blank or too long reason sends nothing: the field says so beside it and takes the focus, and keeps every character. A refused hold has nothing left to hold, so it says why with the verb off and no field. */
function HoldDialog({
  event,
  ended,
  busy,
  refused,
  onCancel,
  onHold,
}: {
  event: RunEvent;
  ended: (event: RunEvent) => string;
  busy: boolean;
  refused: RefusalWords | null;
  onCancel: () => void;
  onHold: (reason: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [reason, setReason] = useState('');
  const [pressed, setPressed] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const blank = reason.trim() === '';
  const fault = reasonFault(reason);

  return (
    <>
      <Dialog
        title={t('guestData.holdTitle')}
        verb={t('guestData.holdBack')}
        on={!busy && refused == null}
        first={refused == null ? input : undefined}
        onDismiss={() => (blank || refused != null ? onCancel() : setDiscarding(true))}
        onConfirm={() => {
          if (refused != null) return;
          if (fault != null) {
            setPressed(true);
            input.current?.focus();
          } else void onHold(reason);
        }}
      >
        <div className="desk-after">
          <Note strong>{event.name}</Note>
          <Note>{ended(event)}</Note>
        </div>
        {refused != null ? (
          <Refused words={refused} />
        ) : (
          <>
            <Note>{t('guestData.holdLine')}</Note>
            <Field
              label={t('guestData.reason')}
              value={reason}
              onChange={setReason}
              inputRef={input}
              help={t('guestData.reasonHelp', { count: REASON_MOST })}
              error={
                !pressed || fault == null
                  ? null
                  : fault === 'long'
                    ? t('guestData.reasonLong', { count: REASON_MOST })
                    : t('guestData.reasonBlank')
              }
            />
          </>
        )}
      </Dialog>
      {discarding && (
        <Ask
          title={t('guestData.discard')}
          line={t('guestData.discardLine', { event: event.name })}
          keep={t('guestData.keepEditing')}
          go={t('guestData.discardVerb')}
          onKeep={() => setDiscarding(false)}
          onGo={onCancel}
        />
      )}
    </>
  );
}

function Refused({ words, children }: { words: RefusalWords; children?: ReactNode }) {
  return (
    <div className="data-refusal" role="alert">
      <Glyph name="alert" size={20} weight={2.2} />
      <div className="desk-after">
        <p className="desk-empty-title">{words.title}</p>
        <p className="desk-line">{words.line}</p>
        {children}
      </div>
    </div>
  );
}
