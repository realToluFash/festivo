import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { ActionPair } from '../components/ActionPair.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Ask, Head, type Tell, TextAction } from '../components/SettingsParts.tsx';
import { offButton } from '../offButton.ts';
import { offField } from '../offField.ts';
import { InvoiceStatusWord } from '../routes/app/settings/InvoiceStatusWord.tsx';
import type { Lang } from './credits.ts';
import { A_WORDS } from './planBillingA.ts';
import { INVOICES_ID } from './readOnlyRecovery.ts';
import {
  type Filter,
  type FormLine,
  type Invoice,
  PAGE_SIZE,
  tiWords,
  type TaxId,
  type TiState,
  amount,
  countryName,
  filtered,
  invoiceDate,
  taxCountries,
  taxNameOf,
  settledFrom,
  tiStartOf,
} from './taxInvoices.ts';
import './billing.css';
import './taxInvoices.css';

const ANSWER_MS = 1200;
const LOAD_MS = 900;
/** The provider's answer, or the API's, is waited on 10 seconds at most. */
const BOUND_MS = 10_000;

type Answer = 'added' | 'rejected' | 'unchecked' | 'failed';

/** sc-3940's Tax and invoices card, the fifth on Plan and billing (TaxInvoices-A, page 37). */
export function TaxInvoices({
  state,
  lang,
  locale,
  manages,
  tell,
  onTaxId,
  settled = false,
}: {
  state: TiState;
  lang: Lang;
  locale: string;
  manages: boolean;
  tell: Tell;
  /** Whether the account holds a tax ID, so Compare plans prices for the same buyer as this card. */
  onTaxId?: (held: boolean) => void;
  /** sc-222725: what was due when the page before took the payment. */
  settled?: boolean;
}) {
  const w = tiWords(lang);
  const [start] = useState(() => (settled ? settledFrom(tiStartOf(state)) : tiStartOf(state)));
  const [loaded, setLoaded] = useState(start.loaded);
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const can = manages && !start.readsOnly;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const retry = () => {
    setRefreshing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLoaded(true);
      setRefreshing(false);
    }, LOAD_MS);
  };

  return (
    <section className="desk-block pb-card ti" aria-labelledby="ti-title" aria-busy={refreshing}>
      <Head title={<span id="ti-title">{w.title}</span>} />
      {loaded ? (
        <>
          <TaxIdPart start={start} lang={lang} locale={locale} can={can} onTaxId={onTaxId} />
          <InvoicesPart start={start} lang={lang} locale={locale} can={can} tell={tell} />
        </>
      ) : (
        <div className="pb-failed-in" role="alert">
          <span className="pb-diamond" aria-hidden="true" />
          <div className="desk-failed-words">
            <p className="desk-line is-ink">{w.didNotLoad}</p>
            <p className="desk-line">{A_WORDS[lang].failedLine}</p>
            <TextAction label={A_WORDS[lang].tryAgain} onClick={retry} />
          </div>
        </div>
      )}
    </section>
  );
}

