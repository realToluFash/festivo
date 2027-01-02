import {
  type Invoice,
  type InvoiceFilter,
  type InvoicePage,
  type TaxIdRead,
} from '@soirely/api-client';
import { countryName } from '@soirely/domain';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { api } from '../../../api.ts';
import { ActionPair } from '../../../components/ActionPair.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask, Head, TextAction } from '../../../components/SettingsParts.tsx';
import { offButton } from '../../../offButton.ts';
import { offField } from '../../../offField.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { InvoiceStatusWord } from './InvoiceStatusWord.tsx';
import { exactMoney } from './planAndBilling.ts';
import { type FormLine, invoiceDate, lineOf, PAGE_SIZE } from './taxInvoices.ts';
import { planName } from './planChange.ts';
import './taxInvoices.css';

/** The AC's 10 seconds, for a tax ID and for a Download; the API gives the provider 9 of them across every call, so an answer that lands is what happened. */
const BOUND_MS = 10_000;
/** A new invoice, or a changed status, shows within a minute of the provider's webhook. */
const REFRESH_MS = 60_000;

type Loaded = { taxId: TaxIdRead; page: InvoicePage };

/** sc-3940's Tax and invoices card, the fifth on Plan and billing, as the web demo's `TaxInvoices` draws it. */
export function TaxInvoices({
  organisationId,
  manages,
  locale,
  cardsLoading = false,
}: {
  organisationId: string;
  manages: boolean;
  locale: string;
  /** While a card above is still to take its height, so a link to the list waits to scroll there. */
  cardsLoading?: boolean;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    Promise.all([api.taxId(organisationId), api.invoices(organisationId, 'all', 0, PAGE_SIZE)])
      .then(
        ([taxId, page]) => {
          setLoaded({ taxId, page });
          setFailed(false);
        },
        () => setFailed(true),
      )
      .finally(() => setLoading(false));
  }, [organisationId]);

  useEffect(load, [load]);

  const again = () => {
    setLoading(true);
    load();
  };

  return (
    <section className="desk-block pb-card ti" aria-labelledby="ti-title" aria-busy={loading}>
      <Head title={<span id="ti-title">{t('planAndBilling.taxInvoices.title')}</span>} />
      {loaded != null ? (
        <>
          <TaxIdPart
            organisationId={organisationId}
            start={loaded.taxId}
            locale={locale}
            manages={manages}
          />
          <InvoicesPart
            organisationId={organisationId}
            first={loaded.page}
            locale={locale}
            manages={manages}
            cardsLoading={cardsLoading}
          />
        </>
      ) : (
        failed && (
          <div className="pb-failed-in" role="alert">
            <span className="pb-diamond" aria-hidden="true" />
            <div className="desk-failed-words">
              <p className="desk-line is-ink">{t('planAndBilling.didNotLoad.taxInvoices')}</p>
              <p className="desk-line">{t('planAndBilling.failedLine')}</p>
              <TextAction label={t('planAndBilling.tryAgain')} onClick={again} />
            </div>
          </div>
        )
      )}
    </section>
  );
}

interface Form {
  country: string;
  number: string;
}

