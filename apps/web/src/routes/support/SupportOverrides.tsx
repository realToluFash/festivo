import {
  ApiError,
  type SupportOverride,
  type SupportOverrideAdd,
  type SupportOverrides,
} from '@soirely/api-client';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { Ask, Dialog, Field } from '../../components/SettingsParts.tsx';
import { dateLocale } from '../../i18n/index.ts';
import {
  BLANK_OVERRIDE,
  type OverrideErrors,
  type OverrideField,
  type OverrideForm,
  amountOf,
  atLine,
  checkOverride,
  day,
  endsLine,
  offersOf,
  serverErrors,
  targetId,
  targetName,
  valueWords,
} from './supportOverridesWords.ts';
import '../../components/SettingsParts.css';
import '../../components/desk.css';
import './supportOverrides.css';

/** sc-147454: the Overrides card, with Add override… and End now…, as /demo/support/billing?state=overrides has it; `fallback` stands in while its read loads or fails. */
export function OverridesCard({
  organisationId,
  organisation,
  overrides,
  fallback,
}: {
  organisationId: string;
  organisation: string;
  overrides: SupportOverrides | null;
  fallback: ReactNode;
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);

  return (
    <section className="sb-card" aria-labelledby="sb-overrides">
      <div className="sb-head">
        <h2 id="sb-overrides" className="sb-title">
          {t('support.billing.sections.overrides')}
        </h2>
        {overrides?.window != null && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            {t('support.billing.overrides.add')}
          </button>
        )}
      </div>
      {overrides == null ? (
        fallback
      ) : (
        <Overrides
          organisationId={organisationId}
          organisation={organisation}
          overrides={overrides}
          adding={adding}
          onAdding={setAdding}
        />
      )}
    </section>
  );
}

