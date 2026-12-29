import type { BillingPlan, Membership, Plan, PlanComparison } from '@soirely/api-client';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { api } from '../../../api.ts';
import { BillingRenewalNotice } from '../../../components/BillingRenewalNotice.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { AskAlert, CardStep, OnCard } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { AgencyAsk } from './AgencyAsk.tsx';
import { CancelNow } from './CancelNow.tsx';
import { ComparePlans } from './ComparePlans.tsx';
import { DowngradeAsk, UpgradeAsk, YearlyAsk } from './PlanAsk.tsx';
import { planChangeDate, planName } from './planChange.ts';
import {
  type PlanPayment,
  SLOW_AFTER_MS,
  isConfirmed,
  keepPlanPayment,
  readPlanPayment,
} from './planPayment.ts';
import { browserZone, isRenewalConflict, renewalCutoff, renewalCutoffText } from './renewal.ts';
import { TalkToUs } from './TalkToUs.tsx';
import './comparePlans.css';

const POLL_MS = 3000;

type Asking =
  | { kind: 'upgrade'; plan: Plan }
  | { kind: 'agency'; interval: PlanPayment['interval'] }
  | { kind: 'downgrade'; plan: Plan; cancels: boolean }
  | { kind: 'yearly' }
  | null;

export interface PlanChange {
  comparing: boolean;
  /** The limit a refusal met, whose first roomier plan Compare plans brings into view (sc-100169). */
  met: string | null;
  comparison: PlanComparison | 'failed' | null;
  asking: Asking;
  /** A payment from this tab the webhook has not confirmed. */
  payment: PlanPayment | null;
  slow: boolean;
  compare: () => void;
  ask: (asking: Asking) => void;
  close: () => void;
  paid: (payment: Omit<PlanPayment, 'paidAt'>) => void;
  refresh: () => void;
  renewing: boolean;
  afterRenewalRefusal: (target?: Plan) => void;
}

/** What Plan and billing holds while a plan is being changed (sc-3935). `?plans=compare` opens Compare plans, as See plans and the Ask an owner email link to it. */
export function usePlanChange({
  organisationId,
  plan,
  manages,
  refresh,
  met = null,
}: {
  organisationId: string;
  plan: BillingPlan | null;
  manages: boolean;
  refresh: () => void;
  /** Given by a refusal; a link names it in `?limit=`. */
  met?: string | null;
}): {
  change: PlanChange;
  planTitle: RefObject<HTMLSpanElement | null>;
  changeButton: RefObject<HTMLButtonElement | null>;
} {
  const [params, setParams] = useSearchParams();
  const [opened, setOpened] = useState(false);
  const [comparison, setComparison] = useState<PlanComparison | 'failed' | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [payment, setPayment] = useState(() => readPlanPayment(organisationId));
  const [now, setNow] = useState(() => Date.now());
  const planTitle = useRef<HTMLSpanElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const [renewalRefused, setRenewalRefused] = useState<string | null>(null);
  const [cutoffReached, setCutoffReached] = useState<string | null>(null);
  const renewal = plan?.selfServe
    ? plan.scheduled?.plan === 'solo'
      ? plan.scheduled.at
      : plan.periodEnd
    : null;
  const renewing = renewal != null && (renewal === renewalRefused || renewal === cutoffReached);

  useEffect(() => {
    if (renewal == null || renewing) return;
    let timer: number;
    const check = () => {
      const remaining = renewalCutoff(renewal) - Date.now();
      if (remaining <= 0) setCutoffReached(renewal);
      else timer = window.setTimeout(check, Math.min(2_147_483_647, remaining));
    };
    timer = window.setTimeout(check, 0);

    return () => window.clearTimeout(timer);
  }, [renewal, renewing]);

  useEffect(() => {
    if (!renewing) return;
    const timer = window.setInterval(refresh, 30_000);

    return () => window.clearInterval(timer);
  }, [renewing, refresh]);

  // Dropped once confirmed, so a later change never brings the line back.
  if (payment != null && plan != null && isConfirmed(plan, payment)) setPayment(null);

  const waiting = payment != null && plan != null;
  const slow = payment != null && now - payment.paidAt >= SLOW_AFTER_MS;

  useEffect(() => {
    if (payment == null) keepPlanPayment(organisationId, null);
  }, [organisationId, payment]);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      refresh();
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [waiting, refresh]);

  const linked = params.get('plans') === 'compare';
  // One change is pending at a time, and a contract never opens it: the page itself says where things stand.
  const opens =
    manages &&
    plan != null &&
    !plan.invoiced &&
    !plan.onContract &&
    plan.scheduled == null &&
    !waiting;
  const opensWhileLoading = opened && manages && met != null && plan == null;
  const comparing = opensWhileLoading || (opens && (opened || linked));
  const needed = comparing || asking?.kind === 'downgrade';

  useEffect(() => {
    if (!needed) return;
    let live = true;
    api.planComparison(organisationId).then(
      (value) => live && setComparison(value),
      () => live && setComparison('failed'),
    );

    return () => {
      live = false;
    };
  }, [needed, organisationId]);

  const unlink = useCallback(() => {
    setParams(
      (before) => {
        before.delete('plans');
        before.delete('limit');

        return before;
      },
      { replace: true },
    );
  }, [setParams]);

  const refused = linked && plan != null && !opens;

  useEffect(() => {
    if (refused) unlink();
  }, [refused, unlink]);

  const shut = () => {
    setAsking(null);
    setOpened(false);
    setComparison(null);
    if (linked) unlink();
  };

  const change: PlanChange = {
    comparing,
    met: linked ? params.get('limit') : met,
    comparison,
    asking,
    payment: waiting ? payment : null,
    slow,
    compare: () => setOpened(true),
    ask: setAsking,
    close: () => {
      shut();
      window.requestAnimationFrame(() => changeButton.current?.focus());
    },
    paid: (paid) => {
      const held = { ...paid, paidAt: Date.now() };
      keepPlanPayment(organisationId, held);
      setNow(held.paidAt);
      setPayment(held);
      shut();
      window.requestAnimationFrame(() => planTitle.current?.focus());
    },
    refresh,
    renewing,
    afterRenewalRefusal: (target) => {
      setRenewalRefused(renewal);
      setAsking(null);
      refresh();
      window.requestAnimationFrame(() => {
        const notice =
          comparing && target != null
            ? document.querySelector<HTMLElement>(`[data-renewing="${target}"]`)
            : null;
        (notice ?? planTitle.current)?.focus();
      });
    },
  };

  return { change, planTitle, changeButton };
}

