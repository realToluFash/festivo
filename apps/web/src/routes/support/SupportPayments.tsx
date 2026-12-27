import {
  ApiError,
  type SupportInvoice,
  type SupportInvoices,
  type SupportRefundRequest,
  type SupportRefunded,
} from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Notice, type NoticeKind } from '../../components/Notice.tsx';
import { Ask, AskAlert, Choices, Dialog, Field } from '../../components/SettingsParts.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { money } from '../app/settings/planAndBilling.ts';
import { NoticeEvidence } from './SupportNoticeEvidence.tsx';
import { CardOf } from './supportBillingCards.tsx';
import type { CardRead } from './supportBillingRead.ts';
import { atLine, supportDay } from './supportBillingWords.ts';
import { Picked } from './supportCancellationForm.tsx';
import { refundAmountOf } from './supportRefundAmount.ts';
import '../../components/SettingsParts.css';
import '../../components/desk.css';
import '../../components/paymentStatusRing.css';
import './supportCredits.css';
import './supportRefund.css';

type Look =
  | 'paid'
  | 'due'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partly'
  | 'requested'
  | 'awaiting'
  | 'declined'
  | 'unmade';

type How = 'full' | 'part';

type Decision = 'approve' | 'decline' | 'withdraw';

type Deciding = { request: SupportRefundRequest; how: Decision; refused: string | null };

interface Told {
  kind: NoticeKind;
  words: string;
}

interface RefundForm {
  how: How;
  /** Asked only on a payment with an open cancellation (sc-202823). */
  whatFor: 'case' | 'other' | '';
  amount: string;
  reason: string;
}

type RefundErrors = Partial<Record<'whatFor' | 'amount' | 'reason', string>>;

const BLANK: RefundForm = { how: 'full', whatFor: '', amount: '', reason: '' };

const LOOK_GLYPHS: Readonly<Record<Look, GlyphName | null>> = {
  paid: 'tick',
  due: null,
  failed: 'alert',
  cancelled: 'slash',
  refunded: 'undo',
  partly: 'undo',
  requested: 'clock',
  awaiting: 'hourglass',
  declined: 'warn',
  unmade: 'slash',
};

const CURRENCY_NAMES = ['USD', 'EUR', 'GBP'];

/** How long a download may take before the tab it opened closes and the row says so, as on Tax and invoices. */
const BOUND_MS = 10_000;

const k = (key: string) => `support.billing.refund.${key}`;

function leftOf(invoice: SupportInvoice): number {
  return Math.max(0, invoice.total.amount - invoice.refunded);
}

function lookOf(invoice: SupportInvoice): Look {
  if (invoice.status === 'due' || invoice.status === 'failed' || invoice.status === 'cancelled')
    return invoice.status;
  if (invoice.status == null) return 'due';
  switch (invoice.refund?.status) {
    case 'requested':
    case 'awaiting':
      return invoice.refund.status;
    case 'rejected':
      return 'declined';
    case 'unmade':
      return 'unmade';
  }
  if (invoice.refunded >= invoice.total.amount) return 'refunded';

  return invoice.refunded > 0 ? 'partly' : 'paid';
}

function canRefund(invoice: SupportInvoice): boolean {
  if (invoice.status !== 'paid' && invoice.status !== 'refunded') return false;
  if (
    invoice.refund != null &&
    invoice.refund.status !== 'rejected' &&
    invoice.refund.status !== 'unmade'
  )
    return false;

  return leftOf(invoice) > 0;
}

function upToOf(invoices: SupportInvoices, currency: string): number | null {
  return invoices.refundAtOnceUpTo.find((one) => one.currency === currency)?.amount ?? null;
}

