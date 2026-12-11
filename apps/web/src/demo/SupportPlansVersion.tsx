import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { AskAlert, Dialog, Field, RowWords, Tag } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import type { SupportBilling as Billing } from './supportBilling.ts';
import {
  NOW,
  OPENS_DIALOG,
  OPENS_REFUSED,
  PUBLISHED,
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
  versionFormFor,
} from './supportPlansVersion.ts';
import '../components/SettingsParts.css';
import '../components/desk.css';
import './supportPlansVersion.css';

interface Told {
  words: string;
  audit: string;
}

/** sc-147458: the Subscription card on sc-3952's Billing page, with Change plans version… in its header (SupportPlansVersion.dc.html). */
export function PlansVersionCard({
  billing: first,
  start,
  fallback,
  children,
}: {
  billing: Billing;
  start: SupportVersionState | null;
  fallback: ReactNode;
  children: (billing: Billing) => ReactNode;
}) {
  const card = useRef<HTMLElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [billing, setBilling] = useState(first);
  const [asking, setAsking] = useState(() => start != null && OPENS_DIALOG.includes(start));
  const [told, setTold] = useState<Told | null>(() =>
    start === 'versionMoved'
      ? {
          words: W.movedNotice(first.organisation.name, first.plansVersion.name),
          audit: auditLine(
            first.history[0]?.from ?? '',
            first.plansVersion.name,
            first.history[0]?.agent?.reason ?? '',
          ),
        }
      : null,
  );

  useEffect(() => {
    const here = card.current;
    if (start == null || here == null || !('scrollIntoView' in here)) return;
    here.scrollIntoView({ block: 'start' });
  }, [start]);

  const move = (to: PlansVersion, reason: string) => {
    const from = billing.plansVersion.name;
    setBilling(moved(billing, to, reason, NOW));
    setAsking(false);
    setTold({
      words: W.movedNotice(billing.organisation.name, to.name),
      audit: auditLine(from, to.name, reason),
    });
    focusWhenFree(() => notice.current);
  };

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-subscription">
      <div className="sb-head">
        <h2 id="sb-subscription" className="sb-title">
          Subscription
        </h2>
        {fallback == null && (
          <button type="button" className="button" onClick={() => setAsking(true)}>
            {W.action}
          </button>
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
          {children(billing)}
          {told != null && (
            <div className="bl-demo-only">
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
            </div>
          )}
        </>
      )}
      {asking && (
        <VersionDialog
          org={billing.organisation.name}
          on={billing.plansVersion.name}
          start={start}
          onDismiss={() => setAsking(false)}
          onMove={move}
        />
      )}
    </section>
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
  onDismiss,
  onMove,
}: {
  org: string;
  on: string;
  start: SupportVersionState | null;
  onDismiss: () => void;
  onMove: (to: PlansVersion, reason: string) => void;
}) {
  const opened = start != null && OPENS_REFUSED.includes(start) ? refusedOnOpen(start, on) : null;
  const [published, setPublished] = useState<readonly PlansVersion[]>(
    () => opened?.published ?? PUBLISHED,
  );
  const [form, setForm] = useState<VersionForm>(() => opened?.form ?? versionFormFor(start));
  const [pressed, setPressed] = useState(opened != null);
  const [errors, setErrors] = useState<VersionErrors>(() => opened?.errors ?? {});
  const [gone, setGone] = useState<string | null>(() => opened?.gone ?? null);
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
    const to = published.find((version) => version.name === form.to);
    if (Object.keys(found).length > 0 || to == null) {
      if (found.to == null) focusWrong();
      else focusWhenFree(() => first.current);
      return;
    }
    const answered = answer(to.name, published);
    if (answered.kind === 'withdrawn') {
      setPublished(answered.left);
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
  const to = form.to ?? '';
  const answered = answer(to, PUBLISHED);
  if (start === 'versionWithdrawn' && answered.kind === 'withdrawn') {
    return { published: answered.left, form: { ...form, to: null }, errors: {}, gone: to };
  }

  return { published: PUBLISHED, form, errors: checkVersion(form, on), gone: null };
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
