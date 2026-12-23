import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph, type GlyphName } from '../components/Glyph.tsx';
import { Notice } from '../components/Notice.tsx';
import { Ask, AskAlert, Choices, Dialog, Field } from '../components/SettingsParts.tsx';
import type { SupportBilling as Billing } from './supportBilling.ts';
import { NONE_YET, day } from './supportBilling.ts';
import { AGENT, NOW, atLine } from './supportCredits.ts';
import {
  BLANK_REFUND,
  type Look,
  type Payment,
  type RefundAsked,
  type RefundErrors,
  type RefundField,
  type RefundForm,
  REFUND_REASONS,
  REFUND_WORDS as W,
  SAMPLE_ECB,
  type SupportRefundState,
  answered,
  askedName,
  atOnceUpTo,
  beforeLine,
  canRefund,
  cash,
  centsOf,
  checkRefund,
  declineApprovedLine,
  formFor,
  inUsdLine,
  leftOf,
  lookOf,
  openingOn,
  paddleSilentNotice,
  refundAuditLine,
  refusalAt,
  sampleRefundAsked,
  soirelySilentLine,
  statusWords,
  waitsForApproval,
} from './supportRefund.ts';
import '../components/SettingsParts.css';
import '../components/desk.css';
import '../components/paymentStatusRing.css';
import './supportCredits.css';
import './supportRefund.css';

interface Told {
  kind: 'done' | 'attention';
  words: string;
  audit: string;
  emailed: boolean;
}

type Deciding = {
  asked: RefundAsked;
  how: 'approve' | 'decline' | 'withdraw';
  refused: string | null;
};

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

