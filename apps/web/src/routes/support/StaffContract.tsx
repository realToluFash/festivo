import {
  ApiError,
  type ContractSetUp,
  type PaymentTerms,
  type StaffContractForm,
} from '@soirely/api-client';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { Choices, Field } from '../../components/SettingsParts.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { NotFound } from '../public/NotFound.tsx';
import { money } from '../app/settings/planAndBilling.ts';
import { StaffContractOffer } from './StaffContractOffer.tsx';
import { foundingFor } from './foundingOffer.ts';
import '../../components/SettingsParts.css';
import '../app/settings/contract.css';
import './staffContract.css';

const TERMS: readonly PaymentTerms[] = ['net_15', 'net_30', 'net_45', 'net_60'];
const PO_LIMIT = 100;
const PO_COUNTER_FROM = 80;

interface Form {
  startsOn: string;
  endsOn: string;
  price: string;
  discount: string;
  discountReason: string;
  paymentTerms: PaymentTerms;
  purchaseOrder: string;
  billingContacts: string[];
  reason: string;
}

const BLANK: Form = {
  startsOn: '',
  endsOn: '',
  price: '',
  discount: '',
  discountReason: '',
  paymentTerms: 'net_30',
  purchaseOrder: '',
  billingContacts: [''],
  reason: '',
};

type Loaded =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'failed' }
  | { kind: 'loaded'; form: StaffContractForm };

type Sent = 'none' | 'asking' | { unsaved: string } | { saved: string };

/** A failure in Soirely after Paddle issued the invoice, which Soirely then cancelled (sc-121133). */
function cancelled(error: unknown): boolean {
  return error instanceof ApiError && error.status === 500 && error.problem.invoice === 'cancelled';
}

