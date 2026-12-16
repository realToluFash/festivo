import {
  ApiError,
  type Plan,
  type PaidUpgradePreview,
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
import { money } from './planAndBilling.ts';
import { changeLines, longDay, planName, priceWithTax } from './planChange.ts';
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

export function MoveToAgencyAsk({
  organisation,
  comparison,
  interval,
  onKeep,
  onMoved,
  onUpdate,
}: {
  organisation: Organisation;
  comparison: PlanComparison;
  interval: 'month' | 'year';
  onKeep: () => void;
  onMoved: () => void;
  onUpdate: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const listId = useId();
  const solo = planName('solo', t);
  const agency = planName('agency', t);
  const title = t('planAndBilling.compare.askMove', { plan: agency });
  const keep = t('planAndBilling.compare.keep', { plan: solo });
  const move = t('planAndBilling.compare.goMove', { plan: agency });
  const preview = usePreview<PaidUpgradePreview>(() =>
    api.paidUpgradePreview(organisation.id, interval),
  );
  const [openedAt] = useState(() => Date.now());
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = preview != null && preview !== 'failed';

  if (refused) {
    return (
      <Ask
        title={title}
        line={t('planAndBilling.compare.moveRefused', {
          organisation: organisation.name,
          plan: solo,
        })}
        told
        keep={keep}
        go={t('planAndBilling.compare.updateMethod')}
        red={false}
        wraps
        titleFirst
        onKeep={onKeep}
        onGo={onUpdate}
      />
    );
  }

  const go = () => {
    if (!ready || sending) return;
    setSending(true);
    setFailed(false);
    api.moveToAgency(organisation.id, interval).then(onMoved, (error: unknown) => {
      setSending(false);
      if (error instanceof ApiError && error.is('payment_refused')) setRefused(true);
      else setFailed(true);
    });
  };

  const shown = (total: number, beforeTax: number) =>
    priceWithTax(
      comparison.tax.shown === 'plus' ? beforeTax : total,
      ready ? preview.currency : comparison.currency,
      t,
      locale,
      comparison.tax,
    );
  const days = ready
    ? Math.max(0, Math.ceil((Date.parse(preview.nextPaymentAt) - openedAt) / 86_400_000))
    : 0;

  return (
    <Ask
      title={title}
      line={preview == null ? t('planAndBilling.compare.previewing') : undefined}
      keep={keep}
      go={move}
      red={false}
      off={!ready}
      busy={sending ? move : undefined}
      wraps
      failed={
        preview === 'failed'
          ? t('planAndBilling.compare.noAmount')
          : failed
            ? t('planAndBilling.compare.notChanged')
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
              <span className="cp-due-amount">{shown(preview.due, preview.dueBeforeTax)}</span>
            </p>
            <p>{t('planAndBilling.compare.moveDays', { count: days, plan: agency })}</p>
            <p>
              {t('planAndBilling.compare.moveNext', {
                date: longDay(preview.nextPaymentAt, locale),
                price: t(
                  interval === 'month'
                    ? 'planAndBilling.compare.perMonth'
                    : 'planAndBilling.compare.perYear',
                  {
                    price: shown(preview.next, preview.nextBeforeTax),
                  },
                ),
              })}
            </p>
          </>
        )}
        <ChangeList organisation={organisation} comparison={comparison} plan="agency" />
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
  target,
  cancels,
  ends,
  onKeep,
  onScheduled,
}: {
  organisation: Organisation;
  comparison: PlanComparison | 'failed' | null;
  target: Plan;
  cancels: boolean;
  ends: string;
  onKeep: () => void;
  onScheduled: () => void;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = comparison != null && comparison !== 'failed';
  const current: Plan = ready ? comparison.current : 'enterprise';

  const go = () => {
    if (!ready || sending) return;
    setSending(true);
    setFailed(false);
    api.schedulePlanChange(organisation.id, target).then(onScheduled, () => {
      setSending(false);
      setFailed(true);
    });
  };
  const verb = cancels
    ? t('planAndBilling.compare.goCancel')
    : t('planAndBilling.compare.goDowngrade');

  return (
    <Ask
      title={
        cancels
          ? t('planAndBilling.compare.askCancel', { plan: planName(current, t) })
          : t('planAndBilling.compare.askDowngrade', { plan: planName(target, t) })
      }
      line={t('planAndBilling.compare.askLine', {
        organisation: organisation.name,
        current: planName(current, t),
        target: planName(target, t),
        date: longDay(ends, dateLocale()),
      })}
      keep={t('planAndBilling.compare.keep', { plan: planName(current, t) })}
      go={verb}
      red={false}
      off={!ready}
      busy={sending ? verb : undefined}
      failed={
        comparison === 'failed'
          ? t('planAndBilling.compare.didNotLoad')
          : failed
            ? t('planAndBilling.compare.notChanged')
            : undefined
      }
      describedBy={listId}
      onKeep={onKeep}
      onGo={go}
    >
      <div id={listId} className="cp-ask">
        {ready && <ChangeList organisation={organisation} comparison={comparison} plan={target} />}
      </div>
    </Ask>
  );
}

function ChangeList({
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
