import { type RefObject, useEffect, useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { AskAlert, Dialog, Field, RowWords, Tag } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import type { SupportBilling as Billing, Told } from './supportBilling.ts';
import {
  NOW,
  OPENS_DIALOG,
  OPENS_REFUSED,
  type PlansVersion,
  type SupportVersionState,
  VERSION_WORDS as W,
  type VersionErrors,
  type VersionField,
  type VersionForm,
  answer,
  auditLine,
  checkVersion,
  inForce,
  moved,
  publishedOnOpen,
  versionFormFor,
} from './supportPlansVersion.ts';
import '../components/SettingsParts.css';
import '../components/desk.css';
import './supportPlansVersion.css';

/** sc-147458: Change plans version… in the header of sc-3952's Subscription card, and its dialog (SupportPlansVersion.dc.html). */
export function ChangePlansVersion({
  billing,
  start,
  onDone,
}: {
  billing: Billing;
  start: SupportVersionState | null;
  onDone: (next: Billing, told: Told) => void;
}) {
  const [opening, setOpening] = useState(() =>
    start != null && OPENS_DIALOG.includes(start) ? start : null,
  );
  const [asking, setAsking] = useState(opening != null);
  const [published, setPublished] = useState(() => publishedOnOpen(opening));

  const close = () => {
    setAsking(false);
    if (opening === 'versionListFailed') setPublished(publishedOnOpen(null));
    setOpening(null);
  };

  const move = (to: PlansVersion, reason: string) => {
    close();
    onDone(moved(billing, to, reason, NOW), {
      words: W.movedNotice(billing.organisation.name, to.name),
      audit: auditLine(billing.organisation.name, billing.plansVersion.name, to.name, reason),
    });
  };

  return (
    <>
      <button type="button" className="button" onClick={() => setAsking(true)}>
        {W.action}
      </button>
      {asking && (
        <VersionDialog
          org={billing.organisation.name}
          on={billing.plansVersion.name}
          start={opening}
          published={published}
          onWithdrawn={setPublished}
          onDismiss={close}
          onMove={move}
        />
      )}
    </>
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

function VersionDialog({
  org,
  on,
  start,
  published,
  onWithdrawn,
  onDismiss,
  onMove,
}: {
  org: string;
  on: string;
  start: SupportVersionState | null;
  published: readonly PlansVersion[];
  onWithdrawn: (left: readonly PlansVersion[]) => void;
  onDismiss: () => void;
  onMove: (to: PlansVersion, reason: string) => void;
}) {
  const opened = start != null && OPENS_REFUSED.includes(start) ? refusedOnOpen(start, on) : null;
  const [form, setForm] = useState<VersionForm>(() => opened?.form ?? versionFormFor(start));
  const [pressed, setPressed] = useState(opened != null);
  const [errors, setErrors] = useState<VersionErrors>(() => opened?.errors ?? {});
  const [gone, setGone] = useState<string | null>(() => opened?.gone ?? null);
  const [failed, setFailed] = useState(start === 'versionMoveFailed');
  const first = useRef<HTMLInputElement>(null);
  const focusWrong = useFocusFirstWrong();
  const current = inForce(published, NOW);

  const change = (next: VersionForm) => {
    setForm(next);
    if (!pressed) return;
    const now = checkVersion(next, on);
    setErrors((shown) => {
      const kept: VersionErrors = {};
      for (const key of Object.keys(now) as VersionField[]) {
        const words = now[key];
        if (words != null && shown[key] != null) kept[key] = words;
      }

      return kept;
    });
  };

  const save = () => {
    const found = checkVersion(form, on);
    setPressed(true);
    setErrors(found);
    setFailed(false);
    const to = published.find((version) => version.name === form.to);
    if (Object.keys(found).length > 0 || to == null) {
      if (found.to == null) focusWrong();
      else focusWhenFree(() => first.current);
      return;
    }
    const answered = answer(to.name, published);
    if (answered.kind === 'withdrawn') {
      onWithdrawn(answered.left);
      setGone(to.name);
      setForm({ ...form, to: null });
      focusWhenFree(() => first.current);
      return;
    }
    onMove(to, form.reason.trim());
  };

  return (
    <Dialog title={W.title} verb={W.verb} first={first} onDismiss={onDismiss} onConfirm={save}>
      {gone != null && <AskAlert>{W.withdrawn(gone)}</AskAlert>}
      {failed && <AskAlert>{W.moveFailed}</AskAlert>}
      {start === 'versionListFailed' && <AskAlert>{W.listFailed}</AskAlert>}
      <dl className="ct-facts">
        <div className="ct-fact">
          <dt>{W.organisation}</dt>
          <dd>{org}</dd>
        </div>
      </dl>
      <Versions
        published={published}
        inForce={current}
        on={on}
        picked={form.to}
        error={errors.to ?? null}
        firstRef={first}
        onPick={(to) => {
          setGone(null);
          change({ ...form, to });
        }}
      />
      <p className="spv-line" aria-live="polite">
        {W.line(org, on, form.to)}
      </p>
      <Field
        label={W.reason}
        value={form.reason}
        onChange={(reason) => change({ ...form, reason })}
        help={W.reasonHelp}
        error={errors.reason ?? null}
      />
    </Dialog>
  );
}

function refusedOnOpen(start: SupportVersionState, on: string) {
  const form = versionFormFor(start);
  if (start === 'versionWithdrawn')
    return { form: { ...form, to: null }, errors: {}, gone: form.to };

  return { form, errors: checkVersion(form, on), gone: null };
}

function Versions({
  published,
  inForce: current,
  on,
  picked,
  error,
  firstRef,
  onPick,
}: {
  published: readonly PlansVersion[];
  inForce: string | null;
  on: string;
  picked: string | null;
  error: string | null;
  firstRef: RefObject<HTMLInputElement | null>;
  onPick: (name: string) => void;
}) {
  const id = useId();
  const firstFocus = picked == null ? published[0]?.name : picked;

  return (
    <fieldset
      className="desk-choices spv-versions"
      role="radiogroup"
      aria-invalid={error != null}
      aria-describedby={error == null ? undefined : `${id}-error`}
    >
      <legend className="desk-label">{W.legend}</legend>
      <ul className="desk-rows">
        {published.map((version) => (
          <li key={version.name}>
            <label className={version.name === picked ? 'desk-row is-picked' : 'desk-row'}>
              <RowWords
                title={version.name}
                tag={
                  <>
                    {version.name === current && <Tag kind="now" word={W.inForce} />}
                    {version.name === on && <span className="desk-tag">{W.onIt}</span>}
                  </>
                }
                lines={[W.published(version.publishedAt)]}
              />
              <input
                ref={version.name === firstFocus ? firstRef : undefined}
                type="radio"
                className="desk-radio"
                name={id}
                value={version.name}
                checked={version.name === picked}
                onChange={() => onPick(version.name)}
              />
            </label>
          </li>
        ))}
      </ul>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </fieldset>
  );
}
