import type { BillingPlan, Membership, Plan } from '@soirely/api-client';
import {
  formatLongDate,
  askNotSentLine,
  askPress,
  ownerAskPress,
  type OwnerAsk,
  type PlanWay,
} from '@soirely/domain';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { offButton } from '../offButton.ts';
import { openHostedCheckout } from '../paddle.ts';
import { PlanChangeLayers, usePlanChange } from '../routes/app/settings/PlanChangeSteps.tsx';
import { TalkToUs } from '../routes/app/settings/TalkToUs.tsx';
import { planName } from '../routes/app/settings/planChange.ts';
import { rereadOrganisations } from '../session.ts';

import { Glyph } from './Glyph.tsx';
import { AskAlert, CardStep } from './SettingsParts.tsx';
import './LimitRefusal.css';

/** Change plan (sc-100169): Compare plans opens over the refusal, which is still there when it closes. */
export function ChangePlanWay({
  planWay,
  organisation,
  line,
  onWay,
}: {
  planWay: PlanWay;
  organisation: Membership;
  line: string | null;
  onWay: () => void;
}) {
  const { t } = useTranslation();

  return (
    <PlanWallAction
      organisation={organisation}
      target={planWay.lift?.plan}
      met={planWay.limit}
      line={line ?? (planWay.enterpriseKey == null ? null : t(planWay.enterpriseKey))}
      onBilling={onWay}
    />
  );
}

function PlanActionLayout({ card, children }: { card: boolean; children: ReactNode }) {
  return card ? <>{children}</> : <div className="lr-plan">{children}</div>;
}

export function PlanWallAction({
  organisation,
  target,
  met,
  line = null,
  card = false,
  onBilling,
}: {
  organisation: Membership;
  target?: Plan | undefined;
  met: string;
  line?: string | null;
  card?: boolean;
  onBilling?: () => void;
}) {
  const { t } = useTranslation();
  const [plan, setPlan] = useState<BillingPlan | null>(null);
  const [buying, setBuying] = useState(false);
  const [failed, setFailed] = useState(false);
  const paidPlan = target === 'solo' || target === 'agency';
  const refresh = useCallback(() => {
    api.billingPlan(organisation.id).then(
      (next) => {
        setPlan(next);
        if (next.plan !== organisation.plan) void rereadOrganisations();
      },
      () => undefined,
    );
  }, [organisation.id, organisation.plan]);
  useEffect(() => {
    if (paidPlan) refresh();
  }, [paidPlan, refresh]);
  const { change, changeButton, planTitle } = usePlanChange({
    organisationId: organisation.id,
    plan,
    manages: true,
    refresh,
    met: target ?? met,
  });

  const planLine =
    line == null ? null : (
      <p className="desk-line is-ink">
        <span ref={planTitle} tabIndex={-1}>
          {line}
        </span>
      </p>
    );

  const open = () => {
    refresh();
    change.compare();
  };

  if (paidPlan) {
    if (plan == null) return planLine;
    if (!plan.sold) {
      return (
        <PlanActionLayout card={card}>
          {planLine}
          <TalkToUs
            organisationId={organisation.id}
            plan={target}
            className={card ? 'desk-step' : 'button button-primary'}
            arrow={card}
          />
        </PlanActionLayout>
      );
    }
    if (plan.invoiced || plan.onContract || change.payment != null) return planLine;

    if (plan.plan === 'solo' && target === 'agency') {
      if (onBilling != null && plan.scheduled?.plan === 'free') {
        const date = formatLongDate(
          plan.periodEnd ?? plan.scheduled.at,
          dateLocale(),
          plan.timeZone,
        );

        return (
          <div className="lr-plan is-stacked">
            {planLine}
            <p className="desk-line">
              {t('planAndBilling.compare.moving', { plan: planName('free', t), date })}
            </p>
            <Link
              className="desk-text"
              to={{
                pathname: '/app/settings/plan-and-billing',
                search: new URLSearchParams({ organisation: organisation.id }).toString(),
              }}
              onClick={onBilling}
            >
              {t('planAndBilling.title')}
            </Link>
          </div>
        );
      }
      if (plan.scheduled != null) return planLine;

      const interval = plan.interval;
      const label = t('planAndBilling.compare.moveUp', { plan: planName(target, t) });
      const move = () => {
        if (interval != null) change.ask({ kind: 'agency', interval });
      };

      return (
        <PlanActionLayout card={card}>
          {planLine}
          {onBilling != null && change.renewing && (
            <p className="desk-line">{t('planAndBilling.compare.renewingLine')}</p>
          )}
          {plan.selfServe &&
            interval != null &&
            plan.status === 'active' &&
            !change.renewing &&
            (card ? (
              <CardStep ref={changeButton} label={label} onClick={move} />
            ) : (
              <button
                ref={changeButton}
                type="button"
                className="button button-primary"
                onClick={move}
              >
                <span className="button-label">{label}</span>
              </button>
            ))}
          <PlanChangeLayers organisation={organisation} plan={plan} change={change} />
        </PlanActionLayout>
      );
    }
    if (plan.plan !== 'free' || plan.scheduled != null) return planLine;

    const buy = () => {
      if (buying) return;
      setBuying(true);
      setFailed(false);
      api
        .planCheckout(organisation.id, target, 'month')
        .then((transactionId) =>
          openHostedCheckout(
            transactionId,
            () => {
              setBuying(false);
              refresh();
            },
            () => change.paid({ plan: target, interval: 'month' }),
          ),
        )
        .catch(() => {
          setBuying(false);
          setFailed(true);
        });
    };

    const label = t('planAndBilling.compare.buy', { plan: planName(target, t) });
    const error = failed ? <AskAlert>{t('planAndBilling.notOpened')}</AskAlert> : null;

    return (
      <PlanActionLayout card={card}>
        {planLine}
        {error}
        {card ? (
          <CardStep label={label} busy={buying} onClick={buy} />
        ) : (
          <button
            type="button"
            className="button button-primary"
            aria-busy={buying || undefined}
            {...offButton(buying, { dim: false })}
            onClick={buy}
          >
            <span className="button-label">{label}</span>
          </button>
        )}
      </PlanActionLayout>
    );
  }

  return (
    <PlanActionLayout card={card}>
      {planLine}
      {card ? (
        <CardStep ref={changeButton} label={t('enterpriseLock.contact')} onClick={open} />
      ) : (
        <button ref={changeButton} type="button" className="button button-primary" onClick={open}>
          <span className="button-label">{t('planAndBilling.changePlan')}</span>
        </button>
      )}
      <PlanChangeLayers organisation={organisation} plan={plan} change={change} />
    </PlanActionLayout>
  );
}

