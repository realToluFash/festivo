import type { BillingPlan, Membership } from '@soirely/api-client';
import type { PlanWay } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { offButton } from '../offButton.ts';
import { PlanChangeLayers, usePlanChange } from '../routes/app/settings/PlanChangeSteps.tsx';

import { Glyph } from './Glyph.tsx';

/** Change plan (sc-100169): Compare plans opens over the refusal, which is still there when it closes. */
export function ChangePlanWay({
  planWay,
  organisation,
}: {
  planWay: PlanWay;
  organisation: Membership;
}) {
  const { t } = useTranslation();
  const [plan, setPlan] = useState<BillingPlan | null>(null);
  const { change, changeButton } = usePlanChange({
    organisationId: organisation.id,
    plan,
    manages: true,
    refresh: useCallback(() => undefined, []),
    met: planWay.limit,
  });

  const open = () => {
    // A downgrade's confirm names the day the period ends, which only the plan says.
    api.billingPlan(organisation.id).then(setPlan, () => undefined);
    change.compare();
  };

  return (
    <div className="lr-plan">
      {planWay.enterpriseKey != null && (
        <p className="desk-line is-ink">{t(planWay.enterpriseKey)}</p>
      )}
      <button ref={changeButton} type="button" className="button button-primary" onClick={open}>
        <span className="button-label">{t('planAndBilling.changePlan')}</span>
      </button>
      <PlanChangeLayers organisation={organisation} plan={plan} change={change} />
    </div>
  );
}

type Ask =
  { now: 'ready' | 'sending' | 'notSent'; owners?: never } | { now: 'sent'; owners: number };

/** Ask an owner (sc-100169). Both regions are in the page before they fill, so the change is announced. */
export function AskOwnerWay({
  planWay,
  eventId,
}: {
  planWay: PlanWay;
  eventId?: string | undefined;
}) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<Ask>({ now: 'ready' });
  // State lags a render behind a second press; this does not.
  const underWay = useRef(false);
  const said = useRef<HTMLParagraphElement>(null);
  const sending = ask.now === 'sending';

  useEffect(() => {
    if (ask.now === 'sent') said.current?.focus();
  }, [ask.now]);

  const press = () => {
    if (underWay.current) return;
    underWay.current = true;
    setAsk({ now: 'sending' });
    api
      .askOwners(
        planWay.organisationId,
        planWay.limit,
        planWay.limit === 'guests_per_event' ? eventId : undefined,
      )
      .then(
        (owners) => setAsk(owners > 0 ? { now: 'sent', owners } : { now: 'notSent' }),
        () => setAsk({ now: 'notSent' }),
      )
      .finally(() => {
        underWay.current = false;
      });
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
            {t('limitReached.askNotSent')}
          </p>
        )}
      </div>
    </div>
  );
}
