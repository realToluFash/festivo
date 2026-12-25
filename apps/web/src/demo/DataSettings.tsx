import { DemoBell } from './DemoBell.tsx';
import { formattingLocale } from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  Ask,
  BackRow,
  Card,
  CardStep,
  Choices,
  Dialog,
  Field,
  Head,
  Note,
  OnCard,
  RowWords,
  Says,
  type Tell,
  TextAction,
  TitleRow,
} from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import { dataControlPath } from './dataControl.ts';
import { EXPORT_WORDS } from './exportData.ts';
import {
  DATA_WORDS as W,
  type DataPage,
  type Hold,
  ON_PERIODS,
  type OnPeriod,
  PERIODS,
  type PastEvent,
  type Period,
  type Question,
  REFUSALS,
  type ReaderZone,
  type Refusal,
  type RefusalWords,
  cardOf,
  dataStart,
  endedWords,
  heldBack,
  heldLine,
  isBlank,
  isFixed,
  keptOnLeaving,
  nextRunLine,
  questionOf,
  reasonFault,
  released,
  runGuidance,
  runLines,
  turnedOff,
  withPeriod,
} from './dataSettings.ts';
import { SHARED_WORDS } from './dataControl.ts';
import { pageStateOf } from './enterpriseAsk.ts';
import { EnterpriseStep } from './EnterpriseStep.tsx';
import type { Load } from './members.ts';
import type { Viewer } from './settings.ts';
import './dataSettings.css';

const RETRY_MS = 1200;

