import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Ask, Dialog, Field } from '../components/SettingsParts.tsx';
import type { PlanKey } from './comparePlans.ts';
import {
  FEATURE_TARGETS,
  LIMIT_TARGETS,
  OVERRIDE_WORDS as W,
  type Override,
  type OverrideErrors,
  type OverrideField,
  type OverrideForm,
  SAMPLE_OVERRIDES,
  type SupportOverrideState,
  TODAY,
  atLine,
  auditLine,
  checkOverride,
  endNow,
  endsLine,
  endsWindow,
  formFor,
  overrideOf,
  planValueOf,
  targetFrom,
  targetId,
  targetName,
  valueWords,
} from './supportOverride.ts';
import '../components/SettingsParts.css';
import '../components/desk.css';
import './supportOverride.css';

const ADDING: readonly SupportOverrideState[] = [
  'overrideAdd',
  'overrideBlank',
  'overrideInvalid',
  'overrideTaken',
];

interface Told {
  words: string;
  audit: string;
}

/** sc-147454: the Overrides card on sc-3952's Billing page, with Add override… and End now… (SupportOverride.dc.html). */
export function OverridesCard({
  org,
  plan,
  start,
  fallback,
}: {
  org: string;
  plan: PlanKey;
  start: SupportOverrideState | null;
  fallback: ReactNode;
}) {
  const card = useRef<HTMLElement>(null);
  const [list, setList] = useState<readonly Override[]>(start == null ? [] : SAMPLE_OVERRIDES);
  const [adding, setAdding] = useState(start != null && ADDING.includes(start));
  const [ending, setEnding] = useState<string | null>(start === 'overrideEnd' ? 'o4' : null);
  const [told, setTold] = useState<Told | null>(null);
  const active = list.filter((one) => one.ended == null);
  const ended = list
    .filter((one) => one.ended != null)
    .sort((a, b) => (b.ended?.at ?? '').localeCompare(a.ended?.at ?? ''));
  const closing = list.find((one) => one.id === ending) ?? null;

  useEffect(() => {
    const here = card.current;
    if (start == null || here == null || !('scrollIntoView' in here)) return;
    here.scrollIntoView({ block: 'start' });
  }, [start]);

  const add = (made: Override) => {
    setList((now) => [made, ...now]);
    setAdding(false);
    setTold({ words: W.added, audit: auditLine(made) });
  };

  const end = (reason: string) => {
    if (closing == null) return;
    const done = endNow(closing, reason);
    setList((now) => now.map((one) => (one.id === done.id ? done : one)));
    setEnding(null);
    setTold({ words: W.endedNotice, audit: auditLine(done) });
  };

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-overrides">
      <div className="sb-head">
        <h2 id="sb-overrides" className="sb-title">
          Overrides
        </h2>
        {fallback == null && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            {W.add}
          </button>
        )}
      </div>
      {fallback ?? (
        <>
          {told != null && (
            <div className="sw-notice is-done" role="status">
              <span className="sw-notice-mark" aria-hidden="true">
                <Glyph name="tick" size={15} weight={3} />
              </span>
              <p className="sw-notice-words">{told.words}</p>
            </div>
          )}
          {list.length === 0 ? (
            <p className="sb-none">{W.none}</p>
          ) : (
            <>
              <h3 className="sb-sub">{W.active}</h3>
              {active.length === 0 ? (
                <p className="sb-none">{W.noActive}</p>
              ) : (
                <ul className="sb-rows">
                  {active.map((one) => (
                    <ActiveRow key={one.id} override={one} onEnd={() => setEnding(one.id)} />
                  ))}
                </ul>
              )}
              {ended.length > 0 && (
                <>
                  <h3 className="sb-sub">{W.ended}</h3>
                  <ul className="sb-rows">
                    {ended.map((one) => (
                      <EndedRow key={one.id} override={one} />
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          {told != null && (
            <div className="bl-demo-only">
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
            </div>
          )}
        </>
      )}
      {adding && (
        <AddDialog
          org={org}
          plan={plan}
          start={start ?? 'overrides'}
          active={active}
          nextId={`o${String(list.length + 1)}`}
          onDismiss={() => setAdding(false)}
          onAdd={add}
        />
      )}
      {closing != null && (
        <EndAsk org={org} override={closing} onKeep={() => setEnding(null)} onEnd={end} />
      )}
    </section>
  );
}

function ActiveRow({ override, onEnd }: { override: Override; onEnd: () => void }) {
  const name = targetName(override.target);

  return (
    <li className="sb-row so-row">
      <span className="ct-strong">{name}</span>
      <button
        type="button"
        className="desk-text so-end"
        aria-label={W.endNowName(name)}
        onClick={onEnd}
      >
        {W.endNow}
      </button>
      <span className="so-line">
        {W.values(valueWords(override.planValue), valueWords(override.value))} ·{' '}
        {W.ends_(override.ends)}
      </span>
      <span className="so-line sb-agent">{W.by(override.agent, override.reason)}</span>
    </li>
  );
}

function EndedRow({ override }: { override: Override }) {
  const ended = override.ended;
  if (ended == null) return null;

  return (
    <li className="sb-row so-row">
      <span className="ct-strong">{targetName(override.target)}</span>
      <span className="so-line">
        {W.values(valueWords(override.planValue), valueWords(override.value))}
      </span>
      <span className="so-line sb-agent">
        {ended.by == null
          ? W.onItsDate(endsLine(override.ends))
          : W.endedBy(ended.by, atLine(ended.at), ended.reason ?? '')}
      </span>
    </li>
  );
}

const SHOWN_AT_START: readonly SupportOverrideState[] = [
  'overrideBlank',
  'overrideInvalid',
  'overrideTaken',
];

function AddDialog({
  org,
  plan,
  start,
  active,
  nextId,
  onDismiss,
  onAdd,
}: {
  org: string;
  plan: PlanKey;
  start: SupportOverrideState;
  active: readonly Override[];
  nextId: string;
  onDismiss: () => void;
  onAdd: (made: Override) => void;
}) {
  const [form, setForm] = useState<OverrideForm>(formFor(start));
  const [pressed, setPressed] = useState(SHOWN_AT_START.includes(start));
  const [errors, setErrors] = useState<OverrideErrors>(() =>
    SHOWN_AT_START.includes(start) ? checkOverride(formFor(start), TODAY, active) : {},
  );
  const [focusFirst, setFocusFirst] = useState(0);
  const first = useRef<HTMLSelectElement>(null);
  const target = targetFrom(form.target);
  const planValue = target == null ? null : valueWords(planValueOf(plan, target));
  const { first: firstDay, last: lastDay } = endsWindow(TODAY);

  useEffect(() => {
    if (focusFirst === 0) return;
    document
      .querySelector<HTMLElement>('.desk-dialog :is([aria-invalid="true"], [data-wrong])')
      ?.focus();
  }, [focusFirst]);

  const change = (next: OverrideForm) => {
    setForm(next);
    if (!pressed) return;
    const now = checkOverride(next, TODAY, active);
    setErrors((shown) => {
      const kept: OverrideErrors = {};
      for (const key of Object.keys(now) as OverrideField[]) {
        const still = now[key];
        if (shown[key] != null && still != null) kept[key] = still;
      }

      return kept;
    });
  };

  const save = () => {
    const found = checkOverride(form, TODAY, active);
    setPressed(true);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFocusFirst((n) => n + 1);
      return;
    }
    const made = overrideOf(form, plan, nextId);
    if (made != null) onAdd(made);
  };

  return (
    <Dialog title={W.title} verb={W.verb} first={first} onDismiss={onDismiss} onConfirm={save}>
      <WhatField
        selectRef={first}
        value={form.target}
        error={errors.target ?? null}
        onChange={(picked) => change({ ...form, target: picked, switched: '' })}
      />
      {target?.kind === 'feature' ? (
        <SwitchField
          value={form.switched}
          plan={planValue ?? ''}
          error={errors.value ?? null}
          onChange={(switched) => change({ ...form, switched })}
        />
      ) : (
        <Field
          label={W.newValue}
          value={form.amount}
          onChange={(amount) => change({ ...form, amount })}
          inputMode="numeric"
          help={planValue == null ? 'A whole number, 0 or more.' : W.wholeHelp(planValue)}
          error={errors.value ?? null}
        />
      )}
      <EndsField
        value={form.ends}
        min={firstDay}
        max={lastDay}
        error={errors.ends ?? null}
        onChange={(ends) => change({ ...form, ends })}
      />
      <Field
        label={W.reason}
        value={form.reason}
        onChange={(reason) => change({ ...form, reason })}
        help={W.reasonHelp}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{W.emailed(org)}</p>
    </Dialog>
  );
}

function FieldError({ id, error }: { id: string; error: string | null }) {
  if (error == null) return null;

  return (
    <p id={id} className="desk-error">
      <Glyph name="alert" size={15} weight={2.2} />
      {error}
    </p>
  );
}

function WhatField({
  selectRef,
  value,
  error,
  onChange,
}: {
  selectRef: RefObject<HTMLSelectElement | null>;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const id = useId();

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {W.what}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <select
          ref={selectRef}
          id={id}
          className="so-select"
          value={value}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{W.pick}</option>
          <optgroup label={W.limits}>
            {LIMIT_TARGETS.map((one) => (
              <option key={targetId(one)} value={targetId(one)}>
                {targetName(one)}
              </option>
            ))}
          </optgroup>
          <optgroup label={W.features}>
            {FEATURE_TARGETS.map((one) => (
              <option key={targetId(one)} value={targetId(one)}>
                {targetName(one)}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

function SwitchField({
  value,
  plan,
  error,
  onChange,
}: {
  value: OverrideForm['switched'];
  plan: string;
  error: string | null;
  onChange: (value: 'on' | 'off') => void;
}) {
  const id = useId();
  const told = [`${id}-help`, error == null ? null : `${id}-error`].filter(Boolean).join(' ');

  return (
    <fieldset className="so-switch">
      <legend className="desk-label">{W.newValue}</legend>
      <div className="so-switch-row">
        {(['on', 'off'] as const).map((one) => (
          <label key={one} className="so-switch-one">
            <input
              type="radio"
              name={id}
              checked={value === one}
              data-wrong={error == null ? undefined : true}
              aria-describedby={told}
              onChange={() => onChange(one)}
            />
            {one === 'on' ? W.on : W.off}
          </label>
        ))}
      </div>
      <p id={`${id}-help`} className="desk-help">
        {W.switchFoot(plan)}
      </p>
      <FieldError id={`${id}-error`} error={error} />
    </fieldset>
  );
}

function EndsField({
  value,
  min,
  max,
  error,
  onChange,
}: {
  value: string;
  min: string;
  max: string;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const told = [`${id}-help`, error == null ? null : `${id}-error`].filter(Boolean).join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {W.ends}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          id={id}
          type="date"
          value={value}
          min={min}
          max={max}
          aria-invalid={error != null}
          aria-describedby={told}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <p id={`${id}-help`} className="desk-help">
        {W.endsHelp(min, max)}
      </p>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

function EndAsk({
  org,
  override,
  onKeep,
  onEnd,
}: {
  org: string;
  override: Override;
  onKeep: () => void;
  onEnd: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const name = targetName(override.target);

  const go = () => {
    setPressed(true);
    if (reason.trim() === '') {
      setError('Enter the reason.');
      input.current?.focus();
      return;
    }
    onEnd(reason);
  };

  return (
    <Ask
      title={W.endTitle(name)}
      line={W.endLine(org, valueWords(override.planValue))}
      keep={W.endKeep}
      go={W.endGo}
      red={false}
      first={input}
      onKeep={onKeep}
      onGo={go}
    >
      <Field
        label={W.reason}
        value={reason}
        inputRef={input}
        onChange={(next) => {
          setReason(next);
          if (pressed) setError(next.trim() === '' ? 'Enter the reason.' : null);
        }}
        help={W.reasonHelp}
        error={error}
      />
    </Ask>
  );
}
