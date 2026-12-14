import { ApiError, type SupportPlansVersion } from '@soirely/api-client';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { AskAlert, Dialog, Field, RowWords, Tag } from '../../components/SettingsParts.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { focusWhenFree, stillHeld } from '../../layers.ts';
import { supportDay } from './supportBillingWords.ts';

type Errors = Partial<Record<'to' | 'reason', string>>;

type Answer =
  | { kind: 'moved' }
  | { kind: 'withdrawn' }
  | { kind: 'alreadyOn' }
  | { kind: 'noReason' }
  | { kind: 'failed' };

async function moveTo(organisationId: string, to: string, reason: string): Promise<Answer> {
  try {
    await api.moveSupportPlansVersion(organisationId, to, reason);

    return { kind: 'moved' };
  } catch (error) {
    if (!(error instanceof ApiError)) return { kind: 'failed' };
    if (error.status === 409 && error.problem.plansVersion === 'withdrawn')
      return { kind: 'withdrawn' };
    if (error.status === 409 && error.problem.plansVersion === 'already_on')
      return { kind: 'alreadyOn' };
    if (error.status === 422) return { kind: 'noReason' };

    return { kind: 'failed' };
  }
}

function scrollToTop(within: Element | null): void {
  const body = within?.closest('.desk-dialog-body');
  if (body != null) body.scrollTop = 0;
}

/** sc-147458: Change plans version… in the header of the Subscription card, and its dialog (SupportPlansVersion.dc.html). */
export function ChangePlansVersion({
  organisationId,
  organisation,
  on,
  timeZone,
  onMoved,
}: {
  organisationId: string;
  organisation: string;
  on: string;
  timeZone: string;
  onMoved: (to: string) => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);

  return (
    <>
      <button type="button" className="button" onClick={() => setAsking(true)}>
        {t('support.billing.plansVersion.action')}
      </button>
      {asking && (
        <VersionDialog
          organisationId={organisationId}
          organisation={organisation}
          on={on}
          timeZone={timeZone}
          onDismiss={() => setAsking(false)}
          onMoved={(to) => {
            setAsking(false);
            onMoved(to);
          }}
        />
      )}
    </>
  );
}