/** Data and control › Delete guest data after an event at a desk, in B (DataSettings.dc.html, one level down). */
export function DataSettings({
  viewer,
  state,
  tell,
  onBack,
}: {
  viewer: Viewer;
  state: string;
  tell: Tell;
  onBack: () => void;
}) {
  const locale = useMemo(() => formattingLocale('en', navigator.language), []);
  const [start] = useState(() => dataStart(pageStateOf('deleteGuestData', state), viewer, locale));
  const [load, setLoad] = useState<Load | 'retrying'>(start.load);
  const [page, setPage] = useState(start.page);
  const [asking, setAsking] = useState(start.asking);
  const [holding, setHolding] = useState(start.holding);
  const [menu, setMenu] = useState(false);
  const [refused, setRefused] = useState(start.cardRefusal);
  const period = useRef<HTMLButtonElement>(null);
  const zone = start.zone;

  useEffect(() => {
    if (load !== 'retrying') return;
    const timer = setTimeout(() => setLoad('loaded'), RETRY_MS);

    return () => clearTimeout(timer);
  }, [load]);

  const top = (
    <>
      <BackRow to={SHARED_WORDS.back} onBack={onBack} bell={<DemoBell tell={tell} />} />
      <TitleRow title={W.title} />
    </>
  );

  if (load !== 'loaded')
    return (
      <Page>
        {top}
        {load === 'failed' ? <Failed onRetry={() => setLoad('retrying')} /> : <Loading />}
      </Page>
    );

  const fixed = isFixed(page);
  const enterprise = page.plan === 'enterprise';
  const locked = !enterprise && !fixed;
  const kept = keptOnLeaving(page);
  const card = cardOf(page, viewer, zone, locale);
  const changes = viewer.owns && enterprise;
  const guidance = runGuidance(page.run);
  const toSaid = () =>
    focusWhenFree(() => document.querySelector<HTMLElement>('.desk-main .desk-said-lines'));
  const backToPeriod = () => focusWhenFree(() => period.current);
  const pick = (picked: Period) => {
    setMenu(false);
    setRefused(null);
    if (picked === page.period) return;
    if (picked === 'Off') setPage(turnedOff(page));
    else setAsking(picked);
  };

  return (
    <Page>
      {top}
      <Card>
        <div className="desk-said-lines" tabIndex={-1} aria-live="polite">
          <Says>{card.says}</Says>
          <OnCard>{card.line}</OnCard>
        </div>
        {refused != null && <Refused words={refused} />}
        {card.step === 'contact' && <EnterpriseStep viewer={viewer} state={state} tell={tell} />}
        {card.step === 'choose' && <CardStep label={W.choose} onClick={() => setMenu(true)} />}
      </Card>
      <section className="desk-block">
        <Head title={W.howLong}>
          {locked && (
            <span className="desk-tag">
              <Glyph name="lock" size={13} weight={2.4} />
              {W.locked}
            </span>
          )}
          {changes ? (
            <PeriodMenu
              period={page.period}
              button={period}
              open={menu}
              onOpen={() => setMenu(true)}
              onClose={() => setMenu(false)}
              onPick={pick}
            />
          ) : (
            <span className="data-value">{page.period}</span>
          )}
        </Head>
        <p className="desk-foot">{W.counted}</p>
        {kept && <p className="desk-foot">{W.keptFoot}</p>}
        {!changes && enterprise && <p className="desk-foot">{W.ownerOnly}</p>}
        {fixed && <p className="desk-foot">{W.fixedFoot}</p>}
      </section>
      {!locked && page.runAt != null && (
        <section className="desk-block">
          <Head title={nextRunLine(page.runAt, zone, locale)} />
          <NextRun
            run={page.run}
            zone={zone}
            locale={locale}
            onHold={
              fixed
                ? null
                : (event) => {
                    setRefused(null);
                    setHolding(event);
                  }
            }
          />
          {page.run.length > 0 && !fixed && <p className="desk-foot">{W.holdFoot}</p>}
          {fixed && guidance.guests && <p className="desk-foot">{W.exportFirst}</p>}
          {fixed && guidance.staffing && <p className="desk-foot">{W.staffGone}</p>}
          {fixed && guidance.service && <p className="desk-foot">{W.serviceGone}</p>}
          {fixed && guidance.report && <p className="desk-foot">{W.serviceExport}</p>}
          {fixed && guidance.staffing && (
            <>
              <p className="desk-foot">{viewer.owns ? W.staffOwner : W.staffAdmin}</p>
              {viewer.owns && (
                <Link className="desk-text" to={dataControlPath('export', viewer)}>
                  {EXPORT_WORDS.title}
                  <Glyph name="chevron" size={16} weight={2.4} />
                </Link>
              )}
            </>
          )}
        </section>
      )}
      {(!locked || kept) && page.held.length > 0 && (
        <section className="desk-block">
          <Head title={W.held} />
          <HeldBack
            held={page.held}
            zone={zone}
            locale={locale}
            onRelease={
              locked
                ? null
                : (hold) => {
                    setRefused(null);
                    setPage(released(page, hold, zone, locale));
                    toSaid();
                  }
            }
          />
          <p className="desk-foot">{locked ? W.heldKept : W.releaseFoot}</p>
        </section>
      )}
      {asking != null && (
        <QuestionDialog
          page={page}
          asking={asking}
          question={questionOf(page, asking, zone, locale)}
          refusal={start.refusal}
          zone={zone}
          locale={locale}
          onPick={setAsking}
          onContact={() => tell(W.contactTold)}
          onCancel={() => {
            setAsking(null);
            backToPeriod();
          }}
          onConfirm={() => {
            setPage(withPeriod(page, asking));
            setAsking(null);
            toSaid();
          }}
        />
      )}
      {holding != null && (
        <HoldDialog
          event={holding}
          startsWith={start.reason}
          startsPressed={start.pressed}
          refused={holding === start.holding ? start.holdRefused : null}
          zone={zone}
          locale={locale}
          onCancel={() => setHolding(null)}
          onHold={(reason) => {
            setPage(heldBack(page, holding, reason, viewer.name));
            setHolding(null);
            toSaid();
          }}
        />
      )}
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="desk-page">
      <div className="desk-column">{children}</div>
    </div>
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
  period: Period;
  button: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onPick: (period: Period) => void;
}) {
  const id = useId();
  const menu = useRef<HTMLUListElement>(null);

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
        aria-label={`${W.setting}: ${period}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? onClose() : onOpen())}
      >
        {period}
        <Glyph name={open ? 'chevup' : 'chevdown'} size={16} weight={2.4} />
      </button>
      {open && (
        <ul ref={menu} id={`${id}-menu`} className="desk-menu" role="menu" aria-label={W.setting}>
          {PERIODS.map((one) => (
            <li key={one} role="none">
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
                <span className="today-grow">{one}</span>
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
  zone,
  locale,
  onHold,
}: {
  run: readonly PastEvent[];
  zone: ReaderZone;
  locale: string;
  /** Null off Enterprise: nobody can hold an event back there. */
  onHold: ((event: PastEvent) => void) | null;
}) {
  if (run.length === 0)
    return (
      <ul className="desk-rows">
        <li className="desk-row">
          <RowWords title={W.emptyRun} lines={[W.emptyRunLine]} />
        </li>
      </ul>
    );

  return (
    <ul className="desk-rows">
      {run.map((event) => (
        <li key={event.id} className="desk-row data-run">
          <RowWords title={event.name} lines={runLines(event, zone, locale)} />
          {event.service === 'ready' && (
            <Link
              className="desk-text"
              aria-label={`${W.serviceReport}, ${event.name}`}
              to="/demo/how-service-went"
            >
              {W.serviceReport}
              <Glyph name="chevron" size={16} weight={2.4} />
            </Link>
          )}
          {onHold != null && (
            <button
              type="button"
              className="desk-text"
              aria-label={`${W.holdBack} ${event.name}`}
              onClick={() => onHold(event)}
            >
              {W.holdBack}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function HeldBack({
  held,
  zone,
  locale,
  onRelease,
}: {
  held: readonly Hold[];
  zone: ReaderZone;
  locale: string;
  /** Null once it has left Enterprise: the holds are kept, read only. */
  onRelease: ((hold: Hold) => void) | null;
}) {
  return (
    <ul className="desk-rows">
      {held.map((hold) => (
        <li key={hold.event.id} className="desk-row data-held">
          <RowWords
            title={hold.event.name}
            lines={[heldLine(hold, zone, locale), `Reason: ${hold.reason}`]}
          />
          {onRelease != null && (
            <button
              type="button"
              className="desk-text"
              aria-label={`${W.release} ${hold.event.name}`}
              onClick={() => onRelease(hold)}
            >
              {W.release}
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
  question,
  refusal,
  zone,
  locale,
  onPick,
  onContact,
  onCancel,
  onConfirm,
}: {
  page: DataPage;
  asking: OnPeriod;
  question: Question;
  refusal: Refusal | null;
  zone: ReaderZone;
  locale: string;
  onPick: (period: OnPeriod) => void;
  onContact: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const none = useRef<HTMLElement>(null);
  const same = asking === page.period;

  return (
    <Dialog
      title={W.ask}
      verb={question.verb}
      red
      on={!same && refusal == null}
      first={none}
      onDismiss={onCancel}
      onConfirm={onConfirm}
    >
      <Choices
        legend={W.setting}
        hideLegend
        choices={ON_PERIODS.map((name) => ({ name, now: name === page.period }))}
        picked={asking}
        onPick={(name) => onPick(name as OnPeriod)}
      />
      {refusal != null ? (
        <Refused words={REFUSALS[refusal]}>
          {refusal === 'plan_required' && <TextAction label={W.contact} onClick={onContact} />}
        </Refused>
      ) : same ? (
        <Note>{W.samePeriod}</Note>
      ) : (
        <div className="desk-after" aria-live="polite">
          <Note strong>{question.line}</Note>
          {question.events.length > 0 && (
            <ul className="desk-rows data-question-events">
              {question.events.map((event) => (
                <li key={event.id} className="desk-row">
                  <RowWords title={event.name} lines={[endedWords(event, zone, locale)]} />
                </li>
              ))}
            </ul>
          )}
          {question.replaces != null && <Note>{question.replaces}</Note>}
          <Note>{question.emailed}</Note>
          <Note>{W.gone}</Note>
        </div>
      )}
    </Dialog>
  );
}

/** A blank or too long reason sends nothing: the field says so beside it and takes the focus, and keeps every character. A refused hold has nothing left to hold, so it says why with the verb off and no field. */
function HoldDialog({
  event,
  startsWith,
  startsPressed,
  refused,
  zone,
  locale,
  onCancel,
  onHold,
}: {
  event: PastEvent;
  startsWith: string;
  startsPressed: boolean;
  refused: RefusalWords | null;
  zone: ReaderZone;
  locale: string;
  onCancel: () => void;
  onHold: (reason: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [reason, setReason] = useState(startsWith);
  const [pressed, setPressed] = useState(startsPressed);
  const [discarding, setDiscarding] = useState(false);
  const blank = isBlank(reason);
  const fault = reasonFault(reason);

  return (
    <>
      <Dialog
        title={W.holdTitle}
        verb={W.holdBack}
        on={refused == null}
        first={refused == null ? input : undefined}
        onDismiss={() => (blank || refused != null ? onCancel() : setDiscarding(true))}
        onConfirm={() => {
          if (refused != null) return;
          if (fault != null) {
            setPressed(true);
            input.current?.focus();
          } else onHold(reason);
        }}
      >
        <div className="desk-after">
          <Note strong>{event.name}</Note>
          <Note>{endedWords(event, zone, locale)}</Note>
        </div>
        {refused != null ? (
          <Refused words={refused} />
        ) : (
          <>
            <Note>{W.holdLine}</Note>
            <Field
              label={W.reason}
              value={reason}
              onChange={setReason}
              inputRef={input}
              help={W.reasonHelp}
              error={
                !pressed || fault == null ? null : fault === 'long' ? W.reasonLong : W.reasonBlank
              }
            />
          </>
        )}
      </Dialog>
      {discarding && (
        <Ask
          title={W.discard}
          line={`${event.name} stays in the next run.`}
          keep={W.keepEditing}
          go={W.discardVerb}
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

function Loading() {
  return (
    <div className="desk-loading" role="status" aria-label={W.loading}>
      <span className="desk-unseen">{W.loading}</span>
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

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="desk-failed" role="alert">
      <h2>{W.failed}</h2>
      <p className="desk-line">{W.failedLine}</p>
      <TextAction label={W.tryAgain} onClick={onRetry} />
    </div>
  );
}
