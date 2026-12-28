import { type BillingContract, type BillingPlan } from '@soirely/api-client';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { money } from './planAndBilling.ts';
import { TalkToUs } from './TalkToUs.tsx';
import './contract.css';

type Term = NonNullable<BillingContract['contract']>;

const ENDING_WITHIN_DAYS = 30;

function day(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function nextDay(iso: string): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** sc-613: Your plan on a contract, as the web demo's /demo/settings/plan-and-billing/contract draws it; the discount is never shown. */
export function ContractPlan({
  term,
  today,
  organisation,
  organisationId,
  plan,
  manages,
  locale,
}: {
  term: Term;
  today: string;
  organisation: string;
  organisationId: string;
  plan: BillingPlan;
  manages: boolean;
  locale: string;
}) {
  const { t } = useTranslation();
  const left = daysBetween(today, term.endsOn);
  const rows: [string, string][] = [
    [
      t('planAndBilling.contract.term'),
      t('planAndBilling.contract.termRange', {
        start: day(term.startsOn, locale),
        end: day(term.endsOn, locale),
      }),
    ],
    [
      t('planAndBilling.contract.price'),
      t('planAndBilling.contract.priceLine', {
        price: money(term.price, term.currency, locale),
      }),
    ],
    [
      t('planAndBilling.contract.paymentTerms'),
      t(`planAndBilling.contract.terms.${term.paymentTerms}`),
    ],
    ...(term.purchaseOrder == null
      ? []
      : [[t('planAndBilling.contract.purchaseOrder'), term.purchaseOrder] as [string, string]]),
    [t('planAndBilling.contract.contacts'), term.billingContacts.join(', ')],
  ];

  return (
    <>
      {left >= 0 && left <= ENDING_WITHIN_DAYS && (
        <div className="ct-inset ct-ending" role="note">
          <Glyph name="clock" size={18} weight={2.2} />
          <div className="ct-inset-words">
            <p className="ct-strong">
              {left === 0
                ? t('planAndBilling.contract.endsToday')
                : left === 1
                  ? t('planAndBilling.contract.endsTomorrow')
                  : t('planAndBilling.contract.endsIn', { count: left })}
            </p>
            <p className="ct-inset-under">
              {t('planAndBilling.contract.endsLine', {
                date: day(nextDay(term.endsOn), locale),
                organisation,
              })}
            </p>
          </div>
        </div>
      )}
      <dl className="ct-facts">
        {rows.map(([name, value]) => (
          <div key={name} className="ct-fact">
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="desk-line">{t('planAndBilling.contract.talkLine')}</p>
      {manages && (
        <TalkToUs organisationId={organisationId} plan={plan.plan} className="desk-text ct-talk" />
      )}
    </>
  );
}
