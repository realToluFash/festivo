import { ApiError, type SupportTrial, type SupportTrialAnswer } from '@soirely/api-client';
import { moneyLanguage, readWhole } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { Dialog, Field } from '../../components/SettingsParts.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { supportDay } from './supportBillingWords.ts';
import '../../components/SettingsParts.css';
import '../../components/desk.css';
import './supportTrial.css';

const DAY_MS = 86_400_000;

type Asking = 'start' | 'extend';
type Errors = Partial<Record<'days' | 'reason', string>>;

function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
}

function useAt(): (iso: string) => string {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (iso) =>
    t('support.billing.trial.at', {
      day: supportDay(iso, locale, 'UTC'),
      time: new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'UTC',
      }).format(new Date(iso)),
    });
}

function daysOf(raw: string, most: number, locale: string): number | null {
  const days = readWhole(raw, moneyLanguage(locale));

  return days != null && days >= 1 && days <= most ? days : null;
}

/** The API's refusal, under the field it names; anything else under the reason. */
function refusalOf(error: unknown, failed: string): Errors {
  if (error instanceof ApiError && error.status === 422) {
    const fields = error.fieldErrors();
    const found: Errors = {};
    if (fields.days != null) found.days = fields.days;
    if (fields.reason != null) found.reason = fields.reason;
    if (found.days != null || found.reason != null) return found;
  }
  if (error instanceof ApiError && error.status === 409 && error.problem.detail != null)
    return { reason: error.problem.detail };

  return { reason: failed };
}

/** sc-147457: Start Enterprise trial… or Extend trial…, in the Subscription card's header. */
export function TrialAction({
  trial,
  onAsk,
}: {
  trial: SupportTrial;
  onAsk: (asking: Asking) => void;
}) {
  const { t } = useTranslation();
  const action: Asking | null =
    trial.state === 'never' ? 'start' : trial.state === 'on' && trial.canExtend ? 'extend' : null;
  if (action == null) return null;

  return (
    <button type="button" className="button" onClick={() => onAsk(action)}>
      {t(`support.billing.trial.${action}`)}
    </button>
  );
}

export function TrialFact({ trial }: { trial: SupportTrial }) {
  const { t } = useTranslation();
  const at = useAt();

  switch (trial.state) {
    case 'never':
      return <>{t('support.billing.trial.never', { days: trial.days })}</>;
    case 'had':
      return <>{t('support.billing.trial.had')}</>;
    case 'paid':
      return <>{t('support.billing.trial.paid')}</>;
    case 'on':
      return (
        <span className="trial-fact">
          <span>{t('support.billing.trial.onEnds', { at: at(trial.endsAt ?? '') })}</span>
          <span className="trial-line">
            {trial.extendedDays === 0
              ? t('support.billing.trial.notExtended', { most: trial.extensionDays })
              : t('support.billing.trial.extendedLine', { count: trial.extendedDays })}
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

/** The dialog Start or Extend opens; `onDone` is handed the trial as the API saved it. */
export function TrialDialog({
  asking,
  organisationId,
  organisation,
  timeZone,
  trial,
  onDismiss,
  onDone,
}: {
  asking: Asking;
  organisationId: string;
  organisation: string;
  timeZone: string;
  trial: SupportTrial;
  onDismiss: () => void;
  onDone: (notice: string) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const at = useAt();
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  const [pressed, setPressed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const sending = useRef(false);
  const first = useRef<HTMLInputElement>(null);
  const reasonInput = useRef<HTMLInputElement>(null);
  const focusWrong = useFocusFirstWrong();
  const [now] = useState(() => new Date().toISOString());
  const most = trial.extensionDays;
  const extendBy = daysOf(days, most, locale);
  const ends = trial.endsAt ?? now;

  const check = (form: { days: string; reason: string }): Errors => {
    const found: Errors = {};
    if (asking === 'extend') {
      if (form.days.trim() === '') found.days = t('support.billing.trial.daysBlank', { most });
      else if (daysOf(form.days, most, locale) == null)
        found.days = t('support.billing.trial.daysRange', { most });
    }
    if (form.reason.trim() === '') found.reason = t('support.billing.trial.reasonBlank');

    return found;
  };

  const change = (form: { days: string; reason: string }) => {
    setDays(form.days);
    setReason(form.reason);
    if (!pressed) return;
    const found = check(form);
    setErrors((shown) => ({
      ...(found.days != null && shown.days != null ? { days: found.days } : {}),
      ...(found.reason != null && shown.reason != null ? { reason: found.reason } : {}),
    }));
  };

  const saved = (answer: SupportTrialAnswer) => {
    const day = supportDay(answer.endsAt, locale, timeZone);
    onDone(
      asking === 'start'
        ? t('support.billing.trial.startedNotice', { organisation, day })
        : t('support.billing.trial.extendedNotice', { day }),
    );
  };

  const save = () => {
    if (sending.current) return;
    const found = check({ days, reason });
    setPressed(true);
    setErrors(found);
    if (found.days != null || found.reason != null) {
      focusWrong();
      return;
    }
    sending.current = true;
    const sent =
      asking === 'start'
        ? api.startSupportTrial(organisationId, reason.trim())
        : api.extendSupportTrial(organisationId, extendBy ?? 0, reason.trim());
    sent.then(saved, (error: unknown) => {
      sending.current = false;
      setErrors(refusalOf(error, t('support.billing.trial.failed')));
      focusWrong();
    });
  };

  const reasonField = (
    <Field
      label={t('support.billing.trial.reason')}
      value={reason}
      onChange={(next) => change({ days, reason: next })}
      inputRef={asking === 'start' ? first : reasonInput}
      help={t('support.billing.trial.reasonHelp')}
      error={errors.reason ?? null}
    />
  );

  return asking === 'start' ? (
    <Dialog
      title={t('support.billing.trial.startTitle')}
      verb={t('support.billing.trial.startVerb')}
      first={first}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <Facts
        rows={[
          [t('support.billing.trial.organisation'), organisation],
          [t('support.billing.trial.plan'), t('support.billing.trial.planChange')],
          [t('support.billing.trial.source'), t('support.billing.trial.sourceLine')],
          [
            t('support.billing.trial.ends'),
            t('support.billing.trial.endsIn', {
              at: at(addDays(now, trial.days)),
              days: trial.days,
            }),
          ],
        ]}
      />
      {reasonField}
      <p className="desk-help">{t('support.billing.trial.startLine', { organisation })}</p>
    </Dialog>
  ) : (
    <Dialog
      title={t('support.billing.trial.extendTitle')}
      verb={t('support.billing.trial.extendVerb')}
      first={first}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <Facts
        rows={[
          [t('support.billing.trial.organisation'), organisation],
          [t('support.billing.trial.endsNow'), at(ends)],
        ]}
      />
      <Field
        label={t('support.billing.trial.days')}
        value={days}
        onChange={(next) => change({ days: next, reason })}
        inputRef={first}
        inputMode="numeric"
        help={t('support.billing.trial.daysHelp', { most })}
        error={errors.days ?? null}
      />
      <p className="trial-new" aria-live="polite">
        {extendBy == null
          ? t('support.billing.trial.newEndNone', { most })
          : t('support.billing.trial.newEnd', { at: at(addDays(ends, extendBy)) })}
      </p>
      {reasonField}
      <p className="desk-help">{t('support.billing.trial.extendLine')}</p>
    </Dialog>
  );
}
