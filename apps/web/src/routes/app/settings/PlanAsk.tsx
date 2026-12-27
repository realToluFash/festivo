import {
  ApiError,
  type ImmediateCancellation,
  type Plan,
  type PlanComparison,
  type UpgradePreview,
  type YearlyPreview,
} from '@soirely/api-client';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Ask } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { CancelNow } from './CancelNow.tsx';
import { money } from './planAndBilling.ts';
import { changeLines, longDay, planChangeDate, planName } from './planChange.ts';
import { browserZone, isRenewalConflict, renewalCutoffText } from './renewal.ts';
import './comparePlans.css';

interface Organisation {
  id: string;
  name: string;
}

/** The provider's preview, read once as its confirm opens. */
function usePreview<T>(read: () => Promise<T>): T | 'failed' | null {
  const [preview, setPreview] = useState<T | 'failed' | null>(null);
  const [once] = useState(() => read);

  useEffect(() => {
    let live = true;
    once().then(
      (value) => live && setPreview(value),
      () => live && setPreview('failed'),
    );

    return () => {
      live = false;
    };
  }, [once]);

  return preview;
}

/** "Upgrade to {plan}?" with the amount due today, then the provider's hosted checkout. */
export function UpgradeAsk({
  organisation,
  comparison,
  plan,
  onKeep,
  onOpened,
  onPaid,
  onClosed,
}: {
  organisation: Organisation;
  comparison: PlanComparison;
  plan: Plan;
  onKeep: () => void;
  onOpened: () => void;
  onPaid: () => void;
  onClosed: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const listId = useId();
  const preview = usePreview<UpgradePreview>(() => api.upgradePreview(organisation.id, plan));
  const [opening, setOpening] = useState(false);
  const [notOpened, setNotOpened] = useState(false);
  const ready = preview != null && preview !== 'failed';

  const go = () => {
    if (!ready || opening) return;
    setOpening(true);
    setNotOpened(false);
    api
      .planCheckout(organisation.id, plan)
      .then(async (transactionId) => {
        await openHostedCheckout(transactionId, onClosed, onPaid);
        onOpened();
      })
      .catch(() => {
        setNotOpened(true);
        setOpening(false);
      });
  };

  return (
    <Ask
      title={t('planAndBilling.compare.askUpgrade', { plan: planName(plan, t) })}
      line={preview == null ? t('planAndBilling.compare.previewing') : undefined}
      keep={t('planAndBilling.compare.notNow')}
      go={t('planAndBilling.compare.toPayment')}
      red={false}
      off={!ready}
      busy={opening ? t('planAndBilling.compare.toPayment') : undefined}
      failed={
        preview === 'failed'
          ? t('planAndBilling.compare.noAmount')
          : notOpened
            ? t('planAndBilling.notOpened')
            : undefined
      }
      describedBy={listId}
      onKeep={onKeep}
      onGo={go}
    >
      <div id={listId} className="cp-ask">
        {ready && (
          <>
            <p className="cp-due">
              <span>{t('planAndBilling.compare.dueToday')}</span>
              <span className="cp-due-amount">{money(preview.due, preview.currency, locale)}</span>
            </p>
            <p>
              {t('planAndBilling.compare.newPeriod', {
                date: longDay(preview.nextPaymentAt, locale),
              })}
            </p>
            <p>{t('planAndBilling.compare.appliesOnPayment')}</p>
          </>
        )}
        <ChangeList organisation={organisation} comparison={comparison} plan={plan} />
      </div>
    </Ask>
  );
}

/** "Switch to yearly?": the year's price and what is due today, charged to the saved payment method with no checkout. */
export function YearlyAsk({
  organisation,
  plan,
  onKeep,
  onSwitched,
  onUpdate,
}: {
  organisation: Organisation;
  plan: Plan;
  onKeep: () => void;
  onSwitched: () => void;
  onUpdate: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const preview = usePreview<YearlyPreview>(() => api.yearlyPreview(organisation.id));
  const [switching, setSwitching] = useState(false);
  const [refused, setRefused] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = preview != null && preview !== 'failed';

  if (refused) {
    return (
      <Ask
        title={t('planAndBilling.compare.askYearly')}
        line={t('planAndBilling.compare.yearlyRefused', {
          organisation: organisation.name,
          plan: planName(plan, t),
        })}
        told
        keep={t('planAndBilling.compare.keepMonthly')}
        go={t('planAndBilling.compare.updateMethod')}
        red={false}
        fits
        onKeep={onKeep}
        onGo={onUpdate}
      />
    );
  }

  const go = () => {
    if (!ready || switching) return;
    setSwitching(true);
    setFailed(false);
    api.switchToYearly(organisation.id).then(onSwitched, (error: unknown) => {
      setSwitching(false);
      if (error instanceof ApiError && error.is('payment_refused')) setRefused(true);
      else setFailed(true);
    });
  };

  return (
    <Ask
      title={t('planAndBilling.compare.askYearly')}
      line={
        ready
          ? t('planAndBilling.compare.yearlyLine', {
              price: money(preview.price, preview.currency, locale),
              due: money(preview.due, preview.currency, locale),
              date: longDay(preview.nextPaymentAt, locale),
            })
          : preview == null
            ? t('planAndBilling.compare.previewing')
            : undefined
      }
      keep={t('planAndBilling.compare.keepMonthly')}
      go={t('planAndBilling.compare.switchYearly')}
      red={false}
      off={!ready}
      busy={switching ? t('planAndBilling.compare.switchYearly') : undefined}
      failed={
        preview === 'failed'
          ? t('planAndBilling.compare.noAmount')
          : failed
            ? t('planAndBilling.compare.notChanged')
            : undefined
      }
      onKeep={onKeep}
      onGo={go}
    />
  );
}

/** Downgrade or Cancel plan, asked once with what changes and the date it takes effect. */
export function DowngradeAsk({
  organisation,
  comparison,
  current,
  target,
  cancels,
  ends,
  interval,
  immediateCancellation,
  onKeep,
  onRenewing,
  onScheduled,
}: {
  organisation: Organisation;
  comparison: PlanComparison | 'failed' | null;
  current: Plan;
  target: Plan;
  cancels: boolean;
  ends: string;
  interval: 'month' | 'year' | null;
  immediateCancellation?: ImmediateCancellation | null | undefined;
  onRenewing: () => void;
  onKeep: () => void;
  onScheduled: () => void;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const cancellationId = useId();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const ready = comparison != null && comparison !== 'failed';
  const locale = dateLocale();
  const timeZone = browserZone();
  const date = planChangeDate(target, ends, locale, timeZone);
  const title = cancels
    ? t('planAndBilling.compare.askCancel', { plan: planName(current, t) })
    : t('planAndBilling.compare.askDowngrade', { plan: planName(target, t) });
  const route = target === 'free' ? immediateCancellation : null;
  const cancelNow = route == null ? null : <CancelNow route={route} wordsId={cancellationId} />;

  if (renewing) {
    return (
      <Ask
        key={target === 'free' ? 'late' : undefined}
        title={title}
        line={
          target === 'free'
            ? t('planAndBilling.compare.cancelLate')
            : t('planAndBilling.compare.downgradeLate', {
                organisation: organisation.name,
                plan: planName(current, t),
                date,
              })
        }
        told
        titleFirst={route != null}
        describedBy={route == null ? undefined : cancellationId}
        keep={t('planAndBilling.compare.close')}
        onKeep={onRenewing}
      >
        {cancelNow}
      </Ask>
    );
  }

  const go = () => {
    if (!ready || sending) return;
    setSending(true);
    setFailed(false);
    api
      .schedulePlanChange(
        organisation.id,
        target,
        target === 'solo' ? (interval ?? undefined) : undefined,
      )
      .then(onScheduled, (error: unknown) => {
        setSending(false);
        if (isRenewalConflict(error)) setRenewing(true);
        else setFailed(true);
      });
  };
  const verb = cancels
    ? t('planAndBilling.compare.goCancel')
    : t('planAndBilling.compare.goDowngrade');

  return (
    <Ask
      title={title}
      line={t('planAndBilling.compare.askLine', {
        organisation: organisation.name,
        current: planName(current, t),
        target: planName(target, t),
        date,
      })}
      keep={t('planAndBilling.compare.keep', { plan: planName(current, t) })}
      go={verb}
      red={false}
      titleFirst={route != null}
      off={!ready}
      busy={sending ? verb : undefined}
      failed={
        comparison === 'failed'
          ? t('planAndBilling.compare.didNotLoad')
          : failed
            ? t('planAndBilling.compare.notChanged')
            : undefined
      }
      describedBy={route == null ? listId : `${cancellationId} ${listId}`}
      onKeep={onKeep}
      onGo={go}
    >
      {cancelNow}
      <div id={listId} className="cp-ask">
        {target === 'solo' && (
          <p>
            {t('planAndBilling.compare.keepUntilAsk', {
              plan: planName(current, t),
              at: renewalCutoffText(ends, locale, timeZone),
            })}
          </p>
        )}
        {ready && <ChangeList organisation={organisation} comparison={comparison} plan={target} />}
      </div>
    </Ask>
  );
}

export function ChangeList({
  organisation,
  comparison,
  plan,
}: {
  organisation: Organisation;
  comparison: PlanComparison;
  plan: Plan;
}) {
  const { t } = useTranslation();
  const changes = comparison.plans.find((one) => one.plan === plan)?.changes ?? null;

  return (
    <>
      <p className="cp-ask-title">
        {t('planAndBilling.compare.changes', { organisation: organisation.name })}
      </p>
      <ul className="cp-lines">
        {changeLines(changes, comparison.current, organisation.name, t, dateLocale()).map(
          (line) => (
            <li key={line}>{line}</li>
          ),
        )}
      </ul>
    </>
  );
}
