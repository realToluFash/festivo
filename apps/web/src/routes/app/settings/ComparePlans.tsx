import type { ComparedPlan, PlanComparison } from '@soirely/api-client';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { BillingCountryConfirmation } from '../../../components/BillingCountryConfirmation.tsx';
import { BillingRenewalNotice } from '../../../components/BillingRenewalNotice.tsx';
import { ComparePriceLookup } from '../../../components/ComparePriceLookup.tsx';
import { CountryField } from '../../../components/CountryField.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { AskAlert, Dialog } from '../../../components/SettingsParts.tsx';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { orderPlanFeatures } from '../../../planFeatures.ts';
import { countryName } from '../../public/pricing.ts';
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
  billed,
  renewing,
  moves,
  active,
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
  billed: PlanPayment['interval'] | null;
  renewing: boolean;
  moves: boolean;
  active: boolean;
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
            key={comparison.billingCountry}
            organisation={organisation}
            comparison={comparison}
            met={met}
            onPaid={onPaid}
            onRefresh={onRefresh}
            onUpgrade={onUpgrade}
            billed={billed}
            renewing={renewing}
            moves={moves}
            active={active}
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
  billed,
  renewing,
  moves,
  active,
  onDowngrade,
}: {
  organisation: { id: string; name: string };
  comparison: PlanComparison;
  met: string | null;
  onPaid: (payment: Omit<PlanPayment, 'paidAt'>) => void;
  onRefresh: () => void;
  onUpgrade: (plan: ComparedPlan) => void;
  billed: PlanPayment['interval'] | null;
  renewing: boolean;
  moves: boolean;
  active: boolean;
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
  const billingCountry = comparison.billingCountry;
  const [country, setCountry] = useState(billingCountry);
  const [attempt, setAttempt] = useState(0);
  const [browsed, setBrowsed] = useState<PlanComparison | 'failed' | null>(null);
  const [confirmation, setConfirmation] = useState<{
    plan: ComparedPlan;
    country: string;
    period: PlanPayment['interval'];
  } | null>(null);
  const confirmationPlan = confirmation?.plan;
  const periods = ['month', 'year'] as const;

  useEffect(() => {
    if (country === billingCountry) return;
    const controller = new AbortController();

    api.planComparison(organisation.id, country, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setBrowsed(value);
      },
      () => {
        if (!controller.signal.aborted) setBrowsed('failed');
      },
    );

    return () => controller.abort();
  }, [organisation.id, billingCountry, country, attempt]);

  const shown = country === billingCountry ? comparison : browsed;
  const ready = shown != null && shown !== 'failed' && shown.country === country;
  const { plans, currency, current, features, tax, sold } = ready ? shown : comparison;
  const openCheckout = (target: ComparedPlan, interval: PlanPayment['interval']) => {
    if (opening) return;
    setOpening(true);
    setNotOpened(false);
    api
      .planCheckout(organisation.id, target.plan, interval)
      .then((transactionId) =>
        openHostedCheckout(
          transactionId,
          () => {
            setOpening(false);
            onRefresh();
          },
          () => onPaid({ plan: target.plan, interval }),
        ),
      )
      .catch(() => {
        setOpening(false);
        setNotOpened(true);
      });
  };
  const buy = (target: ComparedPlan) => {
    const billed = comparison.plans.find((plan) => plan.plan === target.plan);
    if (billed == null || billed.basePrice == null) return;

    if (
      !sold ||
      currency !== comparison.currency ||
      target.basePrice?.[period] !== billed.basePrice[period]
    ) {
      setConfirmation({ plan: billed, country, period });
      return;
    }

    openCheckout(billed, period);
  };
  const inView = roomierPlan(comparison, met);
  const priced = ready && sold;
  const selectedCountry = countryName(country, currentLocale());
  const included = priced ? taxLine(tax, t) : null;
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    card.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const changes = t('planAndBilling.compare.changes', { organisation: organisation.name });

  return (
    <>
      <div className="cp-for">
        <CountryField
          label={t('pricing.country')}
          country={country}
          className="cp-country"
          disabled={opening}
          onChoose={(chosen) => {
            if (chosen === country) return;
            setBrowsed(null);
            setCountry(chosen);
          }}
        />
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
                {value === period && (
                  <Glyph name="tick" size={16} weight={2.6} aria-hidden="true" />
                )}
                {t(`planAndBilling.compare.period.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="cp-billing-line">{t('pricing.billingAddress')}</p>
        {ready && !sold && (
          <p className="cp-not-sold">
            <Glyph name="info" size={18} weight={2.2} />
            <span>{t('pricing.notSold', { country: selectedCountry })}</span>
          </p>
        )}
        {!ready && (
          <ComparePriceLookup
            message={t(
              shown === 'failed'
                ? 'planAndBilling.compare.pricesFailed'
                : 'planAndBilling.compare.pricesLoading',
              { country: selectedCountry },
            )}
            retry={
              shown === 'failed'
                ? {
                    label: t('planAndBilling.compare.pricesRetry'),
                    run: () => {
                      setBrowsed(null);
                      setAttempt((previous) => previous + 1);
                    },
                  }
                : undefined
            }
          />
        )}
      </div>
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
                    {priced && <span className="cp-head-price">{price.main}</span>}
                    {priced && price.under != null && (
                      <span className="cp-head-under">{price.under}</span>
                    )}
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
            {orderPlanFeatures(features).map((feature) => (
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
            {ready &&
              plan.step === 'buy' &&
              comparison.plans.some(
                (billed) => billed.plan === plan.plan && billed.basePrice != null,
              ) && (
                <>
                  {priced && plan.price != null && (
                    <p className="cp-talk-line">
                      {t('planAndBilling.compare.buyLine', {
                        price: priceLines(plan, currency, t, locale, tax, period).main,
                      })}
                    </p>
                  )}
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
            {plan.step === 'elsewhere' &&
              moves &&
              billed != null &&
              (!renewing && billed !== period ? (
                <p className="cp-talk-line">
                  {t(
                    billed === 'month'
                      ? 'planAndBilling.compare.otherMonthly'
                      : 'planAndBilling.compare.otherYearly',
                  )}
                </p>
              ) : renewing || !active ? (
                <BillingRenewalNotice
                  target={plan.plan}
                  line={t('planAndBilling.compare.renewingLine')}
                />
              ) : (
                comparison.plans.some((one) => one.plan === plan.plan && one.basePrice != null) &&
                (plan.plan === 'agency' ? (
                  <>
                    <p className="cp-talk-line">{t('planAndBilling.compare.moveUpLine')}</p>
                    <button
                      type="button"
                      className="button button-primary cp-go"
                      onClick={() => onUpgrade(plan)}
                    >
                      {t('planAndBilling.compare.moveUp', { plan: planName(plan.plan, t) })}
                    </button>
                  </>
                ) : (
                  <button type="button" className="button cp-go" onClick={() => onDowngrade(plan)}>
                    {t('planAndBilling.compare.downgrade')}
                  </button>
                ))
              ))}
            {plan.step === 'upgrade' && (
              <button
                type="button"
                className="button button-primary cp-go"
                onClick={() => onUpgrade(plan)}
              >
                {t('planAndBilling.compare.upgrade')}
              </button>
            )}
            {plan.step === 'downgrade' &&
              (renewing ? (
                <BillingRenewalNotice
                  target={plan.plan}
                  line={t('planAndBilling.compare.cancelRenewing')}
                />
              ) : (
                <button type="button" className="button cp-go" onClick={() => onDowngrade(plan)}>
                  {t('planAndBilling.compare.downgrade')}
                </button>
              ))}
          </section>
        ))}
      </div>
      {confirmation != null && confirmationPlan != null && (
        <BillingCountryConfirmation
          title={t('planAndBilling.compare.priceFor')}
          line={t('planAndBilling.compare.priceForLine', {
            billing: countryName(billingCountry, currentLocale()),
            shown: countryName(confirmation.country, currentLocale()),
          })}
          youPay={t('planAndBilling.compare.youPay', { plan: planName(confirmationPlan.plan, t) })}
          amount={
            priceLines(
              confirmationPlan,
              comparison.currency,
              t,
              locale,
              comparison.tax,
              confirmation.period,
            ).main
          }
          billingLine={t('pricing.billingAddress')}
          keep={t('planAndBilling.compare.backToPlans')}
          go={t('planAndBilling.compare.toPayment')}
          onBack={() => {
            setConfirmation(null);
            setCountry(billingCountry);
            setBrowsed(null);
          }}
          onGo={() => {
            setConfirmation(null);
            openCheckout(confirmationPlan, confirmation.period);
            setCountry(billingCountry);
            setBrowsed(null);
          }}
        />
      )}
    </>
  );
}