function usdWords(cents: number, locale: string, whole: boolean): string {
  return numberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'code',
    maximumFractionDigits: whole && cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** What the client can say before sending; the API says the same again. */
function checkRefund(form: RefundForm, invoice: SupportInvoice, locale: string, t: TFunction) {
  const errors: RefundErrors = {};
  const currency = invoice.total.currency;
  if (invoice.cancellationId != null && form.whatFor === '') errors.whatFor = t(k('whatBlank'));
  if (form.how === 'part') {
    const read = refundAmountOf(form.amount, currency, locale, leftOf(invoice));
    if ('problem' in read)
      errors.amount = t(k(read.problem), { remaining: money(leftOf(invoice), currency, locale) });
  }
  if (form.reason.trim() === '') errors.reason = t(k('reasonBlank'));

  return errors;
}

function amountSent(typed: string, invoice: SupportInvoice, locale: string): string {
  const read = refundAmountOf(typed, invoice.total.currency, locale, leftOf(invoice));

  return 'amount' in read ? read.amount : '';
}

function requestName(request: SupportRefundRequest, locale: string, t: TFunction): string {
  return t(k('what'), {
    amount: money(request.amount, request.currency, locale),
    number: request.number,
  });
}

function askedBy(request: SupportRefundRequest, locale: string, t: TFunction): string {
  return t('support.billing.credits.askedBy', {
    agent: request.askedBy,
    at: atLine(request.askedAt, locale, t),
    reason: request.reason,
  });
}

function paddleOf(error: unknown): string | null {
  return error instanceof ApiError &&
    error.status === 409 &&
    typeof error.problem.paddle === 'string'
    ? error.problem.paddle
    : null;
}

function inFlight(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 && error.problem.refund === 'in_flight';
}

/** sc-166197: no answer from Soirely, or a 5xx, so whether the refund was kept and asked is not known. */
function unanswered(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500;
}

/** A Decline refused because the request was approved meanwhile, by this agent's Approve whose answer was lost. */
function approvedMeanwhile(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    typeof error.problem.refund === 'string' &&
    ['requested', 'refunded', 'rejected', 'unmade'].includes(error.problem.refund)
  );
}

