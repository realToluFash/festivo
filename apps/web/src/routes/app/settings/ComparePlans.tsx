import type { ComparedPlan, PlanComparison } from '@soirely/api-client';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { AskAlert, Dialog } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import type { PlanPayment } from './planPayment.ts';
import {
  LIMITS,
  amountWords,
  changeLines,
  planName,
  priceLines,
  roomierPlan,
  taxLine,
} from './planChange.ts';
import { TalkToUs } from './TalkToUs.tsx';
import './comparePlans.css';

/** Compare plans (sc-3935), as the web demo draws it: the plans side by side, then what changes for the organisation under each. Nothing here changes the plan: every change asks in its own confirm. */
export function ComparePlans({
  organisation,
  comparison,
  met,
  onPaid,
  onRefresh,
  onUpgrade,
  onMoveUp,
  billed,
  onDowngrade,
  onClose,
}: {
  organisation: { id: string; name: string };
  /** Null while it loads. */
  comparison: PlanComparison | 'failed' | null;
  met: string | null;
  onPaid: (payment: Omit<PlanPayment, 'paidAt'>) => void;
  onRefresh: () => void;
  onUpgrade: (plan: ComparedPlan) => void;
  onMoveUp: () => void;
  billed: PlanPayment['interval'] | null;
  onDowngrade: (plan: ComparedPlan) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog
      title={t('planAndBilling.compare.title')}
      verb={null}
      dismiss={t('planAndBilling.compare.close')}
      onDismiss={onClose}
      onConfirm={onClose}
    >
      <div className="cp">
        {comparison == null && <p role="status">{t('planAndBilling.compare.loading')}</p>}
        {comparison === 'failed' && <p role="alert">{t('planAndBilling.compare.didNotLoad')}</p>}
        {comparison != null && comparison !== 'failed' && (
          <Compared
            organisation={organisation}
            comparison={comparison}
            met={met}
            onPaid={onPaid}
            onRefresh={onRefresh}
            onUpgrade={onUpgrade}
            onMoveUp={onMoveUp}
            billed={billed}
            onDowngrade={onDowngrade}
          />
        )}
      </div>
    </Dialog>
  );
}