/** sc-147456: Payments and invoices on sc-3952's Billing page, with Refund…, its states, and Awaiting approval above USD 100 (SupportRefund.dc.html). */
export function PaymentsCard({
  billing,
  start,
  payments,
  askedFirst,
  fallback,
  caseOn,
  renderBelow,
  onPayments,
  onDownload,
}: {
  billing: Billing;
  start: SupportRefundState | null;
  payments: readonly Payment[];
  askedFirst: readonly RefundAsked[];
  fallback: ReactNode;
  /** The open sc-202823 case a refund of this payment could be for. */
  caseOn: (payment: Payment) => string | null;
  /** What a payment's row carries under it, as sc-202823's notice evidence does. */
  renderBelow: (payment: Payment) => ReactNode;
  onPayments: (next: (now: readonly Payment[]) => readonly Payment[]) => void;
  onDownload: (number: string) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const [asked, setAsked] = useState(askedFirst);
  const [acting, setActing] = useState<string | null>(() => openingOn(start));
  const [sample, setSample] = useState(start);
  const [answering, setAnswering] = useState(start);
  const [deciding, setDeciding] = useState<Deciding | null>(() => {
    const first = asked[0];
    if (first == null) return null;
    if (start === 'refundApproveSoirelySilent')
      return { asked: first, how: 'approve', refused: soirelySilentLine(true) };
    if (start !== 'refundApproveRefused') return null;

    return { asked: first, how: 'approve', refused: refusalAt(start, 'approving', first.number) };
  });
  const [told, setTold] = useState<Told | null>(() => {
    const october = { currency: 'USD' as const, number: '2026-10-0291' };
    if (start === 'refundPaddleSilent')
      return {
        kind: 'attention',
        words: paddleSilentNotice(cash(6000, 'USD'), october.number),
        audit: refundAuditLine('asked', { ...october, cents: 6000 }, REFUND_REASONS.part),
        emailed: false,
      };
    if (start === 'refundApprovePaddleSilent')
      return {
        kind: 'attention',
        words: paddleSilentNotice(cash(24_900, 'USD'), october.number),
        audit: refundAuditLine('approved', { ...october, cents: 24_900 }, REFUND_REASONS.big),
        emailed: false,
      };
    if (start === 'refundRequested')
      return {
        kind: 'done',
        words: W.asked(cash(6000, 'USD'), '2026-10-0291'),
        audit: refundAuditLine(
          'asked',
          { cents: 6000, currency: 'USD', number: '2026-10-0291' },
          'Charged twice when the card was updated on 14 Oct, ticket 4262',
        ),
        emailed: false,
      };

    return null;
  });
  const upTo = cash(atOnceUpTo(billing.currency, SAMPLE_ECB), billing.currency);
  const requested = payments.find((one) => one.open?.look === 'requested') ?? null;
  const paying = payments.find((one) => one.invoice.id === acting) ?? null;

  useEffect(() => {
    const here = card.current;
    if (start == null || here == null || !('scrollIntoView' in here)) return;
    here.scrollIntoView({ block: 'start' });
  }, [start]);

  const change = (id: string, next: (one: Payment) => Payment) =>
    onPayments((now) => now.map((one) => (one.invoice.id === id ? next(one) : one)));

  const kept = (payment: Payment) => {
    setActing(null);
    setSample(null);
    if (payment.invoice.id === openingOn(answering)) setAnswering(null);
  };

  const send = (
    payment: Payment,
    cents: number,
    reason: string,
    forCase: string | null,
  ): string | null => {
    const what = { cents, currency: payment.currency, number: payment.invoice.number };
    const here = payment.invoice.id === openingOn(answering) ? answering : null;
    const askedBefore = sample === here && cents === 6000 && reason === REFUND_REASONS.part;
    if (here === 'refundSoirelySilent' && !askedBefore) return W.inFlight(what.number);
    const conflict = refusalAt(here, 'saving', what.number);
    if (conflict != null) return conflict;
    if (waitsForApproval(cents, payment.currency, SAMPLE_ECB)) {
      kept(payment);
      change(payment.invoice.id, (one) => ({ ...one, open: { look: 'awaiting', cents, forCase } }));
      setAsked((now) => [
        {
          id: `r${String(now.length + 10)}`,
          invoiceId: payment.invoice.id,
          agent: AGENT,
          reason,
          at: NOW,
          ...what,
        },
        ...now,
      ]);
      setTold({
        kind: 'done',
        words: W.saved(cash(cents, payment.currency), upTo),
        audit: refundAuditLine('waits', what, reason),
        emailed: true,
      });
      return null;
    }
    const refused = refusalAt(here, 'asking', what.number);
    if (refused != null) return refused;
    kept(payment);
    change(payment.invoice.id, (one) => ({ ...one, open: { look: 'requested', cents, forCase } }));
    setTold({
      kind: 'done',
      words: W.asked(cash(cents, payment.currency), payment.invoice.number),
      audit: refundAuditLine('asked', what, reason),
      emailed: false,
    });
    return null;
  };

  const decide = (reason: string) => {
    if (deciding == null) return;
    const { asked: one, how } = deciding;
    if (
      how === 'decline' &&
      start === 'refundApproveSoirelySilent' &&
      one.id === sampleRefundAsked(start)[0]?.id
    ) {
      setDeciding({ ...deciding, refused: declineApprovedLine() });
      return;
    }
    if (how === 'approve') {
      const refused = refusalAt(start, 'approving', one.number);
      if (refused != null) {
        setDeciding({ ...deciding, refused });
        return;
      }
    }
    setAsked((now) => now.filter((each) => each.id !== one.id));
    setDeciding(null);
    if (how === 'approve') {
      change(one.invoiceId, (pay) => ({
        ...pay,
        open: { ...pay.open, look: 'requested', cents: one.cents },
      }));
      setTold({
        kind: 'done',
        words: W.approved(cash(one.cents, one.currency), one.number),
        audit: refundAuditLine('approved', one, one.reason),
        emailed: false,
      });
      return;
    }
    change(one.invoiceId, (pay) => ({ ...pay, open: null }));
    setTold({
      kind: 'done',
      words: how === 'decline' ? W.declined : W.withdrawn,
      audit:
        how === 'decline'
          ? refundAuditLine('declined', one, one.reason, reason)
          : refundAuditLine('withdrawn', one, one.reason),
      emailed: false,
    });
  };

  const webhook = (payment: Payment, confirms: boolean) => {
    change(payment.invoice.id, (one) => answered(one, confirms ? 'refunded' : 'declined'));
    setTold(null);
  };

  const settle = (payment: Payment, made: boolean) => {
    const cents = payment.open?.cents ?? 0;
    change(payment.invoice.id, (one) =>
      made
        ? answered(one, 'refunded')
        : { ...one, open: { look: 'unmade', cents, forCase: one.open?.forCase ?? null } },
    );
    setTold(null);
  };

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-invoices">
      <div className="sb-head">
        <h2 id="sb-invoices" className="sb-title">
          Payments and invoices
        </h2>
      </div>
      {fallback ?? (
        <>
          {told != null && <Notice kind={told.kind}>{told.words}</Notice>}
          {asked.length > 0 && (
            <>
              <h3 className="sb-sub">{W.awaiting}</h3>
              <ul className="sb-rows">
                {asked.map((one) => (
                  <AskedRow
                    key={one.id}
                    asked={one}
                    onDecide={(how) => setDeciding({ asked: one, how, refused: null })}
                  />
                ))}
              </ul>
              <h3 className="sb-sub">{W.payments}</h3>
            </>
          )}
          {payments.length === 0 ? (
            <p className="sb-none">{NONE_YET.invoices}</p>
          ) : (
            <ul className="sb-rows">
              {payments.map((payment) => (
                <PaymentRow
                  key={payment.invoice.id}
                  payment={payment}
                  below={renderBelow(payment)}
                  onRefund={() => setActing(payment.invoice.id)}
                  onDownload={() => onDownload(payment.invoice.number)}
                />
              ))}
            </ul>
          )}
          {requested?.open?.unheard === true && (
            <div className="bl-demo-only sr-webhook">
              <p>{W.settleStandIn(requested.invoice.number)}</p>
              <div className="sr-webhook-acts">
                <button type="button" className="desk-text" onClick={() => settle(requested, true)}>
                  {W.settleMade}
                </button>
                <button
                  type="button"
                  className="desk-text"
                  onClick={() => settle(requested, false)}
                >
                  {W.settleNone}
                </button>
              </div>
            </div>
          )}
          {requested != null && requested.open?.unheard !== true && (
            <div className="bl-demo-only sr-webhook">
              <p>{W.webhookStandIn(requested.invoice.number)}</p>
              <div className="sr-webhook-acts">
                <button
                  type="button"
                  className="desk-text"
                  onClick={() => webhook(requested, true)}
                >
                  {W.webhookConfirm}
                </button>
                <button
                  type="button"
                  className="desk-text"
                  onClick={() => webhook(requested, false)}
                >
                  {W.webhookDecline}
                </button>
              </div>
            </div>
          )}
          {told != null && (
            <div className="bl-demo-only">
              {told.emailed && <p>{W.emailedStandIn}</p>}
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
            </div>
          )}
        </>
      )}
      {paying != null && (
        <RefundDialog
          payment={paying}
          start={paying.invoice.id === openingOn(sample) ? sample : null}
          upTo={upTo}
          caseId={caseOn(paying)}
          onDismiss={() => {
            setActing(null);
            setSample(null);
          }}
          onSend={(cents, reason, forCase) => send(paying, cents, reason, forCase)}
        />
      )}
      {deciding != null && (
        <DecideAsk deciding={deciding} onKeep={() => setDeciding(null)} onGo={decide} />
      )}
    </section>
  );
}