/** Paddle's refusal is a 409 with its reason; anything else, even a 409 with no reason, is a failure in Soirely after which the invoice or the contract may exist. */
function paddleReason(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const reason = (error.problem.reason ?? '').trim().replace(/\.$/u, '');

  return reason === '' ? null : reason;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function seenLength(text: string): number {
  return [...graphemes.segment(text)].length;
}

/** The API's field paths, `billingContacts[1]`, as this form's. */
function fieldOf(path: string): string {
  return path === 'billingContacts' ? 'billingContacts[0]' : path;
}

function day(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** sc-613: Soirely staff put an organisation on Enterprise by contract, as the web demo's /demo/support/contract draws it; anybody without the support billing permission is answered Not found. */
export function StaffContract() {
  const { organisationId = '' } = useParams();
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });

  useEffect(() => {
    let live = true;
    api.staffContractForm(organisationId).then(
      (form) => {
        if (live) setLoaded({ kind: 'loaded', form });
      },
      (error: unknown) => {
        if (!live) return;
        setLoaded({
          kind: error instanceof ApiError && error.status === 404 ? 'missing' : 'failed',
        });
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId]);

  if (loaded.kind === 'missing') return <NotFound />;
  if (loaded.kind === 'loading') return null;
  if (loaded.kind === 'failed')
    return (
      <div className="desk ct-staff-page">
        <main className="ct-staff" id="content">
          <p className="desk-line">{t('planAndBilling.failedLine')}</p>
        </main>
      </div>
    );

  return <StaffForm details={loaded.form} />;
}

function contactField(index: number): string {
  return `billingContacts[${String(index)}]`;
}

/** The errors once the contact at `removed` is gone: its own goes with it, and each later contact keeps its own. */
function withoutContact(
  errors: Record<string, string>,
  removed: number,
  count: number,
): Record<string, string> {
  const kept = { ...errors };
  for (let at = removed; at < count; at += 1) {
    const next = errors[contactField(at + 1)];
    if (next == null) delete kept[contactField(at)];
    else kept[contactField(at)] = next;
  }

  return kept;
}

function StaffForm({ details }: { details: StaffContractForm }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [form, setForm] = useState<Form>(BLANK);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusFirst, setFocusFirst] = useState(0);
  const [sent, setSent] = useState<Sent>('none');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const name = details.organisation.name;
  const offer = details.foundingOffer;
  const founding = foundingFor({
    start: form.startsOn,
    end: form.endsOn,
    lastStart: offer.lastStart,
    hadContract: offer.hadContract,
    prices: offer,
  });
  const currencyName =
    new Intl.DisplayNames([locale], { type: 'currency' }).of(details.currency) ?? details.currency;

  useEffect(() => {
    if (focusFirst === 0) return;
    document.querySelector<HTMLInputElement>('.ct-staff [aria-invalid="true"]')?.focus();
  }, [focusFirst]);

  const change = (next: Form) => {
    setForm(next);
    setKey(crypto.randomUUID());
    if (sent !== 'none' && sent !== 'asking' && 'unsaved' in sent) setSent('none');
  };

  const set = (field: Exclude<keyof Form, 'billingContacts' | 'paymentTerms'>) => (value: string) =>
    change({ ...form, [field]: value });

  const contact = (index: number) => (value: string) =>
    change({
      ...form,
      billingContacts: form.billingContacts.map((one, at) => (at === index ? value : one)),
    });

  const removeContact = (index: number) => {
    change({
      ...form,
      billingContacts: form.billingContacts.filter((_, at) => at !== index),
    });
    setErrors((shown) => withoutContact(shown, index, form.billingContacts.length));
  };

  const save = () => {
    if (sent === 'asking') return;
    setSent('asking');
    const contract: ContractSetUp = {
      startsOn: form.startsOn,
      endsOn: form.endsOn,
      price: form.price,
      discount: form.discount.trim() === '' ? null : form.discount,
      discountReason: form.discountReason.trim() === '' ? null : form.discountReason,
      paymentTerms: form.paymentTerms,
      purchaseOrder: form.purchaseOrder.trim() === '' ? null : form.purchaseOrder,
      billingContacts: form.billingContacts,
      reason: form.reason,
    };
    api.setUpContract(details.organisation.id, contract, key).then(
      () => {
        setErrors({});
        setSent({
          saved: t('support.contract.saved', {
            organisation: name,
            date: day(form.startsOn, locale),
          }),
        });
      },
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 422) {
          const found: Record<string, string> = {};
          for (const [path, words] of Object.entries(error.fieldErrors()))
            found[fieldOf(path)] ??= words;
          setErrors(found);
          setSent('none');
          setFocusFirst((n) => n + 1);

          return;
        }
        setErrors({});
        const reason = paddleReason(error);
        setSent({
          unsaved: cancelled(error)
            ? t('support.contract.cancelled', { organisation: name })
            : reason == null
              ? t('support.contract.failed', { organisation: name })
              : t('support.contract.refused', { reason }),
        });
      },
    );
  };

  return (
    <div className="desk ct-staff-page">
      <header className="ct-staff-header">
        <p className="ct-strong">{t('support.contract.console')}</p>
        <p className="desk-line">{t('support.contract.staffLine', { name: details.staff })}</p>
      </header>
      <main className="ct-staff" id="content">
        <h1 className="ct-staff-title">{t('support.contract.title', { organisation: name })}</h1>
        <dl className="ct-facts">
          <div className="ct-fact">
            <dt>{t('support.contract.billingAccount')}</dt>
            <dd>
              {t('support.contract.billingAccountLine', {
                organisation: name,
                currencyName,
                currency: details.currency,
              })}
            </dd>
          </div>
          <div className="ct-fact">
            <dt>{t('support.contract.catalogue')}</dt>
            <dd>{t('support.contract.catalogueLine')}</dd>
          </div>
          <div className="ct-fact">
            <dt>{t('support.contract.source')}</dt>
            <dd>{t('support.contract.sourceLine')}</dd>
          </div>
        </dl>

        {typeof sent === 'object' && 'unsaved' in sent && (
          <div className="ct-refused" role="alert">
            <Glyph name="alert" size={18} weight={2.2} />
            <p>{sent.unsaved}</p>
          </div>
        )}
        {typeof sent === 'object' && 'saved' in sent && (
          <div className="sw-notice is-done" role="status">
            <span className="sw-notice-mark" aria-hidden="true">
              <Glyph name="tick" size={15} weight={3} />
            </span>
            <p className="sw-notice-words">{sent.saved}</p>
          </div>
        )}

        <form
          className="ct-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <div className="ct-pair">
            <DateField
              label={t('support.contract.starts')}
              value={form.startsOn}
              onChange={set('startsOn')}
              error={errors.startsOn ?? null}
            />
            <DateField
              label={t('support.contract.ends')}
              value={form.endsOn}
              onChange={set('endsOn')}
              error={errors.endsOn ?? null}
            />
          </div>
          <StaffContractOffer
            founding={founding}
            organisation={name}
            lastStart={offer.lastStart}
            locale={locale}
            priceWords={(amount) => money(amount, details.currency, locale)}
          />
          <Field
            label={t('support.contract.price', { currency: details.currency })}
            value={form.price}
            onChange={set('price')}
            inputMode="numeric"
            help={t('support.contract.priceHelp')}
            error={errors.price ?? null}
          />
          <div className="ct-pair">
            <Field
              label={t('support.contract.discount')}
              value={form.discount}
              onChange={set('discount')}
              inputMode="numeric"
              help={t('support.contract.discountHelp')}
              action={<span className="ct-optional">{t('support.contract.optional')}</span>}
              error={errors.discount ?? null}
            />
            <Field
              label={t('support.contract.discountReason')}
              value={form.discountReason}
              onChange={set('discountReason')}
              help={t('support.contract.discountReasonHelp')}
              action={<span className="ct-optional">{t('support.contract.optional')}</span>}
              error={errors.discountReason ?? null}
            />
          </div>
          <Choices
            legend={t('planAndBilling.contract.paymentTerms')}
            choices={TERMS.map((terms) => ({
              id: terms,
              name: t(`planAndBilling.contract.terms.${terms}`),
            }))}
            picked={form.paymentTerms}
            onPick={(terms) =>
              change({
                ...form,
                paymentTerms: TERMS.find((one) => one === terms) ?? 'net_30',
              })
            }
          />
          <PoField
            value={form.purchaseOrder}
            onChange={set('purchaseOrder')}
            error={errors.purchaseOrder ?? null}
          />
          <fieldset className="ct-contacts">
            <legend className="desk-legend">{t('planAndBilling.contract.contacts')}</legend>
            {form.billingContacts.map((one, index) => (
              <div key={index} className="ct-contact">
                <Field
                  label={t('support.contract.contact', { number: index + 1 })}
                  value={one}
                  onChange={contact(index)}
                  inputMode="email"
                  error={errors[contactField(index)] ?? null}
                />
                {index > 0 && (
                  <button
                    type="button"
                    className="desk-text"
                    aria-label={t('support.contract.removeName', { number: index + 1 })}
                    onClick={() => removeContact(index)}
                  >
                    {t('support.contract.remove')}
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="desk-text ct-add"
              onClick={() => change({ ...form, billingContacts: [...form.billingContacts, ''] })}
            >
              {t('support.contract.addContact')}
            </button>
          </fieldset>
          <Field
            label={t('support.contract.reason')}
            value={form.reason}
            onChange={set('reason')}
            help={t('support.contract.reasonHelp')}
            error={errors.reason ?? null}
          />
          <div className="ct-actions">
            <Link className="desk-text" to="/app">
              {t('support.contract.cancel')}
            </Link>
            <button type="submit" className="button button-primary">
              {t('support.contract.save')}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}

/** The kit's Field with the PO counter tied to the input, so it is read again on returning to the field (GOV.UK character count). */
function PoField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  const { t } = useTranslation();
  const id = useId();
  const length = seenLength(value);
  const over = length - PO_LIMIT;
  const counter =
    length < PO_COUNTER_FROM
      ? null
      : over > 0
        ? t('support.contract.counterOver', { count: length, over })
        : t('support.contract.counter', { count: length });
  const told = [
    `${id}-help`,
    counter == null ? null : `${id}-count`,
    error == null ? null : `${id}-error`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="desk-field">
      <div className="desk-label-row">
        <label htmlFor={id} className="desk-label">
          {t('support.contract.purchaseOrder')}
        </label>
        <span className="ct-optional">{t('support.contract.optional')}</span>
      </div>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          id={id}
          type="text"
          value={value}
          spellCheck={false}
          aria-invalid={error != null}
          aria-describedby={told}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <p id={`${id}-help`} className="desk-help">
        {t('support.contract.purchaseOrderHelp')}
      </p>
      <p
        id={`${id}-count`}
        className={over > 0 ? 'ct-counter is-over' : 'ct-counter'}
        aria-live="polite"
      >
        {counter}
      </p>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function DateField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  const id = useId();

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          id={id}
          type="date"
          value={value}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}