function TaxIdPart({
  start,
  lang,
  locale,
  can,
  onTaxId,
}: {
  start: ReturnType<typeof tiStartOf>;
  lang: Lang;
  locale: string;
  can: boolean;
  onTaxId: ((held: boolean) => void) | undefined;
}) {
  const w = tiWords(lang);
  const id = useId();
  const [tax, setTax] = useState<TaxId | null>(start.tax);
  const [form, setForm] = useState<TaxId | null>(start.form);
  const [blank, setBlank] = useState(start.blank);
  const [line, setLine] = useState<FormLine>(start.line);
  const [checking, setChecking] = useState(start.holds);
  const [ask, setAsk] = useState(start.ask);
  const [removing, setRemoving] = useState(false);
  const [removeHeld, setRemoveHeld] = useState(false);
  const holdsRemove = useRef(start.ask === 'open');
  const timer = useRef<number | undefined>(undefined);
  const bound = useRef<number | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const removeStandIns = useRef<HTMLDivElement>(null);
  const countryRef = useRef<HTMLSelectElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const opened = useRef(false);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(bound.current);
    },
    [],
  );

  useEffect(() => {
    if (form != null && opened.current) countryRef.current?.focus();
    opened.current = false;
  }, [form]);

  const answer = (said: Answer) => {
    window.clearTimeout(bound.current);
    setChecking(false);
    if (said === 'added') {
      setTax(form);
      onTaxId?.(true);
      setForm(null);
      setLine(null);
      window.setTimeout(() => heading.current?.focus());

      return;
    }
    setLine(said);
    if (said === 'rejected') numberRef.current?.focus();
    else submitButton.current?.focus();
  };

  useEffect(() => {
    if (!start.holds) return;
    bound.current = window.setTimeout(() => answer('unchecked'), BOUND_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the held check starts once, as the page opens
  }, []);

  const open = () => {
    opened.current = true;
    setForm({ country: start.form?.country ?? 'AU', number: '' });
    setBlank({ country: false, number: false });
    setLine(null);
  };

  const cancel = () => {
    setForm(null);
    setLine(null);
    window.setTimeout(() => addButton.current?.focus());
  };

  const send = () => {
    if (form == null) return;
    const wrong = { country: form.country === '', number: form.number.trim() === '' };
    setBlank(wrong);
    if (wrong.country || wrong.number) {
      (wrong.country ? countryRef : numberRef).current?.focus();

      return;
    }
    setLine(null);
    setChecking(true);
    bound.current = window.setTimeout(() => answer('unchecked'), BOUND_MS);
    window.clearTimeout(timer.current);
    if (start.holds) return;
    timer.current = window.setTimeout(() => answer('added'), ANSWER_MS);
  };

  const removed = () => {
    window.clearTimeout(timer.current);
    window.clearTimeout(bound.current);
    setRemoving(false);
    setRemoveHeld(false);
    setAsk(null);
    setTax(null);
    onTaxId?.(false);
    window.setTimeout(() => addButton.current?.focus());
  };

  const removeFailed = () => {
    window.clearTimeout(timer.current);
    window.clearTimeout(bound.current);
    const verb = removeStandIns.current
      ?.closest('[role="alertdialog"]')
      ?.querySelector<HTMLButtonElement>('button[aria-busy="true"]');
    setRemoving(false);
    setRemoveHeld(false);
    setAsk('failed');
    if (verb != null) window.setTimeout(() => verb.focus());
  };

  const remove = () => {
    setRemoving(true);
    window.clearTimeout(timer.current);
    window.clearTimeout(bound.current);
    bound.current = window.setTimeout(removeFailed, BOUND_MS);
    if (holdsRemove.current) {
      holdsRemove.current = false;
      setRemoveHeld(true);

      return;
    }
    timer.current = window.setTimeout(removed, ANSWER_MS);
  };

  const taxName = taxNameOf(form?.country ?? tax?.country ?? 'AU', lang);
  const countries = taxCountries(locale);

  return (
    <div className="ti-part">
      <Head level={3} headingRef={heading} title={w.taxId} />
      {tax != null ? (
        <>
          <dl className="ti-values">
            <div>
              <dt>{w.labels.tax}</dt>
              <dd>{taxNameOf(tax.country, lang)}</dd>
            </div>
            <div>
              <dt>{w.labels.number}</dt>
              <dd>{tax.number}</dd>
            </div>
            <div>
              <dt>{w.labels.country}</dt>
              <dd>{countryName(tax.country, locale)}</dd>
            </div>
          </dl>
          {can && (
            <button type="button" className="button ti-remove" onClick={() => setAsk('open')}>
              {w.remove}
            </button>
          )}
        </>
      ) : (
        <>
          <p className="desk-line">{w.noTaxId}</p>
          {can && form == null && (
            <button ref={addButton} type="button" className="desk-text" onClick={open}>
              <Glyph name="plus" size={17} weight={2.3} />
              {w.addATaxId}
            </button>
          )}
        </>
      )}

      {can && tax == null && form != null && (
        <form
          className="ti-form"
          aria-busy={checking}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!checking) send();
          }}
        >
          <div className="desk-field">
            <label htmlFor={`${id}-country`} className="desk-label">
              {w.country}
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
                  {w.choose}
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
                {w.chooseCountry}
              </p>
            )}
          </div>

          <div className="desk-field">
            <label htmlFor={`${id}-number`} className="desk-label">
              {w.number}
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
                {blank.number ? w.enterTaxId : w.rejected(taxName)}
              </p>
            )}
          </div>

          {(line === 'unchecked' || line === 'failed') && (
            <div className="pb-failed-in ti-said" role="alert">
              <span className="pb-diamond" aria-hidden="true" />
              <p className="desk-line is-ink">
                {line === 'unchecked' ? w.unchecked(taxName) : w.didNotWork}
              </p>
            </div>
          )}

          <p className="visually-hidden" role="status">
            {checking ? w.checking : ''}
          </p>

          <ActionPair
            className="ti-pair"
            dismiss={
              <button type="button" className="button" {...offButton(checking)} onClick={cancel}>
                {w.cancel}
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
                {checking ? w.checking : w.addTaxId}
              </button>
            }
          />

          {checking && start.holds && (
            <div className="bl-demo-only">
              <p>
                Stand-in for the provider’s answer, in the demo only. No answer in 10 s is Could not
                be checked.
              </p>
              <button type="button" className="bl-stand-in" onClick={() => answer('added')}>
                It accepts the number
              </button>
              <button type="button" className="bl-stand-in" onClick={() => answer('rejected')}>
                It rejects the number
              </button>
              <button type="button" className="bl-stand-in" onClick={() => answer('failed')}>
                The connection fails
              </button>
            </div>
          )}
        </form>
      )}

      {ask != null && (
        <Ask
          title={w.askTitle}
          line={w.askLine}
          keep={w.keep}
          go={w.go}
          busy={removing ? w.removing : undefined}
          failed={ask === 'failed' && !removing ? w.didNotWork : undefined}
          onKeep={() => {
            if (removing) return;
            setAsk(null);
          }}
          onGo={() => {
            if (!removing) remove();
          }}
        >
          <p className="visually-hidden" role="status">
            {removing ? w.removing : ''}
          </p>
          {removeHeld && (
            <div ref={removeStandIns} className="bl-demo-only">
              <p>
                Stand-in for the provider’s answer, in the demo only. No answer in 10 s is That did
                not work.
              </p>
              <button type="button" className="bl-stand-in" onClick={removed}>
                It removes the tax ID
              </button>
              <button type="button" className="bl-stand-in" onClick={removeFailed}>
                No answer comes
              </button>
            </div>
          )}
        </Ask>
      )}
    </div>
  );
}