function PaymentRow({
  payment,
  below,
  onRefund,
  onDownload,
}: {
  payment: Payment;
  below: ReactNode;
  onRefund: () => void;
  onDownload: () => void;
}) {
  const { t } = useTranslation();
  const look = lookOf(payment);
  const glyph = LOOK_GLYPHS[look];
  const before = beforeLine(payment);
  const number = payment.invoice.number;

  return (
    <li className="sb-row sr-payment">
      <span className="sb-ref">{number}</span>
      <span className="sb-when">{day(payment.invoice.issued)}</span>
      <span className="ct-amount">{cash(payment.taken, payment.currency)}</span>
      <span className="sr-status">
        <span className={`sr-look is-${look}`}>
          {glyph == null ? (
            <span className="ct-ring is-in-glyph-slot" aria-hidden="true" />
          ) : (
            <Glyph name={glyph} size={15} weight={2.6} />
          )}
          {statusWords(payment, t)}
        </span>
        {before != null && <span className="sr-before">{before}</span>}
      </span>
      <span className="sr-acts">
        {canRefund(payment) && (
          <button
            type="button"
            className="desk-text"
            aria-label={W.refundName(number)}
            onClick={onRefund}
          >
            {W.refund}
          </button>
        )}
        <button
          type="button"
          className="desk-text sb-download"
          aria-label={`Download invoice ${number}`}
          onClick={onDownload}
        >
          <Glyph name="download" size={15} weight={2.2} />
          Download
        </button>
      </span>
      {below}
    </li>
  );
}