function TaxIdPart({
  organisationId,
  start,
  locale,
  manages,
}: {
  organisationId: string;
  start: TaxIdRead;
  locale: string;
  manages: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [read, setRead] = useState(start);
  const [form, setForm] = useState<Form | null>(null);
  const [blank, setBlank] = useState({ country: false, number: false });
  const [line, setLine] = useState<FormLine>(null);
  const [checking, setChecking] = useState(false);
  const [ask, setAsk] = useState<'open' | 'failed' | null>(null);
  const [removing, setRemoving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const countryRef = useRef<HTMLSelectElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const opened = useRef(false);
  const bound = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(bound.current), []);

  useEffect(() => {
    if (form != null && opened.current) countryRef.current?.focus();
    opened.current = false;
  }, [form]);

  const order = new Intl.Collator(locale);
  const countries = read.countries
    .map((row) => ({ ...row, name: countryName(row.code, locale) }))
    .sort((a, b) => order.compare(a.name, b.name));
  const taxNameOf = (code: string) =>
    t(
      `planAndBilling.taxNames.${read.countries.find((row) => row.code === code)?.taxName ?? 'vat'}`,
    );
  const tax = read.taxId;

  const open = () => {
    opened.current = true;
    const own = read.countries.some((row) => row.code === read.accountCountryCode);
    setForm({ country: own ? read.accountCountryCode : '', number: '' });
    setBlank({ country: false, number: false });
    setLine(null);
  };

  const cancel = () => {
    setForm(null);
    setLine(null);
    window.setTimeout(() => addButton.current?.focus());
  };

  const settle = () => {
    window.clearTimeout(bound.current);
    setChecking(false);
  };

  const send = () => {
    if (form == null || checking) return;
    const wrong = { country: form.country === '', number: form.number.trim() === '' };
    setBlank(wrong);
    if (wrong.country || wrong.number) {
      (wrong.country ? countryRef : numberRef).current?.focus();

      return;
    }
    setLine(null);
    setChecking(true);
    let late = false;
    bound.current = window.setTimeout(() => {
      late = true;
      setChecking(false);
      setLine('unchecked');
      submitButton.current?.focus();
    }, BOUND_MS);
    api.addTaxId(organisationId, form.country, form.number.trim()).then(
      (now) => {
        settle();
        setRead(now);
        setForm(null);
        setLine(null);
        window.setTimeout(() => heading.current?.focus());
      },
      (error: unknown) => {
        if (late) return;
        settle();
        const said = lineOf(error);
        setLine(said);
        if (said === 'rejected') numberRef.current?.focus();
        else submitButton.current?.focus();
      },
    );
  };

  const remove = () => {
    if (removing) return;
    setRemoving(true);
    let late = false;
    const failed = () => {
      setRemoving(false);
      setAsk('failed');
    };
    bound.current = window.setTimeout(() => {
      late = true;
      failed();
    }, BOUND_MS);
    api.removeTaxId(organisationId).then(
      () => {
        window.clearTimeout(bound.current);
        setRemoving(false);
        setAsk(null);
        setRead({ ...read, taxId: null });
        window.setTimeout(() => addButton.current?.focus());
      },
      () => {
        window.clearTimeout(bound.current);
        if (!late) failed();
      },
    );
  };

  const formTaxName = taxNameOf(form?.country ?? '');

  return (
    <div className="ti-part">
      <Head level={3} headingRef={heading} title={t('planAndBilling.taxInvoices.taxId')} />
      {tax != null ? (
        <>
          <dl className="ti-values">
            <div>
              <dt>{t('planAndBilling.taxInvoices.labels.tax')}</dt>
              <dd>{t(`planAndBilling.taxNames.${tax.taxName}`)}</dd>
            </div>
            <div>
              <dt>{t('planAndBilling.taxInvoices.labels.number')}</dt>
              <dd>{tax.number}</dd>
            </div>
            <div>
              <dt>{t('planAndBilling.taxInvoices.labels.country')}</dt>
              <dd>{countryName(tax.countryCode, locale)}</dd>
            </div>
          </dl>
          {manages && (
            <button type="button" className="button ti-remove" onClick={() => setAsk('open')}>
              {t('planAndBilling.taxInvoices.remove')}
            </button>
          )}
        </>
      ) : (
        <>
          <p className="desk-line">{t('planAndBilling.taxInvoices.noTaxId')}</p>
          {manages && form == null && (
            <button ref={addButton} type="button" className="desk-text" onClick={open}>
              <Glyph name="plus" size={17} weight={2.3} />
              {t('planAndBilling.taxInvoices.addATaxId')}
            </button>
          )}
        </>
      )}

      {manages && tax == null && form != null && (
        <form
          className="ti-form"
          aria-busy={checking}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <div className="desk-field">
            <label htmlFor={`${id}-country`} className="desk-label">
              {t('planAndBilling.taxInvoices.country')}
            </label>
            <div className={blank.country ? 'desk-box ti-select is-wrong' : 'desk-box ti-select'}>
              <select
                ref={countryRef}
                id={`${id}-country`}
                value={form.country}
                aria-disabled={checking || undefined}
                aria-invalid={blank.country}
                aria-describedby={blank.country ? `${id}-country-error` : undefined}
                className={form.country === '' ? 'is-empty' : undefined}
                onChange={(event) => {
                  if (checking) return;
                  setForm({ ...form, country: event.target.value });
                  setBlank({ ...blank, country: false });
                  if (line === 'rejected') setLine(null);
                }}
              >
                <option value="" disabled>
                  {t('planAndBilling.taxInvoices.choose')}
                </option>
                {countries.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              <Glyph name="chevdown" size={18} weight={2.3} />
            </div>
            {blank.country && (
              <p id={`${id}-country-error`} className="desk-error">
                <Glyph name="alert" size={15} weight={2.2} />
                {t('planAndBilling.taxInvoices.chooseCountry')}
              </p>
            )}
          </div>

          <div className="desk-field">
            <label htmlFor={`${id}-number`} className="desk-label">
              {t('planAndBilling.taxInvoices.number')}
            </label>
            <div className={blank.number || line === 'rejected' ? 'desk-box is-wrong' : 'desk-box'}>
              <input
                ref={numberRef}
                id={`${id}-number`}
                type="text"
                value={form.number}
                autoComplete="off"
                spellCheck={false}
                {...offField(checking)}
                aria-invalid={blank.number || line === 'rejected'}
                aria-describedby={
                  blank.number || line === 'rejected' ? `${id}-number-error` : undefined
                }
                onChange={(event) => {
                  setForm({ ...form, number: event.target.value });
                  setBlank({ ...blank, number: false });
                  if (line === 'rejected') setLine(null);
                }}
              />
            </div>
            {(blank.number || line === 'rejected') && (
              <p id={`${id}-number-error`} className="desk-error" role="alert">
                <Glyph name="alert" size={15} weight={2.2} />
                {blank.number
                  ? t('planAndBilling.taxInvoices.enterTaxId')
                  : t('planAndBilling.taxInvoices.rejected', { taxName: formTaxName })}
              </p>
            )}
          </div>

          {(line === 'unchecked' || line === 'failed') && (
            <div className="pb-failed-in ti-said" role="alert">
              <span className="pb-diamond" aria-hidden="true" />
              <p className="desk-line is-ink">
                {line === 'unchecked'
                  ? t('planAndBilling.taxInvoices.unchecked', { taxName: formTaxName })
                  : t('planAndBilling.taxInvoices.didNotWork')}
              </p>
            </div>
          )}

          <p className="visually-hidden" role="status">
            {checking ? t('planAndBilling.taxInvoices.checking') : ''}
          </p>

          <ActionPair
            className="ti-pair"
            dismiss={
              <button type="button" className="button" {...offButton(checking)} onClick={cancel}>
                {t('planAndBilling.taxInvoices.cancel')}
              </button>
            }
            confirm={
              <button
                ref={submitButton}
                type="submit"
                className="button button-primary"
                aria-busy={checking || undefined}
                {...offButton(checking, { dim: false })}
              >
                {checking
                  ? t('planAndBilling.taxInvoices.checking')
                  : t('planAndBilling.taxInvoices.addTaxId')}
              </button>
            }
          />
        </form>
      )}

      {ask != null && (
        <Ask
          title={t('planAndBilling.taxInvoices.askTitle')}
          line={t('planAndBilling.taxInvoices.askLine')}
          keep={t('planAndBilling.taxInvoices.keep')}
          go={t('planAndBilling.taxInvoices.go')}
          busy={removing ? t('planAndBilling.taxInvoices.removing') : undefined}
          failed={
            ask === 'failed' && !removing ? t('planAndBilling.taxInvoices.didNotWork') : undefined
          }
          onKeep={() => setAsk(null)}
          onGo={remove}
        >
          <p className="visually-hidden" role="status">
            {removing ? t('planAndBilling.taxInvoices.removing') : ''}
          </p>
        </Ask>
      )}
    </div>
  );
}

function InvoicesPart({
  organisationId,
  first,
  locale,
  manages,
  cardsLoading,
}: {
  organisationId: string;
  first: InvoicePage;
  locale: string;
  manages: boolean;
  cardsLoading: boolean;
}) {
  const { t } = useTranslation();
  const { hash, key } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const [page, setPage] = useState(first);
  const [failedOn, setFailedOn] = useState<string | null>(null);
  const [payFailedOn, setPayFailedOn] = useState<string | null>(null);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [said, setSaid] = useState('');
  const shown = useRef(first.invoices.length);
  const list = useRef<HTMLDivElement>(null);
  const asked = useRef(0);

  // By `key`, so the banner's link lands here again when pressed on this page (sc-222725).
  useEffect(() => {
    if (hash !== '#invoices-and-payments' || cardsLoading) return;
    heading.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [hash, key, cardsLoading]);

  const fetchPage = useCallback(
    (which: InvoiceFilter, offset: number, limit: number) => {
      const ask = ++asked.current;

      return api.invoices(organisationId, which, offset, limit).then(
        (next) => (ask === asked.current ? next : null),
        (error: unknown) => {
          if (ask !== asked.current) return null;

          throw error;
        },
      );
    },
    [organisationId],
  );

  useEffect(() => {
    const again = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchPage(filter, 0, Math.max(PAGE_SIZE, shown.current)).then(
        (next) => {
          if (next == null) return;
          setPage(next);
          shown.current = next.invoices.length;
        },
        () => undefined,
      );
    }, REFRESH_MS);

    return () => window.clearInterval(again);
  }, [fetchPage, filter]);

  const choose = (which: InvoiceFilter) => {
    setMore('idle');
    setSaid('');
    fetchPage(which, 0, PAGE_SIZE).then(
      (next) => {
        if (next == null) return;
        setFilter(which);
        setPage(next);
        shown.current = next.invoices.length;
      },
      () => undefined,
    );
  };

  const showMore = () => {
    if (more === 'loading') return;

    const before = page.invoices.length;

    setMore('loading');
    fetchPage(filter, before, PAGE_SIZE).then(
      (next) => {
        setMore('idle');
        if (next == null) return;
        setPage({ ...next, invoices: [...page.invoices, ...next.invoices] });
        shown.current = before + next.invoices.length;
        setSaid(t('planAndBilling.taxInvoices.moreShown', { count: next.invoices.length }));
        window.requestAnimationFrame(() =>
          list.current?.querySelectorAll<HTMLElement>('.ti-download')[before]?.focus(),
        );
      },
      () => setMore('failed'),
    );
  };

  const download = (invoice: Invoice) => {
    const tab = window.open('', '_blank');
    let over = false;
    const fail = () => {
      over = true;
      window.clearTimeout(bound);
      tab?.close();
      setFailedOn(invoice.id);
    };
    const bound = window.setTimeout(fail, BOUND_MS);
    api.invoicePdf(organisationId, invoice.id).then(
      (url) => {
        if (over) return;
        window.clearTimeout(bound);
        if (failedOn === invoice.id) setFailedOn(null);
        if (tab == null) window.location.assign(url);
        else {
          tab.opener = null;
          tab.location.href = url;
        }
      },
      () => {
        if (!over) fail();
      },
    );
  };

  const pay = (invoice: Invoice) => {
    if (payFailedOn === invoice.id) setPayFailedOn(null);
    api
      .payInvoice(organisationId, invoice.id)
      .then((transactionId) => openHostedCheckout(transactionId, () => choose(filter)))
      .catch(() => setPayFailedOn(invoice.id));
  };

  return (
    <div className="ti-part">
      <Head
        level={3}
        headingRef={heading}
        title={<span id="invoices-and-payments">{t('planAndBilling.taxInvoices.invoices')}</span>}
      />
      {!page.any ? (
        <p className="desk-line">{t('planAndBilling.taxInvoices.empty')}</p>
      ) : (
        <>
          <div
            className="ti-filters"
            role="group"
            aria-label={t('planAndBilling.taxInvoices.show')}
          >
            {(['all', 'open', 'paid'] as const).map((one) => (
              <button
                key={one}
                type="button"
                className={filter === one ? 'ti-filter is-on' : 'ti-filter'}
                aria-pressed={filter === one}
                onClick={() => choose(one)}
              >
                {t(`planAndBilling.taxInvoices.filters.${one}`)}
              </button>
            ))}
          </div>
          {page.invoices.length === 0 ? (
            <p className="desk-line" role="status">
              {t('planAndBilling.taxInvoices.filterEmpty')}
            </p>
          ) : (
            <div
              ref={list}
              className="ti-scroll"
              role="region"
              aria-label={t('planAndBilling.taxInvoices.invoices')}
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a table that scrolls sideways at 320 is reached by keyboard (WCAG 2.2 §2.1.1)
              tabIndex={0}
            >
              <table className="ti-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="ti-stack">
                        {t('planAndBilling.taxInvoices.columns.date')}
                        <span className="ti-under">
                          {t('planAndBilling.taxInvoices.columns.number')}
                        </span>
                      </span>
                    </th>
                    <th scope="col">{t('planAndBilling.taxInvoices.columns.what')}</th>
                    <th scope="col" className="is-end">
                      {t('planAndBilling.taxInvoices.columns.amount')}
                    </th>
                    <th scope="col">{t('planAndBilling.taxInvoices.columns.status')}</th>
                    <th scope="col">
                      <span className="visually-hidden">
                        {t('planAndBilling.taxInvoices.columns.actions')}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {page.invoices.map((invoice) => (
                    <InvoiceRows
                      key={invoice.id}
                      invoice={invoice}
                      locale={locale}
                      manages={manages}
                      line={
                        failedOn === invoice.id
                          ? t('planAndBilling.taxInvoices.downloadFailed')
                          : payFailedOn === invoice.id
                            ? t('planAndBilling.taxInvoices.payFailed')
                            : null
                      }
                      onPay={() => pay(invoice)}
                      onDownload={() => download(invoice)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="visually-hidden" role="status">
            {said}
          </p>
          {more === 'failed' && (
            <p className="ti-more-failed" role="alert">
              <Glyph name="alert" size={16} weight={2.2} />
              {t('planAndBilling.taxInvoices.moreFailed')}
            </p>
          )}
          {page.more && (
            <button
              type="button"
              className="desk-text"
              aria-disabled={more === 'loading'}
              aria-busy={more === 'loading'}
              onClick={showMore}
            >
              {t('planAndBilling.taxInvoices.showMore')}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function WhatFor({
  whatFor,
  organisation,
}: {
  whatFor: Invoice['whatFor'];
  organisation: string | null;
}) {
  const { t } = useTranslation();

  switch (whatFor.kind) {
    case 'contract':
      return t('planAndBilling.taxInvoices.what.contract');
    case 'plan':
      if (organisation != null)
        return t('planAndBilling.taxInvoices.what.forOrganisation', {
          plan: planName(whatFor.plan, t),
          organisation,
        });

      return t(`planAndBilling.taxInvoices.what.${whatFor.interval ?? 'month'}`, {
        plan: planName(whatFor.plan, t),
      });
    case 'credits':
      return t('planAndBilling.taxInvoices.what.credits', { count: whatFor.count });
    case 'item':
      return whatFor.name;
  }
}

function InvoiceRows({
  invoice,
  locale,
  manages,
  line,
  onPay,
  onDownload,
}: {
  invoice: Invoice;
  locale: string;
  manages: boolean;
  line: string | null;
  onPay: () => void;
  onDownload: () => void;
}) {
  const { t } = useTranslation();
  // A contract's invoice is paid by bank transfer, as its PDF says (sc-613).
  const open =
    (invoice.status === 'due' || invoice.status === 'failed') &&
    invoice.whatFor.kind !== 'contract';

  return (
    <>
      <tr className={line == null ? undefined : 'has-line'}>
        <td className="is-nowrap">
          <span className="ti-stack">
            {invoiceDate(invoice.issuedAt, locale)}
            <span className="ti-under">{invoice.number}</span>
          </span>
        </td>
        <td>
          <WhatFor whatFor={invoice.whatFor} organisation={invoice.organisation} />
        </td>
        <td className="is-end is-nowrap">
          {exactMoney(invoice.total.amount, invoice.total.currency, locale)}
        </td>
        <td>
          <span className="ti-stack">
            <InvoiceStatusWord
              status={invoice.status}
              label={t(`planAndBilling.taxInvoices.statuses.${invoice.status}`)}
            />
            {manages && open && (
              <button
                type="button"
                className="desk-text"
                aria-label={t('planAndBilling.taxInvoices.payNowName', { number: invoice.number })}
                onClick={onPay}
              >
                {t('planAndBilling.taxInvoices.payNow')}
              </button>
            )}
          </span>
        </td>
        <td>
          <span className="ti-actions">
            <button
              type="button"
              className="ti-download"
              aria-label={t('planAndBilling.taxInvoices.download', { number: invoice.number })}
              onClick={onDownload}
            >
              <Glyph name="download" size={18} weight={2.3} />
            </button>
          </span>
        </td>
      </tr>
      {line != null && (
        <tr className="ti-row-line">
          <td colSpan={5}>
            <div className="pb-failed-in" role="alert">
              <span className="pb-diamond" aria-hidden="true" />
              <p className="desk-line is-ink">{line}</p>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
