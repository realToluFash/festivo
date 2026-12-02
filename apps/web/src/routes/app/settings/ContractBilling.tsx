import { type BillingContract, type BillingPlan, type ContractInvoice } from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Head } from '../../../components/SettingsParts.tsx';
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

function owed(minor: number, currency: string, locale: string): string {
  return numberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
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

function statusOf(
  invoice: ContractInvoice,
  today: string,
  t: TFunction,
): { shape: 'tick' | 'ring' | 'pill'; word: string } {
  if (invoice.status === 'paid')
    return { shape: 'tick', word: t('planAndBilling.contract.status.paid') };
  const days = daysBetween(today, invoice.dueOn);
  if (days >= 0)
    return {
      shape: 'ring',
      word:
        days === 0
          ? t('planAndBilling.contract.status.dueToday')
          : t('planAndBilling.contract.status.dueIn', { count: days }),
    };

  return { shape: 'pill', word: t('planAndBilling.contract.status.pastDue', { count: -days }) };
}

/** sc-613: the provider's invoices for the contract; Download asks for the PDF's address each time and opens it in a new tab, or says on the invoice's row that it could not. */
export function ContractInvoices({
  contract,
  organisationId,
  locale,
}: {
  contract: BillingContract;
  organisationId: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const [failedOn, setFailedOn] = useState<string | null>(null);

  const download = (invoice: ContractInvoice) => {
    setFailedOn(null);
    const opened = window.open('', '_blank');
    api.contractInvoicePdf(organisationId, invoice.id).then(
      (url) => {
        if (opened == null) window.location.assign(url);
        else opened.location.href = url;
      },
      () => {
        opened?.close();
        setFailedOn(invoice.id);
      },
    );
  };

  return (
    <section className="desk-block pb-card" aria-labelledby="pb-invoices">
      <Head title={<span id="pb-invoices">{t('planAndBilling.contract.invoices')}</span>} />
      <p className="desk-line">{t('planAndBilling.contract.invoicesLine')}</p>
      <ul className="ct-invoices">
        {contract.invoices.map((invoice) => {
          const status = statusOf(invoice, contract.today, t);
          const issued = day(invoice.issuedOn, locale);

          return (
            <li key={invoice.id} className="ct-invoice">
              <span className="ct-issued">{issued}</span>
              <span className="ct-amount">{owed(invoice.total, invoice.currency, locale)}</span>
              <span className={`ct-status is-${status.shape}`}>
                {status.shape === 'tick' ? (
                  <Glyph name="tick" size={14} weight={3} />
                ) : status.shape === 'ring' ? (
                  <span className="ct-ring" aria-hidden="true" />
                ) : (
                  <span className="ct-bang" aria-hidden="true">
                    !
                  </span>
                )}
                {status.word}
              </span>
              <button
                type="button"
                className="desk-text"
                aria-label={t('planAndBilling.contract.downloadName', { date: issued })}
                onClick={() => download(invoice)}
              >
                {t('planAndBilling.contract.download')}
              </button>
              {failedOn === invoice.id && (
                <div className="pb-failed-in ct-invoice-line" role="alert">
                  <span className="pb-diamond" aria-hidden="true" />
                  <p className="desk-line is-ink">{t('planAndBilling.contract.downloadFailed')}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