function AskedRow({
  asked,
  onDecide,
}: {
  asked: RefundAsked;
  onDecide: (how: Deciding['how']) => void;
}) {
  const what = askedName(asked);
  const mine = asked.agent === AGENT;
  const usd = inUsdLine(asked.cents, asked.currency, SAMPLE_ECB);

  return (
    <li className="sb-row sc-asked">
      <span className="ct-strong sc-what">{what}</span>
      <span className="sc-acts">
        {mine ? (
          <button
            type="button"
            className="desk-text"
            aria-label={W.withdrawName(what)}
            onClick={() => onDecide('withdraw')}
          >
            {W.withdraw}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="desk-text"
              aria-label={W.declineName(what)}
              onClick={() => onDecide('decline')}
            >
              {W.decline}
            </button>
            <button
              type="button"
              className="desk-text"
              aria-label={W.approveName(what)}
              onClick={() => onDecide('approve')}
            >
              {W.approve}
            </button>
          </>
        )}
      </span>
      {usd != null && <span className="sc-line sc-who">{usd}</span>}
      <span className="sc-line sc-who">
        {W.askedBy(asked.agent, atLine(asked.at), asked.reason)}
      </span>
      {mine && <span className="sc-line sc-who">{W.yours}</span>}
    </li>
  );
}

const SHOWN_AT_START: readonly (SupportRefundState | null)[] = ['refundInvalid'];