function Overrides({
  organisationId,
  organisation,
  overrides: start,
  adding,
  onAdding: setAdding,
}: {
  organisationId: string;
  organisation: string;
  overrides: SupportOverrides;
  adding: boolean;
  onAdding: (adding: boolean) => void;
}) {
  const { t } = useTranslation();
  const [overrides, setOverrides] = useState(start);
  const [ending, setEnding] = useState<SupportOverride | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const W = (key: string, values: Record<string, unknown> = {}) =>
    t(`support.billing.overrides.${key}`, values);

  const added = (made: SupportOverride) => {
    setOverrides((now) => ({ ...now, active: [made, ...now.active] }));
    setAdding(false);
    setTold(W('added'));
  };

  const ended = (done: SupportOverride) => {
    setOverrides((now) => ({
      ...now,
      active: now.active.filter((one) => one.id !== done.id),
      ended: [done, ...now.ended],
    }));
    setEnding(null);
    setTold(W('endedNotice'));
  };

  const none = overrides.active.length === 0 && overrides.ended.length === 0;

  return (
    <>
      {told != null && (
        <div className="sw-notice is-done" role="status">
          <span className="sw-notice-mark" aria-hidden="true">
            <Glyph name="tick" size={15} weight={3} />
          </span>
          <p className="sw-notice-words">{told}</p>
        </div>
      )}
      {none ? (
        <p className="sb-none">{t('support.billing.none.overrides')}</p>
      ) : (
        <>
          <h3 className="sb-sub">{W('active')}</h3>
          {overrides.active.length === 0 ? (
            <p className="sb-none">{W('noActive')}</p>
          ) : (
            <ul className="sb-rows">
              {overrides.active.map((one) => (
                <ActiveRow key={one.id} override={one} onEnd={() => setEnding(one)} />
              ))}
            </ul>
          )}
          {overrides.ended.length > 0 && (
            <>
              <h3 className="sb-sub">{W('ended')}</h3>
              <ul className="sb-rows">
                {overrides.ended.map((one) => (
                  <EndedRow key={one.id} override={one} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {adding && (
        <AddDialog
          organisationId={organisationId}
          organisation={organisation}
          overrides={overrides}
          onDismiss={() => setAdding(false)}
          onAdd={added}
        />
      )}
      {ending != null && (
        <EndAsk
          organisationId={organisationId}
          organisation={organisation}
          override={ending}
          onKeep={() => setEnding(null)}
          onEnd={ended}
        />
      )}
    </>
  );
}

function ActiveRow({ override, onEnd }: { override: SupportOverride; onEnd: () => void }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const name = targetName(override.target, t);
  const W = (key: string, values: Record<string, unknown> = {}) =>
    t(`support.billing.overrides.${key}`, values);

  return (
    <li className="sb-row so-row">
      <span className="ct-strong">{name}</span>
      <button
        type="button"
        className="desk-text so-end"
        aria-label={W('endNowName', { name })}
        onClick={onEnd}
      >
        {W('endNow')}
      </button>
      <span className="so-line">
        {W('values', {
          plan: valueWords(override.target, override.planValue, locale, t),
          given: valueWords(override.target, override.value, locale, t),
        })}{' '}
        · {W('endsLine', { at: endsLine(override, locale, t) })}
      </span>
      <span className="so-line sb-agent">
        {W('by', { agent: override.agent, reason: override.reason })}
      </span>
    </li>
  );
}

function EndedRow({ override }: { override: SupportOverride }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const ended = override.ended;
  if (ended == null) return null;
  const W = (key: string, values: Record<string, unknown> = {}) =>
    t(`support.billing.overrides.${key}`, values);

  return (
    <li className="sb-row so-row">
      <span className="ct-strong">{targetName(override.target, t)}</span>
      <span className="so-line">
        {W('values', {
          plan: valueWords(override.target, override.planValue, locale, t),
          given: valueWords(override.target, override.value, locale, t),
        })}
      </span>
      <span className="so-line sb-agent">
        {ended.by == null
          ? W('onItsDate', { at: endsLine(override, locale, t) })
          : W('endedBy', {
              agent: ended.by,
              at: atLine(ended.at, locale, t),
              reason: ended.reason ?? '',
            })}
      </span>
    </li>
  );
}

function AddDialog({
  organisationId,
  organisation,
  overrides,
  onDismiss,
  onAdd,
}: {
  organisationId: string;
  organisation: string;
  overrides: SupportOverrides;
  onDismiss: () => void;
  onAdd: (made: SupportOverride) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [form, setForm] = useState<OverrideForm>(BLANK_OVERRIDE);
  const [pressed, setPressed] = useState(false);
  const [errors, setErrors] = useState<OverrideErrors>({});
  const [failed, setFailed] = useState(false);
  const [focusFirst, setFocusFirst] = useState(0);
  const sending = useRef(false);
  const first = useRef<HTMLSelectElement>(null);
  const { limits, features } = offersOf(overrides);
  const offer = [...limits, ...features].find((one) => targetId(one.target) === form.target);
  const planValue = offer == null ? null : valueWords(offer.target, offer.planValue, locale, t);
  const window = overrides.window;
  const W = (key: string, values: Record<string, unknown> = {}) =>
    t(`support.billing.overrides.${key}`, values);

  useEffect(() => {
    if (focusFirst === 0) return;
    document
      .querySelector<HTMLElement>('.desk-dialog :is([aria-invalid="true"], [data-wrong])')
      ?.focus();
  }, [focusFirst]);

  const change = (next: OverrideForm) => {
    setForm(next);
    if (!pressed) return;
    const now = checkOverride(next, overrides, locale, t);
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
    if (sending.current) return;
    const found = checkOverride(form, overrides, locale, t);
    setPressed(true);
    setErrors(found);
    setFailed(false);
    if (Object.keys(found).length > 0 || offer == null) {
      setFocusFirst((n) => n + 1);
      return;
    }
    const body: SupportOverrideAdd = {
      limit: offer.target.kind === 'limit' ? offer.target.key : null,
      feature: offer.target.kind === 'feature' ? offer.target.key : null,
      value:
        offer.target.kind === 'limit' ? String(amountOf(offer.target, form.amount, locale)) : null,
      endsOn: form.ends,
      reason: form.reason.trim(),
    };
    sending.current = true;
    api.addSupportOverride(organisationId, body).then(
      (made) => {
        sending.current = false;
        onAdd(made);
      },
      (error: unknown) => {
        sending.current = false;
        if (error instanceof ApiError && error.status === 422) {
          setErrors(serverErrors(error.fieldErrors()));
          setFocusFirst((n) => n + 1);
        } else setFailed(true);
      },
    );
  };

  return (
    <Dialog
      title={W('title')}
      verb={W('verb')}
      first={first}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <WhatField
        selectRef={first}
        overrides={overrides}
        value={form.target}
        error={errors.target ?? null}
        onChange={(picked) => change({ ...form, target: picked })}
      />
      {offer?.target.kind === 'feature' ? (
        <OnField />
      ) : (
        <Field
          label={W('newValue')}
          value={form.amount}
          onChange={(amount) => change({ ...form, amount })}
          inputMode="numeric"
          help={planValue == null ? W('wholeHelpBare') : W('wholeHelp', { plan: planValue })}
          error={errors.value ?? null}
        />
      )}
      {window != null && (
        <EndsField
          value={form.ends}
          min={window.first}
          max={window.last}
          error={errors.ends ?? null}
          onChange={(ends) => change({ ...form, ends })}
        />
      )}
      <Field
        label={W('reason')}
        value={form.reason}
        onChange={(reason) => change({ ...form, reason })}
        help={W('reasonHelp')}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{W('emailed', { organisation })}</p>
      {failed && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {W('failed')}
        </p>
      )}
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
  overrides,
  value,
  error,
  onChange,
}: {
  selectRef: RefObject<HTMLSelectElement | null>;
  overrides: SupportOverrides;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { limits, features } = offersOf(overrides);
  const W = (key: string) => t(`support.billing.overrides.${key}`);

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {W('what')}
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
          <option value="">{W('pick')}</option>
          {limits.length > 0 && (
            <optgroup label={W('limits')}>
              {limits.map((one) => (
                <option key={targetId(one.target)} value={targetId(one.target)}>
                  {targetName(one.target, t)}
                </option>
              ))}
            </optgroup>
          )}
          {features.length > 0 && (
            <optgroup label={W('features')}>
              {features.map((one) => (
                <option key={targetId(one.target)} value={targetId(one.target)}>
                  {targetName(one.target, t)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

function OnField() {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div
      className="desk-field"
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-help`}
    >
      <p id={`${id}-label`} className="desk-label">
        {t('support.billing.overrides.newValue')}
      </p>
      <p className="so-fixed">{t('support.billing.overrides.on')}</p>
      <p id={`${id}-help`} className="desk-help">
        {t('support.billing.overrides.onFoot')}
      </p>
    </div>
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
  const { t } = useTranslation();
  const locale = dateLocale();
  const id = useId();
  const told = [`${id}-help`, error == null ? null : `${id}-error`].filter(Boolean).join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {t('support.billing.overrides.ends')}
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
        {t('support.billing.overrides.endsHelp', {
          first: day(min, locale),
          last: day(max, locale),
        })}
      </p>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

function EndAsk({
  organisationId,
  organisation,
  override,
  onKeep,
  onEnd,
}: {
  organisationId: string;
  organisation: string;
  override: SupportOverride;
  onKeep: () => void;
  onEnd: (done: SupportOverride) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const name = targetName(override.target, t);
  const refused = t('support.billing.overrides.refused.reason');
  const W = (key: string, values: Record<string, unknown> = {}) =>
    t(`support.billing.overrides.${key}`, values);

  const go = () => {
    if (sending.current) return;
    setPressed(true);
    setFailed(undefined);
    if (reason.trim() === '') {
      setError(refused);
      input.current?.focus();
      return;
    }
    sending.current = true;
    api.endSupportOverride(organisationId, override.id, reason.trim()).then(
      (done) => {
        sending.current = false;
        onEnd(done);
      },
      (problem: unknown) => {
        sending.current = false;
        const fields = problem instanceof ApiError ? problem.fieldErrors() : {};
        if (fields.reason != null) setError(fields.reason);
        else setFailed(W('failed'));
      },
    );
  };

  return (
    <Ask
      title={W('endTitle', { name })}
      line={W('endLine', {
        organisation,
        plan: valueWords(override.target, override.planValue, locale, t),
      })}
      keep={W('endKeep')}
      go={W('endGo')}
      red={false}
      first={input}
      failed={failed}
      onKeep={onKeep}
      onGo={go}
    >
      <Field
        label={W('reason')}
        value={reason}
        inputRef={input}
        onChange={(next) => {
          setReason(next);
          if (pressed) setError(next.trim() === '' ? refused : null);
        }}
        help={W('reasonHelp')}
        error={error}
      />
    </Ask>
  );
}
