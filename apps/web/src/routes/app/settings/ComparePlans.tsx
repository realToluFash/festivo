import type { ComparedPlan, PlanComparison } from '@soirely/api-client';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { Dialog } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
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
  onUpgrade,
  onDowngrade,
  onClose,
}: {
  organisation: { id: string; name: string };
  /** Null while it loads. */
  comparison: PlanComparison | 'failed' | null;
  met: string | null;
  onUpgrade: (plan: ComparedPlan) => void;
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
            onUpgrade={onUpgrade}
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
  onUpgrade,
  onDowngrade,
}: {
  organisation: { id: string; name: string };
  comparison: PlanComparison;
  met: string | null;
  onUpgrade: (plan: ComparedPlan) => void;
  onDowngrade: (plan: ComparedPlan) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const taxId = useId();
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
      <div className="cp-table-wrap">
        <table className="cp-table" aria-describedby={included == null ? undefined : taxId}>
          <caption className="cp-hidden">{t('planAndBilling.compare.caption')}</caption>
          <thead>
            <tr>
              <td className="cp-corner" />
              {plans.map((plan) => {
                const price = priceLines(plan, currency, t, locale, tax);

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
                  <td key={plan.plan} className="cp-amount">
                    {amountWords(plan.limits[key], key, t, locale)}
                  </td>
                ))}
              </tr>
            ))}
            {features.map((feature) => (
              <tr key={feature}>
                <th scope="row">{t(`planAndBilling.compare.features.${feature}`)}</th>
                {plans.map((plan) => (
                  <td key={plan.plan}>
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