/** sc-147456: Payments and invoices, with Refund… on each paid payment and Awaiting approval above USD 100. */
export function PaymentsCard({
  organisationId,
  read,
  onChanged,
}: {
  organisationId: string;
  read: CardRead<SupportInvoices>;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [acting, setActing] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [told, setTold] = useState<Told | null>(null);

  const done = (words: Told | null) => {
    setTold(words);
    onChanged();
  };

  return (
    <CardOf card="invoices" read={read}>
      {(value) => {
        const paying = value.invoices.find((one) => one.id === acting) ?? null;

        return (
          <>
            <Payments
              organisationId={organisationId}
              invoices={value}
              told={told}
              onRefund={(invoice) => setActing(invoice.id)}
              onDecide={(request, how) => setDeciding({ request, how, refused: null })}
              onNoticed={onChanged}
            />
            {paying != null && (
              <RefundDialog
                organisationId={organisationId}
                invoices={value}
                invoice={paying}
                onDismiss={() => setActing(null)}
                onDone={(answer) => {
                  setActing(null);
                  done(
                    toldOf(
                      answer,
                      null,
                      upToOf(value, answer.currency),
                      value.refundApprovalAboveUsd,
                      locale,
                      t,
                    ),
                  );
                }}
              />
            )}
            {deciding != null && (
              <DecideAsk
                organisationId={organisationId}
                deciding={deciding}
                onRefused={(refused) => setDeciding({ ...deciding, refused })}
                onKeep={() => setDeciding(null)}
                onDone={(answer) => {
                  setDeciding(null);
                  done(toldOf(answer, deciding.how, null, null, locale, t));
                }}
              />
            )}
          </>
        );
      }}
    </CardOf>
  );
}

function toldOf(
  answer: SupportRefunded,
  how: Decision | null,
  upTo: number | null,
  above: number | null,
  locale: string,
  t: TFunction,
): Told | null {
  // A retry answered after Paddle settled it: the payment's row already says what happened.
  if (answer.status === 'refunded' || answer.status === 'unmade' || answer.status === 'rejected')
    return null;
  const amount = money(answer.amount, answer.currency, locale);
  if (answer.unheard)
    return {
      kind: 'attention',
      words: [
        t(k('paddleSilent'), { amount, number: answer.number }),
        t(k('paddleSilentUntil')),
        t(k('paddleSilentThen')),
        t(k('paddleSilentMeanwhile')),
      ].join(' '),
    };

  return { kind: 'done', words: doneWords(answer, how, upTo, above, amount, locale, t) };
}

function doneWords(
  answer: SupportRefunded,
  how: Decision | null,
  upTo: number | null,
  above: number | null,
  amount: string,
  locale: string,
  t: TFunction,
): string {
  switch (answer.status) {
    case 'awaiting':
      if (upTo != null) {
        return t(k('saved'), { amount, upTo: money(upTo, answer.currency, locale) });
      }
      return above == null
        ? t(k('savedAlways'), { amount })
        : t(k('savedNoRate'), {
            amount,
            currency: answer.currency,
            usd: usdWords(above, locale, true),
          });
    case 'declined':
      return t(k('declined'));
    case 'withdrawn':
      return t(k('withdrawn'));
    default:
      return how === 'approve'
        ? t(k('approved'), { amount, number: answer.number })
        : t(k('asked'), { amount, number: answer.number });
  }
}

function Payments({
  organisationId,
  invoices,
  told,
  onRefund,
  onDecide,
  onNoticed,
}: {
  organisationId: string;
  invoices: SupportInvoices;
  told: Told | null;
  onRefund: (invoice: SupportInvoice) => void;
  onDecide: (request: SupportRefundRequest, how: Decision) => void;
  onNoticed: () => void;
}) {
  const { t } = useTranslation();
  const [failedOn, setFailedOn] = useState<string | null>(null);

  const download = (invoice: SupportInvoice) => {
    const tab = window.open('', '_blank');
    let over = false;
    const fail = () => {
      over = true;
      window.clearTimeout(bound);
      tab?.close();
      setFailedOn(invoice.id);
    };
    const bound = window.setTimeout(fail, BOUND_MS);
    api.supportInvoicePdf(organisationId, invoice.id).then(
      (url) => {
        if (over) return;
        window.clearTimeout(bound);
        setFailedOn((was) => (was === invoice.id ? null : was));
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

  return (
    <>
      {told != null && <Notice kind={told.kind}>{told.words}</Notice>}
      {invoices.awaitingRefunds.length > 0 && (
        <>
          <h3 className="sb-sub">{t(k('awaiting'))}</h3>
          <ul className="sb-rows">
            {invoices.awaitingRefunds.map((one) => (
              <AskedRow key={one.id} request={one} onDecide={(how) => onDecide(one, how)} />
            ))}
          </ul>
          <h3 className="sb-sub">{t(k('payments'))}</h3>
        </>
      )}
      {invoices.invoices.length === 0 ? (
        <p className="sb-none">{t('support.billing.none.invoices')}</p>
      ) : (
        <ul className="sb-rows">
          {invoices.invoices.map((invoice) => (
            <PaymentRow
              key={invoice.id}
              invoice={invoice}
              timeZone={invoices.timeZone}
              failed={failedOn === invoice.id}
              onRefund={() => onRefund(invoice)}
              onDownload={() => download(invoice)}
            >
              {invoice.notice != null && (
                <NoticeEvidence
                  organisationId={organisationId}
                  invoice={invoice}
                  notice={invoice.notice}
                  onSaved={onNoticed}
                />
              )}
            </PaymentRow>
          ))}
        </ul>
      )}
    </>
  );
}

function PaymentRow({
  invoice,
  timeZone,
  failed,
  onRefund,
  onDownload,
  children,
}: {
  invoice: SupportInvoice;
  timeZone: string;
  failed: boolean;
  onRefund: () => void;
  onDownload: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const look = lookOf(invoice);
  const glyph = LOOK_GLYPHS[look];
  const currency = invoice.total.currency;
  const number = invoice.number;
  const name =
    look === 'cancelled'
      ? t('planAndBilling.taxInvoices.statuses.cancelled')
      : t(`support.billing.invoice.${look}`);
  const shown =
    look === 'partly'
      ? money(invoice.refunded, currency, locale)
      : (look === 'requested' || look === 'awaiting' || look === 'declined' || look === 'unmade') &&
          invoice.refund != null
        ? money(invoice.refund.amount, currency, locale)
        : null;

  return (
    <li className="sb-row sr-payment">
      <span className="sb-ref">{number}</span>
      <span className="sb-when">{supportDay(invoice.issuedAt, locale, timeZone)}</span>
      <span className="ct-amount">{money(invoice.total.amount, currency, locale)}</span>
      <span className="sr-status">
        <span className={`sr-look is-${look}`}>
          {glyph == null ? (
            <span className="ct-ring is-in-glyph-slot" aria-hidden="true" />
          ) : (
            <Glyph name={glyph} size={15} weight={2.6} />
          )}
          {shown == null ? name : t(k('statusAmount'), { status: name, amount: shown })}
        </span>
        {invoice.refund != null && invoice.refunded > 0 && (
          <span className="sr-before">
            {t(k('before'), { amount: money(invoice.refunded, currency, locale) })}
          </span>
        )}
      </span>
      <span className="sr-acts">
        {canRefund(invoice) && (
          <button
            type="button"
            className="desk-text"
            aria-label={t(k('refundName'), { number })}
            onClick={onRefund}
          >
            {t(k('refund'))}
          </button>
        )}
        <button
          type="button"
          className="desk-text sb-download"
          aria-label={t('support.billing.invoice.downloadName', { number })}
          onClick={onDownload}
        >
          <Glyph name="download" size={15} weight={2.2} />
          {t('support.billing.invoice.download')}
        </button>
      </span>
      {failed && (
        <p className="sb-download-failed" role="alert">
          {t('planAndBilling.taxInvoices.downloadFailed')}
        </p>
      )}
      {children}
    </li>
  );
}

function AskedRow({
  request,
  onDecide,
}: {
  request: SupportRefundRequest;
  onDecide: (how: Decision) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const what = requestName(request, locale, t);

  return (
    <li className="sb-row sc-asked">
      <span className="ct-strong sc-what">{what}</span>
      <span className="sc-acts">
        {request.mine ? (
          <button
            type="button"
            className="desk-text"
            aria-label={t(k('withdrawName'), { what })}
            onClick={() => onDecide('withdraw')}
          >
            {t(k('withdraw'))}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="desk-text"
              aria-label={t(k('declineName'), { what })}
              onClick={() => onDecide('decline')}
            >
              {t(k('decline'))}
            </button>
            <button
              type="button"
              className="desk-text"
              aria-label={t(k('approveName'), { what })}
              onClick={() => onDecide('approve')}
            >
              {t(k('approve'))}
            </button>
          </>
        )}
      </span>
      {request.usdCents != null && request.rateDay != null && (
        <span className="sc-line sc-who">
          {t(k('inUsd'), {
            usd: usdWords(request.usdCents, locale, false),
            day: supportDay(request.rateDay, locale, 'UTC'),
          })}
        </span>
      )}
      <span className="sc-line sc-who">{askedBy(request, locale, t)}</span>
      {request.mine && <span className="sc-line sc-who">{t(k('yours'))}</span>}
    </li>
  );
}

function RefundDialog({
  organisationId,
  invoices,
  invoice,
  onDismiss,
  onDone,
}: {
  organisationId: string;
  invoices: SupportInvoices;
  invoice: SupportInvoice;
  onDismiss: () => void;
  onDone: (answer: SupportRefunded) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const currency = invoice.total.currency;
  const left = leftOf(invoice);
  const [form, setForm] = useState<RefundForm>(BLANK);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [pressed, setPressed] = useState(false);
  const [errors, setErrors] = useState<RefundErrors>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [focusFirst, setFocusFirst] = useState(0);
  const first = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusFirst === 0) return;
    document
      .querySelector<HTMLElement>(
        '.desk-dialog [aria-invalid="true"], .desk-dialog .sx-pick.is-wrong input',
      )
      ?.focus();
  }, [focusFirst]);

  const change = (next: RefundForm) => {
    setForm(next);
    setKey(crypto.randomUUID());
    setRefused(null);
    if (!pressed) return;
    const now = checkRefund(next, invoice, locale, t);
    setErrors((shown) => {
      const kept: RefundErrors = {};
      for (const key of Object.keys(now) as (keyof RefundErrors)[]) {
        const said = now[key];
        if (shown[key] != null && said != null) kept[key] = said;
      }

      return kept;
    });
  };

  const save = () => {
    if (sending) return;
    const found = checkRefund(form, invoice, locale, t);
    setPressed(true);
    setErrors(found);
    setRefused(null);
    if (Object.keys(found).length > 0) {
      setFocusFirst((n) => n + 1);
      return;
    }
    setSending(true);
    api
      .supportRefund(
        organisationId,
        invoice.id,
        {
          how: form.how,
          amount: form.how === 'part' ? amountSent(form.amount, invoice, locale) : '',
          reason: form.reason.trim(),
          ...(invoice.cancellationId == null
            ? {}
            : { cancellationId: form.whatFor === 'case' ? invoice.cancellationId : null }),
        },
        key,
      )
      .then(onDone, (error: unknown) => {
        setSending(false);
        const paddle = paddleOf(error);
        if (paddle != null) {
          setRefused(t(k('refused'), { reason: paddle }));
          return;
        }
        if (inFlight(error)) {
          setRefused(t(k('inFlight'), { number: invoice.number }));
          return;
        }
        if (error instanceof ApiError && error.status === 422) {
          const said = error.fieldErrors();
          // A cancellation recorded, or closed, since the page was read: the dialog cannot ask about it.
          if (said.what != null && invoice.cancellationId == null) {
            setRefused(`${said.what} ${t(k('reload'))}`);
            return;
          }
          setErrors({
            ...(said.what == null ? {} : { whatFor: said.what }),
            ...(said.amount == null ? {} : { amount: said.amount }),
            ...(said.reason == null ? {} : { reason: said.reason }),
          });
          setFocusFirst((n) => n + 1);
          return;
        }
        setRefused(
          unanswered(error)
            ? `${t(k('soirelySilent'))} ${t(k('reload'))}`
            : t('support.billing.credits.failed'),
        );
      });
  };

  const upTo = upToOf(invoices, currency);
  const above = invoices.refundApprovalAboveUsd;
  const approvalHelp =
    upTo == null
      ? above == null
        ? t(k('approvalHelpAlways'))
        : t(k('approvalHelpNoRate'), { currency, usd: usdWords(above, locale, true) })
      : currency === 'USD' || above == null || invoices.refundRateDay == null
        ? t(k('approvalHelp'), { upTo: money(upTo, currency, locale) })
        : t(k('approvalHelpRate'), {
            upTo: money(upTo, currency, locale),
            usd: usdWords(above, locale, true),
            day: supportDay(invoices.refundRateDay, locale, 'UTC'),
          });

  return (
    <Dialog
      title={t(k('title'), { number: invoice.number })}
      verb={t(k('verb'))}
      locked={sending}
      first={form.how === 'part' ? first : reasonRef}
      onDismiss={() => {
        if (!sending) onDismiss();
      }}
      onConfirm={save}
    >
      {refused != null && <AskAlert>{refused}</AskAlert>}
      <dl className="ct-facts sc-facts">
        <div className="ct-fact">
          <dt>{t(k('paid'))}</dt>
          <dd>{supportDay(invoice.issuedAt, locale, invoices.timeZone)}</dd>
        </div>
        <div className="ct-fact">
          <dt>{t(k('taken'))}</dt>
          <dd className="sc-figure">{money(invoice.total.amount, currency, locale)}</dd>
        </div>
        <div className="ct-fact">
          <dt>{t(k('refunded'))}</dt>
          <dd className="sc-figure">{money(invoice.refunded, currency, locale)}</dd>
        </div>
        <div className="ct-fact">
          <dt>{t(k('left'))}</dt>
          <dd className="sc-figure ct-strong">{money(left, currency, locale)}</dd>
        </div>
      </dl>
      {invoice.cancellationId != null && (
        <Picked
          legend={t(k('whatFor'))}
          choices={[
            { id: 'case', name: t(k('whatCase')), line: t(k('whatCaseLine')) },
            { id: 'other', name: t(k('whatOther')), line: t(k('whatOtherLine')) },
          ]}
          picked={form.whatFor}
          error={errors.whatFor}
          onPick={(id) => change({ ...form, whatFor: id === 'case' ? 'case' : 'other' })}
        />
      )}
      <Choices
        legend={t(k('how'))}
        choices={[
          {
            id: 'full',
            name: t(k('full')),
            line: t(k(invoice.refunded === 0 ? 'fullWhole' : 'fullLeft'), {
              remaining: money(left, currency, locale),
            }),
          },
          { id: 'part', name: t(k('part')), line: t(k('partLine')) },
        ]}
        picked={form.how}
        onPick={(how) => change({ ...form, how: how === 'part' ? 'part' : 'full' })}
      />
      {form.how === 'part' && (
        <Field
          label={t(k('amount'), {
            currency: CURRENCY_NAMES.includes(currency) ? t(k(`currency.${currency}`)) : currency,
          })}
          value={form.amount}
          inputRef={first}
          onChange={(amount) => change({ ...form, amount })}
          help={t(k('amountHelp'), { remaining: money(left, currency, locale) })}
          error={errors.amount ?? null}
        />
      )}
      <Field
        label={t(k('reason'))}
        value={form.reason}
        inputRef={reasonRef}
        onChange={(reason) => change({ ...form, reason })}
        help={t(k('reasonHelp'))}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{approvalHelp}</p>
      <p className="desk-help">{t(k('paddleHelp'))}</p>
    </Dialog>
  );
}

const BUSY = { approve: 'approving', decline: 'declining', withdraw: 'withdrawing' } as const;

function DecideAsk({
  organisationId,
  deciding,
  onRefused,
  onKeep,
  onDone,
}: {
  organisationId: string;
  deciding: Deciding;
  onRefused: (words: string) => void;
  onKeep: () => void;
  onDone: (answer: SupportRefunded) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { request, how, refused } = deciding;
  const needsReason = how === 'decline';
  const amount = money(request.amount, request.currency, locale);

  const go = () => {
    if (sending) return;
    setPressed(true);
    setFailed(null);
    if (needsReason && reason.trim() === '') {
      setError(t(k('reasonBlank')));
      input.current?.focus();
      return;
    }
    setSending(true);
    const sent =
      how === 'approve'
        ? api.supportApproveRefund(organisationId, request.id)
        : how === 'decline'
          ? api.supportDeclineRefund(organisationId, request.id, reason.trim())
          : api.supportWithdrawRefund(organisationId, request.id);
    sent.then(onDone, (problem: unknown) => {
      setSending(false);
      const paddle = paddleOf(problem);
      if (paddle != null) {
        onRefused(t(k('approveRefused'), { reason: paddle }));
        return;
      }
      if (problem instanceof ApiError && problem.status === 422) {
        setError(problem.fieldErrors().reason ?? t(k('reasonBlank')));
        input.current?.focus();
        return;
      }
      if (how === 'approve' && unanswered(problem)) {
        setFailed(`${t(k('soirelySilentApprove'))} ${t(k('reload'))}`);
        return;
      }
      if (how === 'decline' && approvedMeanwhile(problem)) {
        setFailed(`${t(k('declineApproved'))} ${t(k('reload'))}`);
        return;
      }
      setFailed(t('support.billing.credits.failed'));
    });
  };

  const line =
    how === 'approve'
      ? t(k('approveLine'), { number: request.number })
      : t(k(how === 'decline' ? 'declineLine' : 'withdrawLine'));
  const refusal = refused ?? failed ?? undefined;

  return (
    <Ask
      title={t(k(`${how}Title`), { amount })}
      line={line}
      keep={t('support.billing.credits.keepWaiting')}
      go={t(k(`${how}Go`))}
      red={false}
      busy={sending ? t(`support.billing.credits.${BUSY[how]}`) : undefined}
      failed={refusal}
      keepFirst
      first={needsReason ? input : undefined}
      onKeep={onKeep}
      onGo={go}
    >
      <p className="sc-ask-what">{requestName(request, locale, t)}</p>
      <p className="sc-ask-who">{askedBy(request, locale, t)}</p>
      {needsReason && (
        <Field
          label={t(k('reason'))}
          value={reason}
          inputRef={input}
          onChange={(next) => {
            setReason(next);
            if (pressed) setError(next.trim() === '' ? t(k('reasonBlank')) : null);
          }}
          help={t(k('reasonHelp'))}
          error={error}
        />
      )}
    </Ask>
  );
}
