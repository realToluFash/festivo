import { copyStartRefusal, typedNameMatches } from '@soirely/domain';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { ActionPair } from '../components/ActionPair.tsx';
import { CopyGuestsBox, DuplicateBody } from '../components/DuplicateBody.tsx';
import { copyStart } from '../copyStart.ts';
import { type SampleEvent, EVENT_WORDS as W, instantOf, keepCopy } from './events.ts';
import { Glyph } from '../components/Glyph.tsx';
import { LayersContext, useDeskDialog } from '../layers.ts';
import { AskOwner, AskSwitches } from './LimitAsk.tsx';
import { CEILING } from './eventCeiling.ts';
import { type Owners } from './limitReached.ts';
import { liftLine, lifterOf, planButtonLabel, planButtonOf } from './planLift.ts';
import { Ask, Dialog } from '../components/SettingsParts.tsx';
import {
  type Refusal,
  type RefusalWords,
  type RefusedVerb,
  refusalWords,
} from './deleteRefusal.ts';
import { SAMPLE } from './rules.ts';
import { figure } from './guestsWords.ts';
import { NotBuilt } from './EventParts.tsx';
import {
  type CopyRefused,
  DW,
  OVER_CEILING,
  copyRefusal,
  guestsToCopy,
} from './duplicateGuests.ts';
import './doorCode.css';

/** Delete, once the event has been live or has anybody on its list: the 400 dialog with the name to type; Delete is red once it matches. Refused once pressed, it turns into the refusal (sc-14445). */
export function DeleteByName(props: {
  event: SampleEvent;
  people: number;
  typed?: string;
  mismatch?: boolean;
  refused?: Refusal | null;
  onKeep: () => void;
  onDelete: () => void;
  onVerb?: (verb: RefusedVerb) => void;
}) {
  const { host } = useContext(LayersContext);

  return host == null ? null : createPortal(<DeleteBox {...props} />, host);
}

