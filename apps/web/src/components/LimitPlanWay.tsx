import type { BillingPlan, Membership } from '@soirely/api-client';
import { askNotSentLine, ownerAskPress, type OwnerAsk, type PlanWay } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { offButton } from '../offButton.ts';
import { openHostedCheckout } from '../paddle.ts';
import { PlanChangeLayers, usePlanChange } from '../routes/app/settings/PlanChangeSteps.tsx';
import { TalkToUs } from '../routes/app/settings/TalkToUs.tsx';
import { planName } from '../routes/app/settings/planChange.ts';

import { Glyph } from './Glyph.tsx';
import { AskAlert } from './SettingsParts.tsx';

/** Change plan (sc-100169): Compare plans opens over the refusal, which is still there when it closes. */
export function ChangePlanWay({
  planWay,
  organisation,
  line,
}: {
  planWay: PlanWay;
  organisation: Membership;
  line: string | null;
}) {
  const { t } = useTranslation();
  const [plan, setPlan] = useState<BillingPlan | null>(null);
  const [buying, setBuying] = useState(false);
  const [failed, setFailed] = useState(false);
  const target = planWay.lift?.plan;
  const paidPlan = target === 'solo' || target === 'agency';
  const words = line ?? (planWay.enterpriseKey == null ? null : t(planWay.enterpriseKey));
  const planLine = words == null ? null : <p className="desk-line is-ink">{words}</p>;
  const refresh = useCallback(() => {
    api.billingPlan(organisation.id).then(setPlan, () => undefined);
  }, [organisation.id]);
  useEffect(() => {
    if (paidPlan) refresh();
  }, [paidPlan, refresh]);
  const { change, changeButton } = usePlanChange({
    organisationId: organisation.id,
    plan,
    manages: true,
    refresh,
    met: target ?? planWay.limit,
  });

  const open = () => {
    refresh();
    change.compare();
  };

  if (paidPlan) {
    if (plan == null) return planLine;
    if (!plan.sold) {
      return (
        <div className="lr-plan">
          {planLine}
          <TalkToUs
            organisationId={organisation.id}
            plan={target}
            className="button button-primary"
          />
        </div>
      );
    }
    if (plan.plan !== 'free' || plan.onContract || plan.scheduled != null || change.payment != null)
      return planLine;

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

    return (
      <div className="lr-plan">
        {planLine}
        {failed && <AskAlert>{t('planAndBilling.notOpened')}</AskAlert>}
        <button
          type="button"
          className="button button-primary"
          aria-busy={buying || undefined}
          {...offButton(buying, { dim: false })}
          onClick={buy}
        >
          <span className="button-label">
            {t('planAndBilling.compare.buy', { plan: planName(target, t) })}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="lr-plan">
      {planLine}
      <button ref={changeButton} type="button" className="button button-primary" onClick={open}>
        <span className="button-label">{t('planAndBilling.changePlan')}</span>
      </button>
      <PlanChangeLayers organisation={organisation} plan={plan} change={change} />
    </div>
  );
}

/** Ask an owner (sc-100169). Both regions are in the page before they fill, so the change is announced. */
export function AskOwnerWay({
  planWay,
  eventId,
}: {
  planWay: PlanWay;
  eventId?: string | undefined;
}) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [pressAsk] = useState(() => ownerAskPress(setAsk));
  const said = useRef<HTMLParagraphElement>(null);
  const sending = ask.now === 'sending';

  useEffect(() => {
    if (ask.now === 'sent') said.current?.focus();
  }, [ask.now]);

  const press = () => pressAsk(planWay, eventId, (...asked) => api.askOwners(...asked));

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