function useVersions(organisationId: string) {
  const [versions, setVersions] = useState<readonly SupportPlansVersion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reads, setReads] = useState(0);

  useEffect(() => {
    let live = true;
    api.supportPlansVersions(organisationId).then(
      (value) => {
        if (live) setVersions(value);
      },
      () => {
        if (live) setFailed(true);
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, reads]);

  return { versions, failed, reload: () => setReads((n) => n + 1) };
}

function VersionDialog({
  organisationId,
  organisation,
  on,
  timeZone,
  onDismiss,
  onMoved,
}: {
  organisationId: string;
  organisation: string;
  on: string;
  timeZone: string;
  onDismiss: () => void;
  onMoved: (to: string) => void;
}) {
  const { t } = useTranslation();
  const { versions, failed: listFailed, reload } = useVersions(organisationId);
  const [to, setTo] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [pressed, setPressed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [gone, setGone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const staleList = useRef<{
    versions: readonly SupportPlansVersion[] | null;
    held: Element | null;
  } | null>(null);

  useEffect(() => {
    const stale = staleList.current;
    if (stale == null || versions === stale.versions) return;
    staleList.current = null;
    focusWhenFree(() => (stillHeld(stale.held) ? first.current : null));
  }, [versions]);

  const check = (next: { to: string | null; reason: string }): Errors => {
    const found: Errors = {};
    if (next.to == null) found.to = t('support.billing.plansVersion.chooseOne');
    else if (next.to === on) found.to = t('support.billing.plansVersion.alreadyOn', { name: on });
    if (next.reason.trim() === '') found.reason = t('support.billing.plansVersion.enterReason');

    return found;
  };

  const change = (next: { to: string | null; reason: string }) => {
    setTo(next.to);
    setReason(next.reason);
    if (!pressed) return;
    const now = check(next);
    setErrors((shown) => ({
      ...(shown.to != null && now.to != null ? { to: now.to } : {}),
      ...(shown.reason != null && now.reason != null ? { reason: now.reason } : {}),
    }));
  };

  const focusFirstWrong = (found: Errors) => {
    focusWhenFree(() =>
      found.to != null
        ? first.current
        : document.querySelector<HTMLElement>('.desk-dialog [aria-invalid="true"]'),
    );
  };

  const save = async () => {
    if (busy) return;
    const found = check({ to, reason });
    setPressed(true);
    setErrors(found);
    setFailed(false);
    if (Object.keys(found).length > 0 || to == null) {
      focusFirstWrong(found);
      return;
    }
    setBusy(true);
    const answer = await moveTo(organisationId, to, reason.trim());
    setBusy(false);
    switch (answer.kind) {
      case 'moved':
        onMoved(to);
        return;
      case 'withdrawn':
        setGone(to);
        setTo(null);
        scrollToTop(first.current);
        staleList.current = { versions, held: document.activeElement };
        reload();
        return;
      case 'alreadyOn': {
        const shown = { to: t('support.billing.plansVersion.alreadyOn', { name: to }) };
        setErrors(shown);
        focusFirstWrong(shown);
        return;
      }
      case 'noReason': {
        const shown = { reason: t('support.billing.plansVersion.enterReason') };
        setErrors(shown);
        focusFirstWrong(shown);
        return;
      }
      case 'failed':
        setFailed(true);
    }
  };

  return (
    <Dialog
      title={t('support.billing.plansVersion.title')}
      verb={t('support.billing.plansVersion.verb')}
      busy={busy ? t('support.billing.plansVersion.moving') : undefined}
      first={first}
      onDismiss={onDismiss}
      onConfirm={() => void save()}
    >
      {gone != null && (
        <AskAlert>{t('support.billing.plansVersion.withdrawn', { name: gone })}</AskAlert>
      )}
      {failed && <AskAlert>{t('support.billing.plansVersion.failed')}</AskAlert>}
      {listFailed && <AskAlert>{t('support.billing.plansVersion.listFailed')}</AskAlert>}
      <dl className="ct-facts">
        <div className="ct-fact">
          <dt>{t('support.billing.plansVersion.organisation')}</dt>
          <dd>{organisation}</dd>
        </div>
      </dl>
      <Versions
        versions={versions ?? []}
        timeZone={timeZone}
        picked={to}
        error={errors.to ?? null}
        firstRef={first}
        onPick={(name) => {
          setGone(null);
          change({ to: name, reason });
        }}
      />
      <p className="spv-line" aria-live="polite">
        {to == null || to === on
          ? t('support.billing.plansVersion.lineNone', { organisation })
          : t('support.billing.plansVersion.line', { organisation, from: on, to })}
      </p>
      <Field
        label={t('support.billing.plansVersion.reason')}
        value={reason}
        onChange={(next) => change({ to, reason: next })}
        help={t('support.billing.plansVersion.reasonHelp')}
        error={errors.reason ?? null}
      />
    </Dialog>
  );
}

function Versions({
  versions,
  timeZone,
  picked,
  error,
  firstRef,
  onPick,
}: {
  versions: readonly SupportPlansVersion[];
  timeZone: string;
  picked: string | null;
  error: string | null;
  firstRef: RefObject<HTMLInputElement | null>;
  onPick: (name: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const locale = dateLocale();
  const firstFocus = picked ?? versions[0]?.name;

  return (
    <fieldset
      className="desk-choices spv-versions"
      role="radiogroup"
      aria-invalid={error != null}
      aria-describedby={error == null ? undefined : `${id}-error`}
    >
      <legend className="desk-label">{t('support.billing.plansVersion.legend')}</legend>
      <ul className="desk-rows">
        {versions.map((version) => (
          <li key={version.name}>
            <label className={version.name === picked ? 'desk-row is-picked' : 'desk-row'}>
              <RowWords
                title={version.name}
                tag={
                  <>
                    {version.inForce && (
                      <Tag kind="now" word={t('support.billing.plansVersion.inForce')} />
                    )}
                    {version.on && (
                      <span className="desk-tag">{t('support.billing.plansVersion.onIt')}</span>
                    )}
                  </>
                }
                lines={[
                  t('support.billing.plansVersion.published', {
                    date: supportDay(version.publishedAt, locale, timeZone),
                  }),
                ]}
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
