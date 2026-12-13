import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Dialog, Field } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import type { SupportBilling as Billing, Told } from './supportBilling.ts';
import {
  type ExtendErrors,
  type ExtendField,
  type ExtendForm,
  NOW,
  type SupportTrialState,
  TRIAL_DAYS,
  TRIAL_REFUSALS,
  TRIAL_WORDS as W,
  type Trial,
  addDays,
  atLine,
  auditLine,
  checkExtend,
  checkReason,
  daysOf,
  extendFormFor,
  extended,
  startReasonFor,
  started,
  trialFor,
} from './supportTrial.ts';
import '../components/SettingsParts.css';
import '../components/desk.css';
import './supportTrial.css';

type OnTrial = Extract<Trial, { kind: 'on' }>;

/** Another story's action in the card's header: its button and its dialog, on the card's billing as it now is. */
export interface SubscriptionAction {
  key: string;
  render: (billing: Billing, done: (next: Billing, told: Told) => void) => ReactNode;
}

const OPENS_START: readonly SupportTrialState[] = ['trialStart'];
const OPENS_EXTEND: readonly SupportTrialState[] = ['trialExtend', 'trialInvalid'];

/** sc-147457: the Subscription card on sc-3952's Billing page, with Start Enterprise trial… and Extend trial… (SupportTrial.dc.html). */
export function SubscriptionCard({
  billing: first,
  start,
  actions = [],
  told: toldFirst = null,
  scroll = false,
  fallback,
  children,
}: {
  billing: Billing;
  start: SupportTrialState | null;
  actions?: readonly SubscriptionAction[];
  told?: Told | null;
  scroll?: boolean;
  fallback: ReactNode;
  children: (billing: Billing, trial: ReactNode) => ReactNode;
}) {
  const card = useRef<HTMLElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [billing, setBilling] = useState(first);
  const [trial, setTrial] = useState<Trial>(() => trialFor(start, first));
  const [asking, setAsking] = useState<'start' | 'extend' | null>(() =>
    start != null && OPENS_START.includes(start)
      ? 'start'
      : start != null && OPENS_EXTEND.includes(start)
        ? 'extend'
        : null,
  );
  const [told, setTold] = useState<Told | null>(toldFirst);

  useEffect(() => {
    const here = card.current;
    if ((start == null && !scroll) || here == null || !('scrollIntoView' in here)) return;
    here.scrollIntoView({ block: 'start' });
  }, [start, scroll]);

  const done = (next: { billing: Billing; trial: Trial }, words: Told) => {
    setBilling(next.billing);
    setTrial(next.trial);
    setAsking(null);
    setTold(words);
    focusWhenFree(() => notice.current);
  };

  const [changes, setChanges] = useState(0);

  useEffect(() => {
    if (changes > 0) focusWhenFree(() => notice.current);
  }, [changes]);

  const changed = (next: Billing, words: Told) => {
    setBilling(next);
    setTold(words);
    setChanges((n) => n + 1);
  };

  const begin = (reason: string) => {
    const next = started(billing, reason, NOW);
    const ends = next.trial.kind === 'on' ? next.trial.ends : NOW;
    done(next, {
      words: W.startedNotice(billing.organisation.name, ends),
      audit: auditLine('start', null, ends, reason),
    });
  };

  const extend = (on: OnTrial, days: number, reason: string) => {
    const next = extended(billing, on, days, reason, NOW);
    const ends = next.trial.kind === 'on' ? next.trial.ends : on.ends;
    done(next, {
      words: W.extendedNotice(ends),
      audit: auditLine('extend', on.ends, ends, reason, days),
    });
  };

  const action =
    trial.kind === 'never'
      ? { words: W.start, ask: 'start' as const }
      : trial.kind === 'on' && trial.extendedBy == null
        ? { words: W.extend, ask: 'extend' as const }
        : null;

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-subscription">
      <div className="sb-head">
        <h2 id="sb-subscription" className="sb-title">
          Subscription
        </h2>
        {fallback == null && (action != null || actions.length > 0) && (
          <div className="sb-actions">
            {action != null && (
              <button type="button" className="button" onClick={() => setAsking(action.ask)}>
                {action.words}
              </button>
            )}
            {actions.map((one) => (
              <Fragment key={one.key}>{one.render(billing, changed)}</Fragment>
            ))}
          </div>
        )}
      </div>
      {fallback ?? (
        <>
          {told != null && (
            <div ref={notice} className="sw-notice is-done" role="status" tabIndex={-1}>
              <span className="sw-notice-mark" aria-hidden="true">
                <Glyph name="tick" size={15} weight={3} />
              </span>
              <p className="sw-notice-words">{told.words}</p>
            </div>
          )}
          {children(billing, <TrialFact trial={trial} />)}
          {told != null && (
            <div className="bl-demo-only">
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
            </div>
          )}
        </>
      )}
      {asking === 'start' && (
        <StartDialog
          org={billing.organisation.name}
          start={start}
          onDismiss={() => setAsking(null)}
          onStart={begin}
        />
      )}
      {asking === 'extend' && trial.kind === 'on' && (
        <ExtendDialog
          org={billing.organisation.name}
          trial={trial}
          start={start}
          onDismiss={() => setAsking(null)}
          onExtend={(days, reason) => extend(trial, days, reason)}
        />
      )}
    </section>
  );
}