function Compared({
  organisation,
  comparison,
  met,
  onPaid,
  onRefresh,
  onUpgrade,
  onMoveUp,
  billed,
  onDowngrade,
}: {
  organisation: { id: string; name: string };
  comparison: PlanComparison;
  met: string | null;
  onPaid: (payment: Omit<PlanPayment, 'paidAt'>) => void;
  onRefresh: () => void;
  onUpgrade: (plan: ComparedPlan) => void;
  onMoveUp: () => void;
  billed: PlanPayment['interval'] | null;
  onDowngrade: (plan: ComparedPlan) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const taxId = useId();
  const periodName = useId();
  const [period, setPeriod] = useState<PlanPayment['interval']>(
    (comparison.current === 'solo' || comparison.current === 'agency') && billed != null
      ? billed
      : 'month',
  );
  const [opening, setOpening] = useState(false);
  const [notOpened, setNotOpened] = useState(false);
  const periods = ['month', 'year'] as const;
  const buy = (target: ComparedPlan) => {
    if (opening) return;
    setOpening(true);
    setNotOpened(false);
    api
      .planCheckout(organisation.id, target.plan, period)
      .then((transactionId) =>
        openHostedCheckout(
          transactionId,
          () => {
            setOpening(false);
            onRefresh();
          },
          () => onPaid({ plan: target.plan, interval: period }),
        ),
      )
      .catch(() => {
        setOpening(false);
        setNotOpened(true);
      });
  };
  const { plans, currency, current, features, tax } = comparison;
  const inView = roomierPlan(comparison, met);
  const included = taxLine(tax, t);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    card.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const changes = t('planAndBilling.compare.changes', { organisation: organisation.name });

  return (
    <>
      <fieldset className="cp-period" disabled={opening}>
        <legend className="cp-period-legend">{t('planAndBilling.compare.interval')}</legend>
        <div className="cp-period-choices">
          {periods.map((value) => (
            <label
              key={value}
              className={value === period ? 'cp-period-one is-on' : 'cp-period-one'}
            >
              <input
                type="radio"
                name={periodName}
                value={value}
                checked={value === period}
                onChange={() => setPeriod(value)}
              />
              {value === period && <Glyph name="tick" size={16} weight={2.6} aria-hidden="true" />}
              {t(`planAndBilling.compare.period.${value}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="cp-table-wrap">
        <table className="cp-table" aria-describedby={included == null ? undefined : taxId}>
          <caption className="cp-hidden">{t('planAndBilling.compare.caption')}</caption>
          <thead>
            <tr>
              <td className="cp-corner" />
              {plans.map((plan) => {
                const price = priceLines(plan, currency, t, locale, tax, period);

                return (
                  <th
                    key={plan.plan}
                    scope="col"
                    className={plan.plan === current ? 'cp-head is-current' : 'cp-head'}
                  >
                    <span className="cp-head-name">{planName(plan.plan, t)}</span>
                    {plan.plan === current && (
                      <span className="cp-now">{t('planAndBilling.yourPlan')}</span>
                    )}
                    <span className="cp-head-price">{price.main}</span>
                    {price.under != null && <span className="cp-head-under">{price.under}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {LIMITS.map((key) => (
              <tr key={key}>
                <th scope="row">{t(`planAndBilling.compare.limits.${key}`)}</th>
                {plans.map((plan) => (
                  <td key={plan.plan} className="cp-amount" data-plan={planName(plan.plan, t)}>
                    {amountWords(plan.limits[key], key, t, locale)}
                  </td>
                ))}
              </tr>
            ))}
            {features.map((feature) => (
              <tr key={feature}>
                <th scope="row">{t(`planAndBilling.compare.features.${feature}`)}</th>
                {plans.map((plan) => (
                  <td key={plan.plan} data-plan={planName(plan.plan, t)}>
                    {plan.features.includes(feature) ? (
                      <span className="cp-mark is-in">
                        <Glyph name="tick" size={16} weight={2.6} className="cp-tick" />
                        {t('planAndBilling.compare.included')}
                      </span>
                    ) : (
                      <span className="cp-mark is-out">
                        <span className="cp-empty" aria-hidden="true" />
                        {t('planAndBilling.compare.notIncluded')}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {included != null && (
        <p id={taxId} className="cp-tax">
          {included}
        </p>
      )}

      {notOpened && <AskAlert>{t('planAndBilling.notOpened')}</AskAlert>}
      <h3 className="cp-changes-title">{changes}</h3>
      <div className="cp-boxes">
        {plans.map((plan) => (
          <section
            key={plan.plan}
            ref={plan.plan === inView ? card : undefined}
            className={plan.step === 'current' ? 'cp-box is-current' : 'cp-box'}
            aria-label={t('planAndBilling.compare.boxName', {
              plan: planName(plan.plan, t),
              changes,
            })}
          >
            <p className="cp-box-name">
              {planName(plan.plan, t)}
              {plan.step === 'current' && (
                <span className="cp-now">{t('planAndBilling.yourPlan')}</span>
              )}
            </p>
            <ul className="cp-lines">
              {changeLines(plan.changes, current, organisation.name, t, locale).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {plan.step === 'talk' && (
              <TalkToUs
                organisationId={organisation.id}
                plan={plan.plan}
                line={t('planAndBilling.compare.talkLine', { organisation: organisation.name })}
                className="button button-primary cp-go"
              />
            )}
            {plan.step === 'buy' && plan.price != null && (
              <>
                <p className="cp-talk-line">
                  {t('planAndBilling.compare.buyLine', {
                    price: priceLines(plan, currency, t, locale, tax, period).main,
                  })}
                </p>
                <button
                  type="button"
                  className="button button-primary cp-go"
                  disabled={opening}
                  onClick={() => buy(plan)}
                >
                  {t('planAndBilling.compare.buy', { plan: planName(plan.plan, t) })}
                </button>
              </>
            )}
            {(plan.step === 'move_up' || plan.step === 'elsewhere') &&
              billed != null &&
              billed !== period && (
                <p className="cp-talk-line">
                  {billed === 'month'
                    ? t('planAndBilling.compare.otherMonthly')
                    : t('planAndBilling.compare.otherYearly')}
                </p>
              )}
            {plan.step === 'elsewhere' && (billed == null || billed === period) && (
              <p className="cp-talk-line">{t('planAndBilling.compare.elsewhere')}</p>
            )}
            {plan.step === 'move_up' && billed === period && (
              <>
                <p className="cp-talk-line">{t('planAndBilling.compare.moveUpLine')}</p>
                <button type="button" className="button button-primary cp-go" onClick={onMoveUp}>
                  {t('planAndBilling.compare.moveUp', { plan: planName(plan.plan, t) })}
                </button>
              </>
            )}
            {plan.step === 'upgrade' && (
              <button
                type="button"
                className="button button-primary cp-go"
                onClick={() => onUpgrade(plan)}
              >
                {t('planAndBilling.compare.upgrade')}
              </button>
            )}
            {plan.step === 'downgrade' && (
              <button type="button" className="button cp-go" onClick={() => onDowngrade(plan)}>
                {t('planAndBilling.compare.downgrade')}
              </button>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