/** What Your plan adds for billing.manage: the steps, a contract's Talk to us, the scheduled change and the payment being confirmed. */
export function PlanSteps({
  plan,
  organisationId,
  contract,
  manages,
  change,
  changeButton,
}: {
  changeButton: RefObject<HTMLButtonElement | null>;
  plan: BillingPlan;
  organisationId: string;
  contract: boolean;
  manages: boolean;
  change: PlanChange;
}) {
  const { t } = useTranslation();
  const [keeping, setKeeping] = useState(false);
  const [notKept, setNotKept] = useState(false);
  const [keepRefusedAt, setKeepRefusedAt] = useState<string | null>(null);
  const { payment, slow } = change;
  const immediateCancellation = manages ? plan.immediateCancellation : null;
  const cancelNow =
    immediateCancellation == null ? null : (
      <div className="cn-plan">
        <CancelNow route={immediateCancellation} />
      </div>
    );

  if (payment != null) {
    return (
      <div className="pb-inset" role="status">
        {slow ? (
          <Glyph name="clock" size={18} weight={2.2} />
        ) : (
          <span className="pending-spinner" aria-hidden="true" />
        )}
        <div className="pb-inset-words">
          {slow ? (
            <>
              <p>{t('planAndBilling.compare.slow')}</p>
              <p className="pb-inset-under">{t('planAndBilling.compare.slowEmail')}</p>
            </>
          ) : (
            <p>{t('planAndBilling.compare.confirming')}</p>
          )}
        </div>
      </div>
    );
  }

  const { scheduled } = plan;

  if (scheduled != null) {
    const movingToSolo = scheduled.plan === 'solo';
    const keepRefused = keepRefusedAt === scheduled.at;
    const locale = dateLocale();
    const timeZone = browserZone();
    const date = planChangeDate(scheduled.plan, scheduled.at, locale, timeZone);
    const current = planName(plan.plan, t);
    const target = planName(scheduled.plan, t);
    const keep = () => {
      if (keeping) return;
      setKeeping(true);
      setNotKept(false);
      api
        .keepPlan(organisationId, scheduled.plan)
        .then(change.refresh, (error: unknown) => {
          if (movingToSolo && isRenewalConflict(error)) {
            setKeepRefusedAt(scheduled.at);
            change.afterRenewalRefusal();
          } else {
            setNotKept(true);
          }
        })
        .finally(() => setKeeping(false));
    };

    return (
      <>
        <div className="pb-inset">
          <Glyph name="clock" size={18} weight={2.2} />
          <div className="pb-inset-words">
            <p>
              {t('planAndBilling.compare.moving', {
                plan: target,
                date,
              })}
            </p>
            {manages &&
              movingToSolo &&
              (keepRefused ? (
                <p role="alert">
                  {t('planAndBilling.compare.keepLate', { plan: current, target, date })}
                </p>
              ) : change.renewing ? (
                <p>{t('planAndBilling.compare.renewingGoesAhead', { plan: target, date })}</p>
              ) : (
                <p>
                  {t('planAndBilling.compare.keepUntil', {
                    plan: current,
                    at: renewalCutoffText(scheduled.at, locale, timeZone),
                  })}
                </p>
              ))}
          </div>
          {manages && !(movingToSolo && (change.renewing || keepRefused)) && (
            <button type="button" className="desk-text" aria-busy={keeping} onClick={keep}>
              {t('planAndBilling.compare.keep', { plan: planName(plan.plan, t) })}
            </button>
          )}
        </div>
        {notKept && <AskAlert>{t('planAndBilling.compare.notChanged')}</AskAlert>}
        {cancelNow}
      </>
    );
  }

  // A trial is changed only by talking to Soirely, to keep Enterprise after it (sc-147457).
  if (plan.trial) {
    return manages ? (
      <>
        <OnCard>{t('planAndBilling.trial.talk')}</OnCard>
        <div className="pb-steps">
          <TalkToUs organisationId={organisationId} plan="enterprise" className="desk-step" />
        </div>
      </>
    ) : null;
  }

  if (contract) {
    return manages ? (
      <>
        <OnCard>{t('planAndBilling.contractTalk')}</OnCard>
        <div className="pb-steps">
          <TalkToUs organisationId={organisationId} plan={plan.plan} className="desk-step" />
        </div>
      </>
    ) : null;
  }

  if (!manages) return null;

  // Where plans are not sold, Talk to us stands where Change plan would (sc-3940).
  if (plan.plan === 'free' && !plan.sold) {
    return (
      <div className="pb-steps">
        <TalkToUs organisationId={organisationId} plan="enterprise" className="desk-step" />
      </div>
    );
  }

  return (
    <>
      <div className="pb-steps">
        <CardStep
          ref={changeButton}
          label={t('planAndBilling.changePlan')}
          onClick={change.compare}
        />
        {plan.selfServe && plan.interval === 'month' && (
          <button
            type="button"
            className="desk-step"
            onClick={() => change.ask({ kind: 'yearly' })}
          >
            {t('planAndBilling.compare.switchYearly')}
          </button>
        )}
        {plan.selfServe && change.renewing && (
          <BillingRenewalNotice line={t('planAndBilling.compare.cancelRenewing')} />
        )}
        {plan.selfServe && !change.renewing && (
          <button
            type="button"
            className="desk-step"
            onClick={() => change.ask({ kind: 'downgrade', plan: 'free', cancels: true })}
          >
            {t('planAndBilling.compare.cancelPlan')}
          </button>
        )}
      </div>
      {plan.selfServe && change.renewing && cancelNow}
    </>
  );
}