function TrialFact({ trial }: { trial: Trial }) {
  switch (trial.kind) {
    case 'never':
      return <>{W.never}</>;
    case 'had':
      return <>{TRIAL_REFUSALS.had}</>;
    case 'paid':
      return <>{TRIAL_REFUSALS.paid}</>;
    case 'on':
      return (
        <span className="trial-fact">
          <span>{W.onEnds(trial.ends)}</span>
          <span className="trial-line">
            {trial.extendedBy == null
              ? W.notExtended
              : `${W.extendedBy(trial.extendedBy)} ${TRIAL_REFUSALS.extendedOnce}`}
          </span>
        </span>
      );
  }
}

function Facts({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="ct-facts">
      {rows.map(([name, value]) => (
        <div key={name} className="ct-fact">
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function useFocusFirstWrong(): () => void {
  const [focusFirst, setFocusFirst] = useState(0);

  useEffect(() => {
    if (focusFirst === 0) return;
    document.querySelector<HTMLElement>('.desk-dialog [aria-invalid="true"]')?.focus();
  }, [focusFirst]);

  return () => setFocusFirst((n) => n + 1);
}

function StartDialog({
  org,
  start,
  onDismiss,
  onStart,
}: {
  org: string;
  start: SupportTrialState | null;
  onDismiss: () => void;
  onStart: (reason: string) => void;
}) {
  const [reason, setReason] = useState(() => startReasonFor(start));
  const [pressed, setPressed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const focusWrong = useFocusFirstWrong();

  const change = (next: string) => {
    setReason(next);
    if (pressed && error != null) setError(checkReason(next));
  };

  const save = () => {
    const found = checkReason(reason);
    setPressed(true);
    setError(found);
    if (found != null) {
      focusWrong();
      return;
    }
    onStart(reason.trim());
  };

  return (
    <Dialog
      title={W.startTitle}
      verb={W.startVerb}
      first={first}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <Facts
        rows={[
          [W.organisation, org],
          [W.plan, W.planChange],
          [W.source, W.sourceLine],
          [W.ends, W.endsIn(addDays(NOW, TRIAL_DAYS))],
        ]}
      />
      <Field
        label={W.reason}
        value={reason}
        onChange={change}
        inputRef={first}
        help={W.reasonHelp}
        error={error}
      />
      <p className="desk-help">{W.startLine(org)}</p>
    </Dialog>
  );
}

function ExtendDialog({
  org,
  trial,
  start,
  onDismiss,
  onExtend,
}: {
  org: string;
  trial: OnTrial;
  start: SupportTrialState | null;
  onDismiss: () => void;
  onExtend: (days: number, reason: string) => void;
}) {
  const shownAtStart = start === 'trialInvalid';
  const [form, setForm] = useState<ExtendForm>(() => extendFormFor(start));
  const [pressed, setPressed] = useState(shownAtStart);
  const [errors, setErrors] = useState<ExtendErrors>(() =>
    shownAtStart ? checkExtend(extendFormFor(start)) : {},
  );
  const first = useRef<HTMLInputElement>(null);
  const focusWrong = useFocusFirstWrong();
  const days = daysOf(form.days);

  const change = (next: ExtendForm) => {
    setForm(next);
    if (!pressed) return;
    const now = checkExtend(next);
    setErrors((shown) => {
      const kept: ExtendErrors = {};
      for (const key of Object.keys(now) as ExtendField[]) {
        const words = now[key];
        if (words != null && shown[key] != null) kept[key] = words;
      }

      return kept;
    });
  };

  const save = () => {
    const found = checkExtend(form);
    setPressed(true);
    setErrors(found);
    if (Object.keys(found).length > 0 || days == null) {
      focusWrong();
      return;
    }
    onExtend(days, form.reason.trim());
  };

  return (
    <Dialog
      title={W.extendTitle}
      verb={W.extendVerb}
      first={first}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <Facts
        rows={[
          [W.organisation, org],
          [W.endsNow, atLine(trial.ends)],
        ]}
      />
      <Field
        label={W.days}
        value={form.days}
        onChange={(next) => change({ ...form, days: next })}
        inputRef={first}
        inputMode="numeric"
        help={W.daysHelp}
        error={errors.days ?? null}
      />
      <p className="trial-new" aria-live="polite">
        {days == null ? W.newEndNone : W.newEnd(addDays(trial.ends, days))}
      </p>
      <Field
        label={W.reason}
        value={form.reason}
        onChange={(next) => change({ ...form, reason: next })}
        help={W.reasonHelp}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{W.extendLine}</p>
    </Dialog>
  );
}