/** Ask an owner (sc-100169). Both regions are in the page before they fill, so the change is announced. */
export function AskOwnerWay(
  request: { planWay: PlanWay; eventId?: string | undefined } | { send: () => Promise<number> },
) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [pressAsk] = useState(() => askPress(setAsk));
  const [pressLimitAsk] = useState(() => ownerAskPress(setAsk));
  const said = useRef<HTMLParagraphElement>(null);
  const sending = ask.now === 'sending';

  useEffect(() => {
    if (ask.now === 'sent') said.current?.focus();
  }, [ask.now]);

  const press = () => {
    if ('send' in request) pressAsk(request.send);
    else pressLimitAsk(request.planWay, request.eventId, (...asked) => api.askOwners(...asked));
  };

  return (
    <div className="lr-ask">
      {ask.now !== 'sent' && (
        <button
          type="button"
          className={sending ? 'button is-busy' : 'button'}
          aria-busy={sending}
          {...offButton(sending, { dim: false })}
          onClick={press}
        >
          <span className="button-label">{t('limitReached.askOwner')}</span>
        </button>
      )}
      <div role="status" aria-live="polite" className="lr-said">
        {ask.now === 'sent' && (
          <p ref={said} tabIndex={-1} className="lr-sent">
            <Glyph name="tick" size={16} weight={2.8} />
            {t('limitReached.askSent', { count: ask.owners })}
          </p>
        )}
      </div>
      <div role="alert" className="lr-said">
        {ask.now === 'notSent' && (
          <p className="desk-error">
            <Glyph name="clear" size={15} weight={2.6} />
            {askNotSentLine(ask, t, 'limitReached', dateLocale())}
          </p>
        )}
      </div>
    </div>
  );
}