function DeleteBox({
  event,
  people,
  typed: first = '',
  mismatch = false,
  refused = null,
  onKeep,
  onDelete,
  onVerb,
}: {
  event: SampleEvent;
  people: number;
  typed?: string;
  mismatch?: boolean;
  refused?: Refusal | null;
  onKeep: () => void;
  onDelete: () => void;
  onVerb?: (verb: RefusedVerb) => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [typed, setTyped] = useState(first);
  const [told, setTold] = useState(mismatch);
  const matched = typedNameMatches(typed, event.name);
  const wrong = told && !matched;
  const words = refused == null ? null : refusalWords(refused, event.name, SAMPLE.organisation);

  useDeskDialog(box, field, onKeep);
  const turned = refused != null;

  useEffect(() => {
    if (turned) heading.current?.focus();
  }, [turned]);

  function go(): void {
    if (matched) onDelete();
    else {
      setTold(true);
      field.current?.focus();
    }
  }

  return (
    <>
      <div className="dialog-scrim is-over" aria-hidden="true" />
      <div
        ref={box}
        className="desk-ask ev-delete"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={
          words == null ? `${id}-removes ${id}-what ${id}-link ${id}-window` : refusalIds(id, words)
        }
      >
        <h2 ref={heading} id={`${id}-title`} tabIndex={words == null ? undefined : -1}>
          {words?.title ?? W.deleteTitle(event.name)}
        </h2>
        {words != null ? (
          <div className="desk-ask-body">
            <RefusalBody id={id} words={words} />
          </div>
        ) : (
          <>
            <p id={`${id}-removes`}>{W.removes}</p>
            <ul id={`${id}-what`} className="ev-removes">
              <li>{W.removesEvent}</li>
              {people > 0 && <li>{W.removesGuests(figure(people), people)}</li>}
            </ul>
            <p id={`${id}-link`}>{W.guestsLink}</p>
            <p id={`${id}-window`}>{W.restoreWindow(W.restoreUntil)}</p>
            <div className="desk-field">
              <label htmlFor={`${id}-name`} className="desk-label">
                {W.typeName(event.name)}
              </label>
              <div className={wrong ? 'desk-box is-wrong' : 'desk-box'}>
                <input
                  ref={field}
                  id={`${id}-name`}
                  type="text"
                  value={typed}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={wrong}
                  aria-describedby={`${id}-help`}
                  onChange={(change) => setTyped(change.target.value)}
                  onBlur={() => setTold(typed !== '' && !typedNameMatches(typed, event.name))}
                  onKeyDown={(key) => {
                    if (key.key === 'Enter') go();
                  }}
                />
              </div>
              {wrong ? (
                <p id={`${id}-help`} className="desk-error" role="alert">
                  {W.mismatch(event.name)}
                </p>
              ) : (
                <p id={`${id}-help`} className="desk-help">
                  {W.typeHint}
                </p>
              )}
            </div>
          </>
        )}
        <ActionPair
          className="desk-ask-pair"
          dismiss={
            <button type="button" className="desk-text" onClick={onKeep}>
              {W.keepIt}
            </button>
          }
          confirm={
            refused == null ? (
              <button
                type="button"
                className={matched ? 'desk-text is-red' : 'desk-text is-off'}
                aria-disabled={!matched}
                onClick={go}
              >
                {W.delete}
              </button>
            ) : (
              words?.verb != null && (
                <button
                  type="button"
                  className="desk-text is-red"
                  onClick={() => onVerb?.(refused.verb)}
                >
                  {words.verb}
                </button>
              )
            )
          }
        />
      </div>
    </>
  );
}

/** Delete event opening on the refusal (sc-14445): A's alert, with the page's own Call off or End now, or who can. */
export function RefusedAsk({
  event,
  refusal,
  onKeep,
  onVerb,
}: {
  event: SampleEvent;
  refusal: Refusal;
  onKeep: () => void;
  onVerb: (verb: RefusedVerb) => void;
}) {
  const id = useId();
  const words = refusalWords(refusal, event.name, SAMPLE.organisation);

  return (
    <Ask
      title={words.title}
      keep={W.keepIt}
      {...(words.verb == null ? {} : { go: words.verb })}
      describedBy={refusalIds(id, words)}
      onKeep={onKeep}
      onGo={() => onVerb(refusal.verb)}
    >
      <RefusalBody id={id} words={words} />
    </Ask>
  );
}

function refusalIds(id: string, words: RefusalWords): string {
  return words.who == null ? `${id}-why` : `${id}-why ${id}-who`;
}

function RefusalBody({ id, words }: { id: string; words: RefusalWords }) {
  return (
    <>
      <p id={`${id}-why`}>{words.line}</p>
      {words.who != null && (
        <p id={`${id}-who`} className="desk-line is-ink">
          {words.who}
        </p>
      )}
    </>
  );
}

/** How Duplicate opens: the drawn states of sc-3656, each on the sample's own guests unless the 403 is forced. */
export type DuplicateStart =
  | 'form'
  | 'ticked'
  | 'noManage'
  | 'creating'
  | 'notCreated'
  | 'overPlan'
  | 'overPlanAsk'
  | 'overPlanRaised'
  | 'overCeiling';

type Phase =
  | { at: 'form' }
  | { at: 'creating' }
  | { at: 'notCreated' }
  | { at: 'refused'; problem: CopyRefused };

const CREATING_MS = 600;

function phaseOf(start: DuplicateStart, eventId: string): Phase {
  switch (start) {
    case 'creating':
      return { at: 'creating' };
    case 'notCreated':
      return { at: 'notCreated' };
    case 'overPlan':
    case 'overPlanAsk':
      return { at: 'refused', problem: copyRefusal(eventId) ?? OVER_CEILING };
    case 'overPlanRaised':
      return { at: 'refused', problem: copyRefusal(eventId, true) ?? OVER_CEILING };
    case 'overCeiling':
      return { at: 'refused', problem: OVER_CEILING };
    default:
      return { at: 'form' };
  }
}

/** Duplicate: what is copied and what is not, and when the copy starts; its end follows at the original's length. With guests, and guests.manage, the guest list can come too (sc-3656). */
export function DuplicateDialog({
  event,
  begin = 'form',
  cleared = false,
  onDismiss,
  onCreated,
}: {
  event: SampleEvent;
  begin?: DuplicateStart;
  cleared?: boolean;
  onDismiss: () => void;
  onCreated: (words: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const box = useRef<HTMLInputElement>(null);
  const when = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState(() => (cleared ? { date: '', time: '' } : copyStart(event)));
  const [error, setError] = useState(() =>
    cleared ? copyStartRefusal('', '', t)?.message : undefined,
  );
  const guests = begin === 'noManage' ? 0 : guestsToCopy(event.id);
  const [ticked, setTicked] = useState(
    guests > 0 && begin !== 'form' && begin !== 'noManage' && begin !== 'creating',
  );
  const [phase, setPhase] = useState<Phase>(() => phaseOf(begin, event.id));
  const [asked, setAsked] = useState(false);
  const [cameBack, setCameBack] = useState(false);
  const timer = useRef<number | null>(null);
  const startsAt = instantOf(start.date, start.time, event.timeZone);
  const copying = ticked && guests > 0;
  const busy = phase.at === 'creating';

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  function create(): void {
    if (startsAt == null || busy) return;
    setPhase({ at: 'creating' });
    timer.current = window.setTimeout(() => {
      timer.current = null;
      const problem = copying ? copyRefusal(event.id, begin === 'overPlanRaised') : null;

      if (problem != null) {
        setPhase({ at: 'refused', problem });
        return;
      }
      const copy = keepCopy(event, startsAt, copying);
      const told = copying ? `${W.created} ${DW.copied(guests)}` : W.created;
      onCreated(told);
      void navigate(`/demo/events/${copy.id}`, { state: { told } });
    }, CREATING_MS);
  }

  if (phase.at === 'refused') {
    return (
      <Refusal
        key="refused"
        problem={phase.problem}
        billing={begin !== 'overPlanAsk'}
        asked={asked}
        onAsk={() => setAsked(true)}
        onBack={() => {
          setCameBack(true);
          setPhase({ at: 'form' });
        }}
      />
    );
  }

  return (
    <Dialog
      key="form"
      title={t('eventDuplicate.open')}
      verb={t('eventDuplicate.create')}
      on={!busy}
      locked={busy}
      {...(cameBack ? { first: box } : {})}
      onDismiss={() => !busy && onDismiss()}
      onConfirm={() => {
        if (busy) return;
        const refusal = copyStartRefusal(start.date, start.time, t);

        if (refusal != null) {
          setError(refusal.message);
          when.current?.querySelector<HTMLElement>(`input[type="${refusal.focus}"]`)?.focus();
          return;
        }
        create();
      }}
    >
      <DuplicateBody
        event={event}
        start={start}
        onStart={(next) => {
          setStart(next);
          if (next.date !== '' && next.time !== '') setError(undefined);
        }}
        guestList={
          copying ? { copied: DW.copiedGuests(guests), notCopied: DW.notCopiedGuests } : undefined
        }
        busy={busy}
        failed={phase.at === 'notCreated'}
        error={error}
        when={when}
      >
        {guests > 0 && (
          <CopyGuestsBox
            label={DW.box(guests)}
            hint={DW.hint}
            ticked={ticked}
            busy={busy}
            onTick={() => setTicked((was) => !was)}
            box={box}
          />
        )}
        <p className={busy ? 'desk-unseen dc-making' : 'desk-unseen'} role="status">
          {busy ? DW.creating : ''}
        </p>
      </DuplicateBody>
    </Dialog>
  );
}

/** A copy over the plan's people per event, or over the ceiling, refused in the Duplicate dialog's place (sc-3930, Decided 1 Nov). */
function Refusal({
  problem,
  billing,
  asked,
  onAsk,
  onBack,
}: {
  problem: CopyRefused;
  billing: boolean;
  asked: boolean;
  onAsk: () => void;
  onBack: () => void;
}) {
  const plan = problem.type === 'plan_limit_reached' ? problem : null;
  const raised = plan?.raised ?? null;
  const title =
    plan == null
      ? DW.ceilingTitle(CEILING)
      : raised != null
        ? DW.raisedTitle(plan.limit)
        : DW.planTitle(plan.limit);
  const [offline, setOffline] = useState(false);
  const [owners, setOwners] = useState<Owners>('several');
  // sc-181860: the sample is on Free; a raised limit names no plan.
  const lifter = plan == null || raised != null ? null : lifterOf('people', 'free', plan.count);

  return (
    <Dialog title={title} verb={null} dismiss={DW.backToForm} onDismiss={onBack} onConfirm={onBack}>
      <NotBuilt words={W.notBuilt('sc-3930')} />
      <p className={raised != null ? 'desk-line is-ink lr-hard-limit' : 'desk-line lr-hard-limit'}>
        {plan == null
          ? DW.overCeiling(problem.count, CEILING)
          : raised != null
            ? DW.overRaised(plan.count, plan.limit)
            : DW.overPlan(plan.count, plan.limit)}
      </p>
      {plan != null && raised != null && (
        <p className="desk-line is-ink">
          {DW.raisedUntil(raised.until, plan.plan, raised.planAllows)}
        </p>
      )}
      <p className="ev-copy-figure">
        {plan == null
          ? DW.figureCeiling(problem.count)
          : raised != null
            ? DW.figureRaised(plan.count)
            : DW.figurePlan(plan.count, plan.plan)}
      </p>
      <p className="ev-copy-kept">
        <Glyph name="shield" size={16} weight={2.2} />
        {DW.kept}
      </p>
      <p className="ev-copy-untick">{DW.untick}</p>
      {lifter != null && <p className="desk-line is-ink">{liftLine('people', lifter)}</p>}
      {plan != null && billing && (
        <button type="button" className="button">
          {planButtonLabel(planButtonOf(lifter, 'free', true))}
        </button>
      )}
      {plan != null && !billing && (
        <AskOwner
          start={asked ? { now: 'sent', owners } : { now: 'ready' }}
          offline={offline}
          owners={owners}
          onSent={onAsk}
        />
      )}
      {plan != null && !billing && (
        <AskSwitches
          offline={offline}
          owners={owners}
          onOffline={setOffline}
          onOwners={setOwners}
        />
      )}
    </Dialog>
  );
}