function InvoicesPart({
  start,
  lang,
  locale,
  can,
  tell,
}: {
  start: ReturnType<typeof tiStartOf>;
  lang: Lang;
  locale: string;
  can: boolean;
  tell: Tell;
}) {
  const w = tiWords(lang);
  const [filter, setFilter] = useState<Filter>(start.filter);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [busy, setBusy] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [said, setSaid] = useState('');
  const [firstAdded, setFirstAdded] = useState<number | undefined>(undefined);
  const failsLeft = useRef(start.moreFails ? 1 : 0);
  const moreTimer = useRef<number | undefined>(undefined);
  const list = useRef<HTMLDivElement>(null);
  const [failedOn, setFailedOn] = useState<string | null>(start.downloadFailed);
  const [payFailedOn, setPayFailedOn] = useState<string | null>(start.payFailed);
  const all = start.invoices;
  const heading = useRef<HTMLHeadingElement>(null);
  const { hash, key } = useLocation();

  useEffect(() => {
    if (hash !== `#${INVOICES_ID}`) return;
    heading.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [hash, key]);

  const matched = filtered(all, filter);
  const rows = matched.slice(0, shown);

  useEffect(() => () => window.clearTimeout(moreTimer.current), []);

  useEffect(() => {
    if (firstAdded == null) return;
    list.current?.querySelectorAll<HTMLElement>('.ti-download')[firstAdded]?.focus();
  }, [firstAdded]);

  const showMore = () => {
    if (busy) return;
    setBusy(true);
    moreTimer.current = window.setTimeout(() => {
      setBusy(false);
      if (failsLeft.current > 0) {
        failsLeft.current -= 1;
        setMoreFailed(true);
        return;
      }
      const added = Math.min(PAGE_SIZE, matched.length - shown);
      setMoreFailed(false);
      setFirstAdded(shown);
      setShown(shown + PAGE_SIZE);
      setSaid(w.moreShown(added));
    }, LOAD_MS);
  };

  const download = (invoice: Invoice) => {
    if (failedOn === invoice.number) setFailedOn(null);
    tell(
      invoice.what.kind === 'contract' && invoice.status === 'due'
        ? `Opens ${invoice.number}’s PDF, with how to pay by bank transfer, in a new tab.`
        : `Opens ${invoice.number}’s PDF from the payment provider, in a new tab.`,
    );
  };

  const pay = (invoice: Invoice) => {
    if (payFailedOn === invoice.number) setPayFailedOn(null);
    tell('Opens the payment provider’s hosted payment (sc-3933).');
  };

  return (
    <div className="ti-part">
      <Head level={3} headingRef={heading} title={<span id={INVOICES_ID}>{w.invoices}</span>} />
      {all.length === 0 ? (
        <p className="desk-line">{w.empty}</p>
      ) : (
        <>
          <div className="ti-filters" role="group" aria-label={w.show}>
            {(['all', 'open', 'paid'] as const).map((one) => (
              <button
                key={one}
                type="button"
                className={filter === one ? 'ti-filter is-on' : 'ti-filter'}
                aria-pressed={filter === one}
                onClick={() => {
                  window.clearTimeout(moreTimer.current);
                  setBusy(false);
                  setMoreFailed(false);
                  setFirstAdded(undefined);
                  setSaid('');
                  setFilter(one);
                  setShown(PAGE_SIZE);
                }}
              >
                {w.filters[one]}
              </button>
            ))}
          </div>
          {matched.length === 0 ? (
            <p className="desk-line" role="status">
              {w.filterEmpty}
            </p>
          ) : (
            <div
              ref={list}
              className="ti-scroll"
              role="region"
              aria-label={w.invoices}
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a table that scrolls sideways at 320 is reached by keyboard (WCAG 2.2 §2.1.1)
              tabIndex={0}
            >
              <table className="ti-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="ti-stack">
                        {w.columns.date}
                        <span className="ti-under">{w.columns.number}</span>
                      </span>
                    </th>
                    <th scope="col">{w.columns.what}</th>
                    <th scope="col" className="is-end">
                      {w.columns.amount}
                    </th>
                    <th scope="col">{w.columns.status}</th>
                    <th scope="col">
                      <span className="visually-hidden">{w.columns.actions}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((invoice) => (
                    <InvoiceRows
                      key={invoice.number}
                      invoice={invoice}
                      lang={lang}
                      locale={locale}
                      can={can}
                      line={
                        failedOn === invoice.number
                          ? w.downloadFailed
                          : payFailedOn === invoice.number
                            ? w.payFailed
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
          {moreFailed && (
            <p className="bl-more-failed" role="alert">
              <Glyph name="alert" size={16} weight={2.2} />
              {w.moreFailed}
            </p>
          )}
          {matched.length > shown && (
            <button
              type="button"
              className="desk-text"
              aria-disabled={busy}
              aria-busy={busy}
              onClick={showMore}
            >
              {w.showMore}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function whatFor({ what }: Invoice, lang: Lang): string {
  const w = tiWords(lang);
  switch (what.kind) {
    case 'credits':
      return w.credits(what.credits);
    case 'yearly':
      return w.yearly;
    case 'contract':
      return w.contract;
    case 'other':
      return what.name;
    case 'monthly':
      return what.org == null ? w.monthly : w.forOrg(what.org);
  }
}

function InvoiceRows({
  invoice,
  lang,
  locale,
  can,
  line,
  onPay,
  onDownload,
}: {
  invoice: Invoice;
  lang: Lang;
  locale: string;
  can: boolean;
  line: string | null;
  onPay: () => void;
  onDownload: () => void;
}) {
  const w = tiWords(lang);
  const open =
    (invoice.status === 'due' || invoice.status === 'failed') && invoice.what.kind !== 'contract';

  return (
    <>
      <tr className={line == null ? undefined : 'has-line'}>
        <td className="is-nowrap">
          <span className="ti-stack">
            {invoiceDate(invoice.date, locale)}
            <span className="ti-under">{invoice.number}</span>
          </span>
        </td>
        <td>{whatFor(invoice, lang)}</td>
        <td className="is-end is-nowrap">{amount(invoice.amount, invoice.currency, locale)}</td>
        <td>
          <span className="ti-stack">
            <InvoiceStatusWord status={invoice.status} label={w.statuses[invoice.status]} />
            {can && open && (
              <button
                type="button"
                className="desk-text"
                aria-label={w.payNowName(invoice.number)}
                onClick={onPay}
              >
                {w.payNow}
              </button>
            )}
          </span>
        </td>
        <td>
          <span className="ti-actions">
            <button
              type="button"
              className="ti-download"
              aria-label={w.download(invoice.number)}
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