function RefundDialog({
  payment,
  start,
  upTo,
  caseId,
  onDismiss,
  onSend,
}: {
  payment: Payment;
  start: SupportRefundState | null;
  upTo: string;
  caseId: string | null;
  onDismiss: () => void;
  onSend: (cents: number, reason: string, forCase: string | null) => string | null;
}) {
  const whatError = useId();
  const left = leftOf(payment);
  const currency = payment.currency;
  const [form, setForm] = useState<RefundForm>(start == null ? BLANK_REFUND : formFor(start));
  const [pressed, setPressed] = useState(SHOWN_AT_START.includes(start));
  const [errors, setErrors] = useState<RefundErrors>(() =>
    start != null && SHOWN_AT_START.includes(start)
      ? checkRefund(formFor(start), left, currency)
      : {},
  );
  const [refused, setRefused] = useState<string | null>(() =>
    start === 'refundRefused'
      ? refusalAt(start, 'asking', payment.invoice.number)
      : start === 'refundSoirelySilent'
        ? soirelySilentLine(false)
        : null,
  );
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
    setRefused(null);
    if (!pressed) return;
    const now = checkRefund(next, left, currency, caseId != null);
    setErrors((shown) => {
      const kept: RefundErrors = {};
      for (const key of Object.keys(now) as RefundField[]) {
        const said = now[key];
        if (shown[key] != null && said != null) kept[key] = said;
      }

      return kept;
    });
  };

  const save = () => {
    const found = checkRefund(form, left, currency, caseId != null);
    setPressed(true);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFocusFirst((n) => n + 1);
      return;
    }
    setRefused(
      onSend(centsOf(form, left), form.reason.trim(), form.what === 'case' ? caseId : null),
    );
  };

  const whole = payment.refunded === 0;
  const rate = currency === 'USD' ? null : `at the ECB rate of ${day(SAMPLE_ECB.day)}`;

  return (
    <Dialog
      title={W.title(payment.invoice.number)}
      verb={W.verb}
      first={form.how === 'part' ? first : reasonRef}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      {refused != null && <AskAlert>{refused}</AskAlert>}
      <dl className="ct-facts sc-facts">
        <div className="ct-fact">
          <dt>{W.paid}</dt>
          <dd>{day(payment.invoice.issued)}</dd>
        </div>
        <div className="ct-fact">
          <dt>{W.taken}</dt>
          <dd className="sc-figure">{cash(payment.taken, currency)}</dd>
        </div>
        <div className="ct-fact">
          <dt>{W.refunded}</dt>
          <dd className="sc-figure">{cash(payment.refunded, currency)}</dd>
        </div>
        <div className="ct-fact">
          <dt>{W.left}</dt>
          <dd className="sc-figure ct-strong">{cash(left, currency)}</dd>
        </div>
      </dl>
      {caseId != null && (
        <div
          role="group"
          aria-describedby={errors.what == null ? undefined : whatError}
          className={errors.what == null ? 'sx-pick' : 'sx-pick is-wrong'}
        >
          <Choices
            legend={W.what}
            choices={[
              { id: 'case', name: W.whatCase, line: W.whatCaseLine },
              { id: 'other', name: W.whatOther, line: W.whatOtherLine },
            ]}
            picked={form.what ?? ''}
            onPick={(what) => change({ ...form, what: what === 'case' ? 'case' : 'other' })}
          />
          {errors.what != null && (
            <p id={whatError} className="desk-error">
              <Glyph name="alert" size={15} weight={2.2} />
              {errors.what}
            </p>
          )}
        </div>
      )}
      <Choices
        legend={W.how}
        choices={[
          { id: 'full', name: W.full, line: W.fullLine(cash(left, currency), whole) },
          { id: 'part', name: W.part, line: W.partLine },
        ]}
        picked={form.how}
        onPick={(how) => change({ ...form, how: how === 'part' ? 'part' : 'full' })}
      />
      {form.how === 'part' && (
        <Field
          label={W.amount(currency)}
          value={form.amount}
          inputRef={first}
          onChange={(amount) => change({ ...form, amount })}
          help={W.amountHelp(cash(left, currency))}
          error={errors.amount ?? null}
        />
      )}
      <Field
        label={W.reason}
        value={form.reason}
        inputRef={reasonRef}
        onChange={(reason) => change({ ...form, reason })}
        help={W.reasonHelp}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{W.approvalHelp(upTo, rate)}</p>
      <p className="desk-help">{W.paddleHelp}</p>
    </Dialog>
  );
}

function DecideAsk({
  deciding,
  onKeep,
  onGo,
}: {
  deciding: Deciding;
  onKeep: () => void;
  onGo: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { asked, how, refused } = deciding;
  const needsReason = how === 'decline';
  const amount = cash(asked.cents, asked.currency);

  const go = () => {
    setPressed(true);
    if (needsReason && reason.trim() === '') {
      setError('Enter the reason.');
      input.current?.focus();
      return;
    }
    onGo(reason.trim());
  };

  return (
    <Ask
      title={
        how === 'approve'
          ? W.approveTitle(amount)
          : how === 'decline'
            ? W.declineTitle(amount)
            : W.withdrawTitle(amount)
      }
      line={
        how === 'approve'
          ? W.approveLine(asked.number)
          : how === 'decline'
            ? W.declineLine
            : W.withdrawLine
      }
      keep={W.keepWaiting}
      go={how === 'approve' ? W.approveGo : how === 'decline' ? W.declineGo : W.withdrawGo}
      red={false}
      failed={refused ?? undefined}
      keepFirst
      first={needsReason ? input : undefined}
      onKeep={onKeep}
      onGo={go}
    >
      <p className="sc-ask-what">{askedName(asked)}</p>
      <p className="sc-ask-who">{W.askedBy(asked.agent, atLine(asked.at), asked.reason)}</p>
      {needsReason && (
        <Field
          label={W.reason}
          value={reason}
          inputRef={input}
          onChange={(next) => {
            setReason(next);
            if (pressed) setError(next.trim() === '' ? 'Enter the reason.' : null);
          }}
          help={W.reasonHelp}
          error={error}
        />
      )}
    </Ask>
  );
}