/** Compare plans and the one question each change asks. */
export function PlanChangeLayers({
  organisation,
  plan,
  change,
}: {
  organisation: Membership;
  plan: BillingPlan | null;
  change: PlanChange;
}) {
  const { asking, comparing, comparison } = change;
  const keep = () => {
    if (comparing) change.ask(null);
    else change.close();
  };
  const loaded = comparison != null && comparison !== 'failed' ? comparison : null;

  const updateMethod = () => {
    change.close();
    api
      .paymentMethodCheckout(organisation.id)
      .then((transactionId) => openHostedCheckout(transactionId, change.refresh))
      .catch(() => undefined);
  };

  return (
    <>
      {comparing && (
        <ComparePlans
          organisation={organisation}
          comparison={comparison}
          met={change.met}
          billed={plan?.interval ?? null}
          renewing={change.renewing}
          moves={plan?.selfServe === true}
          active={plan?.status === 'active'}
          onPaid={change.paid}
          onRefresh={change.refresh}
          onUpgrade={(target) => {
            if (target.plan === 'agency' && plan?.interval != null) {
              change.ask({ kind: 'agency', interval: plan.interval });
            } else {
              change.ask({ kind: 'upgrade', plan: target.plan });
            }
          }}
          onDowngrade={(target) =>
            change.ask({ kind: 'downgrade', plan: target.plan, cancels: false })
          }
          onClose={change.close}
        />
      )}
      {asking?.kind === 'upgrade' && loaded != null && (
        <UpgradeAsk
          organisation={organisation}
          comparison={loaded}
          plan={asking.plan}
          onKeep={keep}
          onOpened={() => change.ask(null)}
          onPaid={() => change.paid({ plan: asking.plan, interval: 'month' })}
          onClosed={change.refresh}
        />
      )}
      {asking?.kind === 'agency' && (
        <AgencyAsk
          organisation={organisation}
          comparison={loaded}
          interval={asking.interval}
          onKeep={keep}
          onRenewing={() => change.afterRenewalRefusal('agency')}
          onUpdate={updateMethod}
        />
      )}
      {asking?.kind === 'yearly' && plan != null && (
        <YearlyAsk
          organisation={organisation}
          plan={plan.plan}
          onKeep={keep}
          onSwitched={() => change.paid({ plan: plan.plan, interval: 'year' })}
          onUpdate={updateMethod}
        />
      )}
      {asking?.kind === 'downgrade' && plan?.periodEnd != null && (
        <DowngradeAsk
          organisation={organisation}
          comparison={comparison}
          current={plan.plan}
          target={asking.plan}
          cancels={asking.cancels}
          ends={plan.periodEnd}
          interval={plan.interval}
          immediateCancellation={plan.immediateCancellation}
          onKeep={keep}
          onRenewing={() => change.afterRenewalRefusal(asking.plan)}
          onScheduled={() => {
            change.refresh();
            change.close();
          }}
        />
      )}
    </>
  );
}
