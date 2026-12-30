import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '../components/EventFormParts.tsx';
import { Glyph, type GlyphName } from '../components/Glyph.tsx';
import { AskAlert, Choices, Dialog, Field } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import type { SupportBilling as Billing } from './supportBilling.ts';
import { day } from './supportBilling.ts';
import {
  type Acknowledged,
  type Asking,
  BLANK_NEW,
  CANCELLATION_WORDS as W,
  CHANNELS,
  CLOSINGS,
  type Cancellation,
  type Channel,
  type Closing,
  type Coverage,
  DIDS,
  type Did,
  type Errors,
  type Evidence,
  type Form,
  type Message,
  NOTICES,
  NOT_IN_LIST,
  NOT_LISTED,
  type NoticeKind,
  ORIGIN_NAMES,
  type Purchase,
  SEPARATE,
  type SupportCancellationState,
  UNSURE,
  type Unmatched,
  ZONES,
  acknowledgedWords,
  askedAt,
  caseAudit,
  caseOn,
  casePayments,
  caseToJoin,
  centsIn,
  checkAcknowledged,
  checkClose,
  checkCorrection,
  checkFollowUp,
  checkHandoff,
  checkKept,
  checkMatch,
  checkNew,
  checkNotice,
  checkProof,
  checkPurchase,
  checkReopen,
  checkSentOn,
  closedAs,
  closingName,
  closureDetails,
  closureWords,
  correctionsFor,
  correctsWords,
  dueBack,
  dueFor,
  effectiveOn,
  endedAt,
  evidenceName,
  evidenceWords,
  handoffWords,
  heldAs,
  holderOf,
  isCovered,
  isDueInFull,
  isFirstOn,
  isMoved,
  isSuperseded,
  keptNow,
  keptWords,
  laterCharges,
  matchable,
  matched,
  messageFrom,
  messageWords,
  messagesOn,
  movedBy,
  movesCase,
  nameIn,
  needsDay,
  legalHelp,
  needsLegal,
  noWindowWords,
  noticeFormAt,
  numberOf,
  openingAt,
  opensAgain,
  outstanding,
  paymentsFor,
  planWords,
  purchaseBeforeWords,
  purchaseWords,
  readFor,
  readsAs,
  relinked,
  refundsFor,
  reopen,
  reopeningWords,
  sameSent,
  sentBeforeWords,
  sentFrom,
  sentWords,
  shareAllowed,
  startsAtNotice,
  unmatchedOn,
  utc,
  withCorrectedPurchase,
  withMessage,
  withSent,
} from './supportCancellation.ts';
import { AGENT, NOW, atLine } from './supportCredits.ts';
import { type Payment, answered, canRefund, cash, leftOf, statusWords } from './supportRefund.ts';
import '../components/desk.css';
import './supportCancellation.css';

interface Told {
  words: string;
  audit: string | null;
}

const SHOWN_NEW: readonly SupportCancellationState[] = [
  'cancelInvalid',
  'cancelUnmatched',
  'cancelNewUnsure',
  'cancelNewSeparateRefused',
  'cancelNewBefore',
];

type ChangePayments = (next: (now: readonly Payment[]) => readonly Payment[]) => void;

/** sc-202823: one case for each immediate cancellation, after Payments and invoices on sc-3952's Billing page. */
export function CancellationsCard({
  billing,
  purchases,
  payments,
  cases,
  evidence,
  coverage,
  start,
  fallback,
  onCases,
  onPayments,
  onEnded,
}: {
  billing: Billing;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  cases: readonly Cancellation[];
  evidence: Readonly<Record<string, readonly Evidence[]>>;
  coverage: Coverage;
  start: SupportCancellationState | null;
  fallback: ReactNode;
  onCases: (next: (now: readonly Cancellation[]) => readonly Cancellation[]) => void;
  onPayments: ChangePayments;
  onEnded: (at: string) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [told, setTold] = useState<Told | null>(null);
  const opening = openingAt(start);
  const [asking, setAsking] = useState<{ what: Asking; id: string | null } | null>(() =>
    opening == null
      ? null
      : { what: opening.what, id: opening.what === 'new' ? null : (cases[0]?.id ?? null) },
  );
  const [unanswered, setUnanswered] = useState(start === 'cancelSaveFailed');
  const [sample, setSample] = useState<Form | null>(opening?.form ?? null);
  const onCase = cases.find((one) => one.id === asking?.id) ?? null;

  useEffect(() => {
    const here = card.current;
    if (start == null || startsAtNotice(start)) return;
    if (here != null && 'scrollIntoView' in here) here.scrollIntoView({ block: 'start' });
  }, [start]);

  const dismiss = () => {
    setAsking(null);
    setSample(null);
  };

  const done = (words: Told) => {
    dismiss();
    setTold(words);
    focusWhenFree(() => notice.current);
  };

  const change = (id: string, next: (one: Cancellation) => Cancellation, words: Told) => {
    onCases((now) => now.map((one) => (one.id === id ? next(one) : one)));
    done(words);
  };

  const numberFor = (one: Cancellation) => numberOf(one.invoiceId, purchases);

  const isOpen = (one: Cancellation, all: readonly Cancellation[], paid: readonly Payment[]) =>
    closedAs(one) == null &&
    outstanding(
      one,
      readFor(one, all, paid, purchases),
      purchases,
      coverage,
      evidence[one.invoiceId] ?? [],
      all,
    ).length > 0;

  const isOpenedBy = (was: Cancellation, next: Cancellation) => {
    const all = cases.map((one) => (one.id === was.id ? next : one));

    return (
      opensAgain(next, purchases, payments, evidence) ||
      (!isOpen(was, cases, payments) && isOpen(next, all, payments))
    );
  };

  const already = (one: Cancellation, found: Message, message: Message, invoiceId: string) => {
    const number = one.invoiceId === invoiceId ? null : numberFor(one);
    const same = sameSent(found.sent, message.sent) || closedAs(one)?.what === 'mistake';
    const isOnCase = casePayments(one, payments, purchases).some(
      (each) => each.invoice.id === invoiceId,
    );

    return [
      same
        ? W.already(number)
        : W.alreadyOther(number, one.sent == null ? W.sentAct : W.sentCorrectAct),
      isOnCase ? null : W.alreadyElsewhere(numberOf(invoiceId, purchases)),
    ]
      .filter((words) => words != null)
      .join(' ');
  };

  const record = (form: Form) => {
    const invoiceId = form['purchase'] ?? '';
    const message = messageFrom(form);
    const { origin } = message;
    const held = caseToJoin(form, message, cases, payments, purchases);
    const found = held == null ? null : heldAs(held, message);
    if (held != null && found != null) {
      done({ words: already(held, found, message, invoiceId), audit: null });
      return;
    }
    if (held != null) {
      const from = numberFor(held);
      const to = numberOf(invoiceId, purchases);
      const isMoving = movesCase(held, message, invoiceId, purchases);
      const isFirst = isFirstOn(held, message);
      const next = isMoving
        ? movedBy(held, message, invoiceId, to, (form['link'] ?? '').trim())
        : withMessage(held, message);
      const first = next.sent == null ? 'not known' : sentWords(next.sent);
      const isOpenAgain = isOpenedBy(held, next);
      const isShut = !isOpenAgain && closedAs(next) != null;
      change(held.id, () => next, {
        words: [
          isMoving
            ? W.moved(from, to, first, isFirst)
            : W.added(held.invoiceId === invoiceId ? null : from, first),
          isOpenAgain ? W.openAgain : null,
          isShut ? W.stillClosed : null,
        ]
          .filter((words) => words != null)
          .join(' '),
        audit: isMoving
          ? caseAudit(
              `Added ${isFirst ? 'the first' : 'a repeat'} message, and corrected the purchase to invoice ${to},`,
              from,
            )
          : caseAudit('Added a repeat message', from),
      });
      return;
    }
    const added: Cancellation = {
      id: `k${String(cases.length + 10)}`,
      invoiceId,
      ...message,
      acknowledged: null,
      ended: null,
      kept: null,
      proof: null,
      separate: form['belongs'] === SEPARATE ? (form['separate'] ?? '').trim() || null : null,
      purchaseBefore: [],
      repeats: [],
      followUps: [],
      closures: [],
    };
    onCases((now) => [added, ...now]);
    done({
      words: W.recorded,
      audit: caseAudit(
        `Recorded a request sent to ${ORIGIN_NAMES[origin]}, ${added.sent == null ? 'sending date not known' : sentWords(added.sent)},`,
        numberFor(added),
      ),
    });
  };

  const correct = (one: Cancellation, form: Form) => {
    const invoiceId = form['purchase'] ?? '';
    const into = caseOn(invoiceId, cases);
    const paid =
      into == null ? payments : payments.map((payment) => relinked(payment, one.id, into.id));
    const next = withCorrectedPurchase(
      cases,
      one,
      invoiceId,
      purchases,
      (form['why'] ?? '').trim(),
      (form['proof'] ?? '').trim(),
    );
    const was = into ?? one;
    const now = next.find((each) => each.id === was.id) ?? was;
    const isOpenAgain = !isOpen(was, cases, payments) && isOpen(now, next, paid);
    const from = numberFor(one);
    const to = numberOf(invoiceId, purchases);
    onPayments(() => paid);
    onCases(() => next);
    done({
      words: `${into == null ? W.purchaseSaved(from, to) : W.purchaseJoined(to)}${isOpenAgain ? ` ${W.openAgain}` : ''}`,
      audit: caseAudit(`Corrected the purchase to invoice ${to}`, from),
    });
  };

  const end = (one: Cancellation) => {
    change(one.id, (now) => endedAt(now, NOW), {
      words: withOpen('Paddle confirmed that the plan has ended.', one),
      audit: `Paddle ended the plan on ${atLine(NOW)}`,
    });
    onEnded(NOW);
  };

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-cancellations">
      <div className="sb-head">
        <h2 id="sb-cancellations" className="sb-title">
          {W.title}
        </h2>
        {fallback == null && purchases.length > 0 && (
          <button
            type="button"
            className="button"
            onClick={() => setAsking({ what: 'new', id: null })}
          >
            {W.record}
          </button>
        )}
      </div>
      {fallback ?? (
        <>
          {told != null && (
            <div ref={notice} className="sw-notice is-done" role="status" tabIndex={-1}>
              <span className="sw-notice-mark" aria-hidden="true">
                <Glyph name="tick" size={15} weight={3} />
              </span>
              <p className="sw-notice-words">{told.words}</p>
            </div>
          )}
          {cases.length === 0 ? (
            <p className="sb-none">{W.none}</p>
          ) : (
            <ul className="sx-cases">
              {cases.map((one) => (
                <Case
                  key={one.id}
                  one={one}
                  subscription={billing.subscriptionRef}
                  purchases={purchases}
                  payments={readFor(one, cases, payments, purchases)}
                  own={paymentsFor(one, cases, payments, purchases)}
                  cases={cases}
                  evidence={evidence[one.invoiceId] ?? []}
                  coverage={coverage}
                  onAsk={(what) => setAsking({ what, id: one.id })}
                  onEnd={() => end(one)}
                />
              ))}
            </ul>
          )}
          {told?.audit != null && (
            <div className="bl-demo-only">
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
            </div>
          )}
        </>
      )}
      {asking?.what === 'new' && (
        <NewDialog
          purchases={purchases}
          payments={payments}
          cases={cases}
          first={sample ?? BLANK_NEW}
          shown={sample != null && start != null && SHOWN_NEW.includes(start)}
          failed={unanswered && sample != null ? W.saveFailed : null}
          onDismiss={dismiss}
          onSave={(form) => {
            setUnanswered(false);
            record(form);
          }}
        />
      )}
      {asking != null && onCase != null && (
        <CaseDialog
          what={asking.what}
          one={onCase}
          purchases={purchases}
          payments={payments}
          own={paymentsFor(onCase, cases, payments, purchases)}
          cases={cases}
          evidence={evidence[onCase.invoiceId] ?? []}
          first={sample ?? {}}
          shown={
            (start === 'cancelCloseInvalid' ||
              start === 'cancelCloseRefused' ||
              start === 'cancelCloseNoNotice' ||
              start === 'cancelCloseNoReview' ||
              start === 'cancelCloseReviewOpen' ||
              start === 'cancelReopenInvalid') &&
            sample != null
          }
          onDismiss={dismiss}
          isOpenedBy={(next) => isOpenedBy(onCase, next)}
          onSave={(next, what) =>
            change(onCase.id, next, {
              words: what,
              audit: caseAudit(what.replace(/\.$/u, ''), numberFor(onCase)),
            })
          }
          onPayments={onPayments}
          onPurchase={(form) => correct(onCase, form)}
        />
      )}
    </section>
  );
}

/** On a case closed as a mistake, what Paddle did opens it again. */
function withOpen(words: string, one: Cancellation): string {
  return closedAs(one)?.what === 'mistake' ? `${words} ${W.openAgain}` : words;
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="ct-fact">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

type Look = 'done' | 'waiting' | 'attention' | 'none';

const LOOK_GLYPHS: Readonly<Record<Look, GlyphName>> = {
  done: 'tick',
  waiting: 'hourglass',
  attention: 'warn',
  none: 'minus',
};

function Step({
  name,
  look,
  words,
  help,
  children,
}: {
  name: string;
  look: Look;
  words: string;
  help?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <li className="sb-row sx-step">
      <span className="ct-strong">{name}</span>
      <span className="sx-said">
        <span className={`sx-look is-${look}`}>
          <Glyph name={LOOK_GLYPHS[look]} size={15} weight={2.6} />
          <span>{words}</span>
        </span>
        {help != null && <span className="sx-help">{help}</span>}
      </span>
      <span className="sx-acts">{children}</span>
    </li>
  );
}

function Act({ words, onClick }: { words: string; onClick: () => void }) {
  return (
    <button type="button" className="desk-text is-wraps" onClick={onClick}>
      {words}
    </button>
  );
}

function Case({
  one,
  subscription,
  purchases,
  payments,
  own,
  cases,
  evidence,
  coverage,
  onAsk,
  onEnd,
}: {
  one: Cancellation;
  subscription: string | null;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  own: readonly Payment[];
  cases: readonly Cancellation[];
  evidence: readonly Evidence[];
  coverage: Coverage;
  onAsk: (what: Asking) => void;
  onEnd: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const purchase = purchases.find((each) => each.invoiceId === one.invoiceId);
  const closed = closedAs(one);
  const past = closed == null ? one.closures : one.closures.slice(1);
  const left =
    closed == null ? outstanding(one, payments, purchases, coverage, evidence, cases) : [];
  const movedTo = isMoved(one) ? cases.find((each) => each.id === closed?.movedTo) : undefined;
  const movedNumber = movedTo == null ? null : numberOf(movedTo.invoiceId, purchases);
  const noDate = movedNumber == null ? W.noneClosed : W.movedDates(movedNumber);
  const bought = payments.find((each) => each.invoice.id === one.invoiceId);
  const effective = effectiveOn(one);
  const { on: due, from: dueFrom } = dueFor(one, cases, payments, purchases);
  const inFull = isDueInFull(one, cases, payments, purchases);
  const later = laterCharges(one, payments, purchases);
  const has = (key: string) => left.some((each) => each.key === key);
  const refunding = left.some((each) => each.key === 'refund' || each.key.startsWith('later-'));
  const { listed, direct } = matchable(one, own, purchases);
  const matching = listed.length + direct.length > 0;
  const open = left.length > 0;
  const redated = messagesOn(one).flatMap((message) =>
    message.sentBefore.map((before) => sentBeforeWords(message, before)),
  );

  const share =
    purchase == null || bought == null
      ? null
      : shareAllowed(one, purchase, bought, coverage, inFull);
  const owed =
    purchase == null || bought == null
      ? 0
      : dueBack(one, purchase, bought, coverage, inFull) - bought.refunded;

  const pending: Look = closed == null ? 'waiting' : 'none';
  const moneyLook = (payment: Payment, key: string): Look => {
    if (closed != null) return 'none';
    if (!has(key)) return 'done';

    const { open: asked } = refundsFor(one, payment);

    return asked?.look === 'requested' || asked?.look === 'awaiting' ? 'waiting' : 'attention';
  };
  const refundHelp = (payment: Payment) => {
    const ids = (payment.answers ?? []).flatMap(({ adjustment, look }) =>
      adjustment == null ? [] : [look === 'declined' ? `${adjustment}, declined` : adjustment],
    );
    const unmatched = unmatchedOn([payment]).map((each) => each.words);
    const said = [
      ids.length === 0 ? null : `${W.adjustment}: ${ids.join('; ')}.`,
      unmatched.length === 0 ? null : `${W.unmatchedRefund}: ${unmatched.join('; ')}.`,
    ].filter((words) => words != null);

    return said.length === 0 ? undefined : said.join(' ');
  };

  return (
    <li className="sx-case">
      <article aria-labelledby={id} className="sx-case-in">
        <div className="sx-top">
          <h3 id={id} className="sx-name">
            {purchase == null ? '' : `${planWords(purchase)} · invoice ${purchase.number}`}
          </h3>
          {closed == null ? (
            <span className={open ? 'sx-look is-waiting' : 'sx-look is-done'}>
              <Glyph name={open ? 'hourglass' : 'tick'} size={15} weight={2.6} />
              {open ? W.open : W.settled}
            </span>
          ) : (
            <span className="sx-look is-none">
              <Glyph name="minus" size={15} weight={2.6} />
              {isMoved(one) ? W.movedLook : W.closed}
            </span>
          )}
        </div>
        {closed != null ? (
          <div className="sx-left">
            <p className="ct-strong">
              {movedNumber == null
                ? W.closedLine(closingName(closed.what))
                : W.movedLine(movedNumber)}
            </p>
            <p className="sx-reads">{closureDetails(closed)}</p>
          </div>
        ) : open ? (
          <div className="sx-left">
            <p className="ct-strong">{W.stillOpen}</p>
            <ul>
              {left.map((each) => (
                <li key={each.key}>{each.words}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="sb-none">{one.sent == null ? W.settledUnknown : W.settledLine}</p>
        )}
        <dl className="ct-facts">
          <Fact name={W.origin}>{ORIGIN_NAMES[one.origin]}</Fact>
          <Fact name={W.firstSent}>
            {sentWords(one.sent)}
            {one.sentProof != null && (
              <span className="sx-help">{`${W.sentShown}: ${one.sentProof}`}</span>
            )}
          </Fact>
          <Fact name={W.effective}>
            {closed != null ? (
              noDate
            ) : effective == null ? (
              W.effectiveUnknown
            ) : (
              <strong>{day(effective)}</strong>
            )}
          </Fact>
          <Fact name={W.due}>
            {closed != null ? (
              noDate
            ) : due == null ? (
              W.effectiveUnknown
            ) : (
              <>
                {day(due)}
                {refunding && (
                  <span className="sx-help">
                    {due < NOW.slice(0, 10) ? `${W.overdue}. ` : ''}
                    {dueFrom == null
                      ? ''
                      : `${W.dueEarlier(numberOf(dueFrom.invoiceId, purchases))}. `}
                    {W.dueLine}
                  </span>
                )}
              </>
            )}
          </Fact>
          <Fact name={W.transaction}>
            <span className="sb-ref">{purchase?.transaction}</span>
          </Fact>
          <Fact name={W.subscription}>
            <span className="sb-ref">{subscription}</span>
          </Fact>
          <Fact name={W.message}>{one.keptAt}</Fact>
          {one.separate != null && <Fact name={W.separateShown}>{one.separate}</Fact>}
          {purchase != null && <Fact name={W.notice}>{readsAs(purchase, evidence)}</Fact>}
        </dl>
        <ul className="sb-rows">
          <Step name={W.got[one.origin]} look="done" words={atLine(one.received)}>
            {(closed == null || closed.what === 'late') && (
              <Act
                words={one.sent == null ? W.sentAct : W.sentCorrectAct}
                onClick={() => onAsk('sent')}
              />
            )}
            {!isMoved(one) && purchases.length > 1 && (
              <Act words={W.purchaseAct} onClick={() => onAsk('purchase')} />
            )}
          </Step>
          <Step
            name={W.handoff}
            look={
              one.handoff.kind === 'failed'
                ? closed == null
                  ? 'attention'
                  : 'none'
                : one.handoff.kind === 'waiting'
                  ? pending
                  : one.handoff.kind === 'direct'
                    ? 'none'
                    : 'done'
            }
            words={handoffWords(one.handoff)}
          >
            {has('handoff') && <Act words={W.handoffAct} onClick={() => onAsk('handoff')} />}
          </Step>
          <Step
            name={W.acknowledged}
            look={one.acknowledged == null ? pending : has('acknowledged') ? 'attention' : 'done'}
            words={
              one.acknowledged == null ? W.acknowledgedNot : acknowledgedWords(one.acknowledged)
            }
            help={W.acknowledgedHelp}
          >
            {has('acknowledged') && (
              <Act words={W.acknowledgedAct} onClick={() => onAsk('acknowledged')} />
            )}
          </Step>
          <Step
            name={W.ended}
            look={one.ended == null ? pending : 'done'}
            words={one.ended == null ? W.endedNot : atLine(one.ended)}
          />
          {bought != null && (
            <Step
              name={W.refund}
              look={moneyLook(bought, 'refund')}
              words={
                has('refund')
                  ? `${statusWords(refundsFor(one, bought), t)} · ${cash(owed, bought.currency)} still owed`
                  : bought.refunded >= bought.taken
                    ? `${statusWords(bought, t)} · ${cash(bought.refunded, bought.currency)}`
                    : statusWords(bought, t)
              }
              help={refundHelp(bought)}
            >
              {has('refund') && (
                <a className="desk-text is-wraps" href="#sb-invoices">
                  {W.payments}
                </a>
              )}
            </Step>
          )}
          {bought != null && (
            <Step
              name={W.keptBack}
              look={
                one.kept == null || closed != null
                  ? 'none'
                  : keptNow(one, bought) === 0
                    ? 'none'
                    : keptNow(one, bought) > (share?.cents ?? 0) && has('refund')
                      ? 'attention'
                      : 'done'
              }
              words={keptWords(one, bought)}
              help={
                closed != null || (one.kept == null && !has('refund'))
                  ? undefined
                  : [
                      share?.words,
                      one.proof == null
                        ? null
                        : `${W.proofOn}: ${one.proof.information}; ${one.proof.request}.`,
                    ]
                      .filter((words) => words != null)
                      .join(' ')
              }
            >
              {has('refund') && canRefund(bought) && (
                <Act words={W.keptAct} onClick={() => onAsk('kept')} />
              )}
              {has('refund') &&
                one.proof == null &&
                purchase != null &&
                !purchase.planChanged &&
                !purchase.renewal &&
                isCovered(purchase, coverage) && (
                  <Act words={W.proofAct} onClick={() => onAsk('proof')} />
                )}
            </Step>
          )}
          {later.length === 0 ? (
            <Step
              name={effective == null ? W.laterUnknown : W.later}
              look="none"
              words={W.laterNone}
            />
          ) : (
            later.map((charge) => (
              <Step
                key={charge.invoice.id}
                name={effective == null ? W.laterUnknown : W.later}
                look={moneyLook(charge, `later-${charge.invoice.id}`)}
                words={`${day(charge.invoice.issued)} · ${cash(charge.taken, charge.currency)} · invoice ${charge.invoice.number} · ${statusWords(has(`later-${charge.invoice.id}`) ? refundsFor(one, charge) : charge, t)}`}
                help={refundHelp(charge)}
              >
                {has(`later-${charge.invoice.id}`) &&
                  holderOf(charge.invoice.id, cases, payments, purchases)?.id === one.id && (
                    <a className="desk-text is-wraps" href="#sb-invoices">
                      {W.payments}
                    </a>
                  )}
              </Step>
            ))
          )}
        </ul>
        {one.repeats.length > 0 && (
          <>
            <h4 className="sb-sub">{W.repeats}</h4>
            <ul className="sx-list">
              {one.repeats.map((message) => (
                <li key={`${message.origin}-${message.keptAt}`}>{messageWords(message)}</li>
              ))}
            </ul>
          </>
        )}
        {one.purchaseBefore.length > 0 && (
          <>
            <h4 className="sb-sub">{W.purchaseHistory}</h4>
            <ul className="sx-list">
              {one.purchaseBefore.map((before) => (
                <li key={`${before.invoiceId}-${before.evidence}`}>
                  {purchaseBeforeWords(before, one, payments, purchases)}
                </li>
              ))}
            </ul>
          </>
        )}
        {redated.length > 0 && (
          <>
            <h4 className="sb-sub">{W.sentHistory}</h4>
            <ul className="sx-list">
              {redated.map((words) => (
                <li key={words}>{words}</li>
              ))}
            </ul>
          </>
        )}
        {one.followUps.length > 0 && (
          <>
            <h4 className="sb-sub">{W.followUps}</h4>
            <ul className="sx-list">
              {one.followUps.map((each) => (
                <li key={`${each.at}-${each.did}-${each.keptAt}`}>
                  {`${nameIn(DIDS, each.did)} · ${each.agent}, ${atLine(each.at)} · ${each.keptAt}`}
                </li>
              ))}
            </ul>
          </>
        )}
        {past.length > 0 && (
          <>
            <h4 className="sb-sub">{W.closures}</h4>
            <ul className="sx-list">
              {past.map((each) => (
                <li key={`${each.at}-${each.reason}`}>
                  {closureWords(each)}
                  {each.reopened != null && (
                    <span className="sx-help">{reopeningWords(each.reopened)}</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {open && (
          <div className="sx-foot">
            <Act words={W.followAct} onClick={() => onAsk('follow')} />
            {matching && <Act words={W.matchAct} onClick={() => onAsk('match')} />}
            <Act words={W.closeAct} onClick={() => onAsk('close')} />
          </div>
        )}
        {closed == null && !open && listed.length > 0 && (
          <div className="sx-foot">
            <Act words={W.matchAct} onClick={() => onAsk('match')} />
          </div>
        )}
        {closed != null && !isMoved(one) && (
          <div className="sx-foot">
            <Act words={W.reopenAct} onClick={() => onAsk('reopen')} />
            {matching && <Act words={W.matchAct} onClick={() => onAsk('match')} />}
          </div>
        )}
        {one.ended == null &&
          !isMoved(one) &&
          (one.handoff.kind === 'passed' || one.handoff.kind === 'direct') && (
            <div className="bl-demo-only">
              <p>{W.endStandIn}</p>
              <button type="button" className="desk-text" onClick={onEnd}>
                {W.endGo}
              </button>
            </div>
          )}
      </article>
    </li>
  );
}

function useAnswers(first: Form, check: (form: Form) => Errors, shown: boolean) {
  const [form, setForm] = useState(first);
  const [errors, setErrors] = useState<Errors>(() => (shown ? check(first) : {}));
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (tries === 0) return;
    document
      .querySelector<HTMLElement>(
        '.desk-dialog [aria-invalid="true"], .desk-dialog .sx-pick.is-wrong input',
      )
      ?.focus();
  }, [tries]);

  const set = (key: string) => (value: string) => {
    const next = { ...form, [key]: value };
    const now = check(next);
    setForm(next);
    setErrors((held) =>
      Object.fromEntries(
        Object.keys(held).flatMap((one) => (now[one] == null ? [] : [[one, now[one]]])),
      ),
    );
  };

  const submit = (save: (form: Form) => void) => () => {
    const found = check(form);
    setErrors(found);
    if (Object.keys(found).length > 0) setTries((n) => n + 1);
    else save(form);
  };

  return { form, errors, set, submit };
}

type Answers = ReturnType<typeof useAnswers>;

function Typed({
  answers,
  name,
  type,
  label,
  help,
  inputRef,
}: {
  answers: Answers;
  name: string;
  type: 'date' | 'time';
  label: string;
  help?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const error = answers.errors[name];
  const told = [help == null ? null : `${id}-help`, error == null ? null : `${id}-error`]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          ref={inputRef}
          id={id}
          type={type}
          value={answers.form[name] ?? ''}
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(event) => answers.set(name)(event.target.value)}
        />
      </div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function Written({
  answers,
  name,
  label,
  help,
}: {
  answers: Answers;
  name: string;
  label: string;
  help?: string;
}) {
  return (
    <Field
      label={label}
      value={answers.form[name] ?? ''}
      onChange={answers.set(name)}
      error={answers.errors[name] ?? null}
      {...(help == null ? {} : { help })}
    />
  );
}

function Listed({
  answers,
  name,
  label,
  choices,
  help,
}: {
  answers: Answers;
  name: string;
  label: string;
  choices: readonly (readonly [string, string])[];
  help?: string;
}) {
  return (
    <div className="sx-select">
      <Select
        label={label}
        value={answers.form[name] ?? ''}
        placeholder={W.pick}
        choices={choices}
        error={answers.errors[name]}
        help={help}
        onChange={answers.set(name)}
      />
    </div>
  );
}

function Picked({
  answers,
  name,
  legend,
  choices,
}: {
  answers: Answers;
  name: string;
  legend: string;
  choices: readonly { id: string; name: string; line?: string }[];
}) {
  const id = useId();
  const error = answers.errors[name];

  return (
    <div
      role="group"
      aria-describedby={error == null ? undefined : id}
      className={error == null ? 'sx-pick' : 'sx-pick is-wrong'}
    >
      <Choices
        legend={legend}
        choices={choices}
        picked={answers.form[name] ?? ''}
        onPick={answers.set(name)}
      />
      {error != null && (
        <p id={id} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function SentFields({ answers, dayAlone }: { answers: Answers; dayAlone: boolean }) {
  return (
    <>
      <div className="sx-pair">
        <Typed answers={answers} name="date" type="date" label={W.sentDate} help={W.sentHelp} />
        <Typed
          answers={answers}
          name="time"
          type="time"
          label={W.sentTime}
          {...(dayAlone ? { help: W.sentTimeHelp } : {})}
        />
      </div>
      <Listed answers={answers} name="zone" label={W.zone} choices={ZONES} />
    </>
  );
}

function NewDialog({
  purchases,
  payments,
  cases,
  first,
  shown,
  failed,
  onDismiss,
  onSave,
}: {
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  cases: readonly Cancellation[];
  first: Form;
  shown: boolean;
  failed: string | null;
  onDismiss: () => void;
  onSave: (form: Form) => void;
}) {
  const answers = useAnswers(first, (form) => checkNew(form, cases, payments, purchases), shown);
  const asked = askedAt(answers.form, cases, payments, purchases);
  const { belongs } = answers.form;
  const message = messageFrom(answers.form);
  const moving = asked?.answers.find(({ one, how }) => one.id === belongs && how === 'moves');
  const paddle = answers.form['origin'] === 'paddle';

  return (
    <Dialog
      title={W.recordTitle}
      verb={W.recordGo}
      onDismiss={onDismiss}
      onConfirm={answers.submit(onSave)}
    >
      {failed != null && <AskAlert>{failed}</AskAlert>}
      <Picked
        answers={answers}
        name="origin"
        legend={W.originHelp}
        choices={[
          { id: 'soirely', name: ORIGIN_NAMES.soirely, line: W.originSoirelyLine },
          { id: 'paddle', name: ORIGIN_NAMES.paddle, line: W.originPaddleLine },
        ]}
      />
      <Listed
        answers={answers}
        name="purchase"
        label={W.purchase}
        help={W.purchaseHelp}
        choices={[
          ...purchases.map(
            (one) =>
              [
                one.invoiceId,
                purchaseWords(
                  one,
                  payments.find((each) => each.invoice.id === one.invoiceId),
                ),
              ] as const,
          ),
          [NOT_LISTED, W.notListed] as const,
        ]}
      />
      {asked != null && (
        <Picked
          answers={answers}
          name="belongs"
          legend={W.belongs}
          choices={[
            ...asked.answers.map(({ one, how }) => ({
              id: one.id,
              name: W.belongsTo(numberOf(one.invoiceId, purchases)),
              line: W.belongsLine(
                sentWords(one.sent),
                closedAs(one) != null,
                W.belongsHow(how, asked.purchase.number, isFirstOn(one, message)),
              ),
            })),
            ...(asked.separate === 'no'
              ? []
              : [
                  {
                    id: SEPARATE,
                    name: W.separate,
                    line:
                      asked.separate === 'refused'
                        ? W.separateNo(noWindowWords(asked.purchase))
                        : W.separateLine,
                  },
                ]),
            { id: UNSURE, name: W.unsureName, line: W.unsureLine },
          ]}
        />
      )}
      {asked?.separate === 'offered' && belongs === SEPARATE && (
        <Written
          answers={answers}
          name="separate"
          label={W.separateEvidence}
          help={W.separateHelp}
        />
      )}
      {moving != null && (
        <Written
          answers={answers}
          name="link"
          label={W.link}
          help={W.linkHelp(isFirstOn(moving.one, message))}
        />
      )}
      {paddle && (
        <Picked
          answers={answers}
          name="known"
          legend={W.known}
          choices={[
            { id: 'yes', name: W.knownYes },
            { id: 'no', name: W.knownNo, line: W.knownNoLine },
          ]}
        />
      )}
      {!(paddle && answers.form['known'] === 'no') && (
        <SentFields answers={answers} dayAlone={paddle} />
      )}
      <div className="sx-pair">
        <Typed
          answers={answers}
          name="gotDate"
          type="date"
          label={W.gotDate(answers.form['origin'] ?? '')}
        />
        <Typed answers={answers} name="gotTime" type="time" label={W.gotTime} />
      </div>
      <Written answers={answers} name="keptAt" label={W.keptAt} help={W.keptHelp} />
    </Dialog>
  );
}

const TITLES: Readonly<Record<Exclude<Asking, 'new'>, string>> = {
  sent: W.sentTitle,
  purchase: W.purchaseTitle,
  handoff: W.handoffTitle,
  acknowledged: W.acknowledgedTitle,
  kept: W.keptTitle,
  proof: W.proofTitle,
  match: W.matchTitle,
  follow: W.followTitle,
  close: W.closeTitle,
  reopen: W.reopenTitle,
};

function checkFor(
  what: Asking,
  one: Cancellation,
  purchase: Purchase | undefined,
  bought: Payment | undefined,
  payments: readonly Payment[],
  listed: readonly Unmatched[],
  evidence: readonly Evidence[],
  cases: readonly Cancellation[],
  purchases: readonly Purchase[],
): (form: Form) => Errors {
  const most = bought == null ? 0 : bought.taken - bought.refunded;
  switch (what) {
    case 'new':
      return (form) => checkNew(form, cases, payments, purchases);
    case 'sent':
      return checkSentOn(one, purchases);
    case 'purchase':
      return checkPurchase(one, cases, purchases);
    case 'handoff':
      return checkHandoff;
    case 'acknowledged':
      return checkAcknowledged;
    case 'kept':
      return checkKept(most, bought == null ? '' : cash(most, bought.currency));
    case 'proof':
      return checkProof;
    case 'match':
      return checkMatch(payments, listed);
    case 'follow':
      return checkFollowUp;
    case 'close':
      return purchase == null ? () => ({}) : checkClose(one, purchase, payments, evidence);
    case 'reopen':
      return checkReopen;
  }
}

function CaseDialog({
  what,
  one,
  purchases,
  payments,
  own,
  cases,
  evidence,
  first,
  shown,
  onDismiss,
  isOpenedBy,
  onSave,
  onPayments,
  onPurchase,
}: {
  what: Asking;
  one: Cancellation;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  own: readonly Payment[];
  cases: readonly Cancellation[];
  evidence: readonly Evidence[];
  first: Form;
  shown: boolean;
  onDismiss: () => void;
  isOpenedBy: (next: Cancellation) => boolean;
  onSave: (next: (now: Cancellation) => Cancellation, what: string) => void;
  onPayments: ChangePayments;
  onPurchase: (form: Form) => void;
}) {
  const bought = payments.find((each) => each.invoice.id === one.invoiceId);
  const purchase = purchases.find((each) => each.invoiceId === one.invoiceId);
  const { listed, direct: refundable } = matchable(one, own, purchases);
  const unmatched = unmatchedOn(casePayments(one, own, purchases));
  const only = refundable.length === 1 ? (refundable[0]?.invoice.id ?? '') : '';
  const answers = useAnswers(
    what === 'match' ? { payment: only } : what === 'sent' ? { message: '0', ...first } : first,
    checkFor(what, one, purchase, bought, payments, listed, evidence, cases, purchases),
    shown,
  );
  if (what === 'new') return null;
  const messages = messagesOn(one);
  const joining = what === 'purchase' ? caseOn(answers.form['purchase'] ?? '', cases) : null;
  const dating = messages[Number(answers.form['message'] ?? 0)] ?? one;

  const save = (form: Form) => {
    const of = (key: string) => (form[key] ?? '').trim();
    const at = utc(of('date'), of('time'));
    switch (what) {
      case 'sent': {
        const sent = sentFrom(form);
        if (sent == null) return;
        const dated = (now: Cancellation) =>
          withSent(now, Number(of('message')), sent, of('proof'), of('why'));
        const words =
          dating.sent == null
            ? `Recorded when it was sent: ${sentWords(sent)}.`
            : `Corrected when it was sent, from ${sentWords(dating.sent)} to ${sentWords(sent)}.`;
        onSave(dated, isOpenedBy(dated(one)) ? `${words} ${W.openAgain}` : words);
        return;
      }
      case 'purchase':
        onPurchase(form);
        return;
      case 'handoff':
        onSave(
          (now) => ({
            ...now,
            handoff:
              of('how') === 'failed'
                ? { kind: 'failed', at, why: of('why') }
                : { kind: 'passed', at },
          }),
          of('how') === 'failed'
            ? 'Recorded a failed handoff to Paddle.'
            : 'Recorded the handoff to Paddle.',
        );
        return;
      case 'acknowledged': {
        const acknowledged: Acknowledged = {
          by: of('by') === 'soirely' ? 'soirely' : 'paddle',
          at,
          channel: of('channel') as Channel,
          states: of('states'),
        };
        onSave((now) => ({ ...now, acknowledged }), 'Recorded the acknowledgement.');
        return;
      }
      case 'kept':
        onSave(
          (now) => ({ ...now, kept: { cents: centsIn(of('amount')), evidence: of('evidence') } }),
          'Recorded an amount kept.',
        );
        return;
      case 'proof':
        onSave(
          (now) => ({
            ...now,
            proof: { information: of('information'), request: of('request') },
          }),
          'Recorded the proof for a share.',
        );
        return;
      case 'close': {
        const late = of('what') === 'late';
        onSave(
          (now) => ({
            ...now,
            closures: [
              {
                what: of('what') as Closing,
                lastDay: late ? of('lastDay') : null,
                legal: late && of('legal') !== '' ? of('legal') : null,
                reason: of('reason'),
                keptAt: of('keptAt'),
                at: NOW,
                agent: AGENT,
                reopened: null,
              },
              ...now.closures,
            ],
          }),
          `Closed without a refund, ${late ? 'refused as late' : 'recorded by mistake'}.`,
        );
        return;
      }
      case 'reopen':
        onSave(
          (now) => reopen(now, { why: of('why'), keptAt: of('keptAt'), at: NOW, by: AGENT }),
          'Reopened on new evidence.',
        );
        return;
      case 'match': {
        const item = listed.find((each) => each.key === of('which'));
        const declined = of('outcome') === 'declined';
        onPayments((now) =>
          now.map((each) =>
            item != null
              ? matched(each, item, one.id)
              : each.invoice.id === of('payment')
                ? answered(each, declined ? 'declined' : 'refunded', {
                    cents: centsIn(of('amount')),
                    adjustment: of('adjustment'),
                    forCase: one.id,
                    matchedBy: AGENT,
                  })
                : each,
          ),
        );
        onSave(
          (now) => now,
          withOpen(
            item != null
              ? 'Matched a refund.'
              : declined
                ? 'Matched a refund Paddle declined.'
                : 'Matched a refund Paddle made.',
            one,
          ),
        );
        return;
      }
      case 'follow':
        onSave(
          (now) => ({
            ...now,
            followUps: [
              { at: NOW, agent: AGENT, did: of('did') as Did, keptAt: of('keptAt') },
              ...now.followUps,
            ],
          }),
          'Recorded a follow-up.',
        );
    }
  };

  return (
    <Dialog
      title={what === 'sent' && one.sent != null ? W.sentCorrectTitle : TITLES[what]}
      verb={what === 'close' ? W.closeGo : what === 'reopen' ? W.reopenGo : W.save}
      onDismiss={onDismiss}
      onConfirm={answers.submit(save)}
    >
      {what === 'sent' && (
        <>
          {messages.length > 1 && (
            <Listed
              answers={answers}
              name="message"
              label={W.sentMessage}
              choices={messages.map((each, index) => [String(index), messageWords(each)] as const)}
            />
          )}
          {dating.sent != null && (
            <div className="sx-left">
              <p className="ct-strong">{W.sentNow}</p>
              <p className="sx-reads">
                {[sentWords(dating.sent), dating.sentProof ?? dating.keptAt].join(' · ')}
              </p>
              <p className="sx-help">{W.sentNowLine}</p>
            </div>
          )}
          <SentFields answers={answers} dayAlone={dating.origin === 'paddle'} />
          <Written answers={answers} name="proof" label={W.proof} help={W.proofHelp} />
          {dating.sent != null && <Written answers={answers} name="why" label={W.sentWhy} />}
        </>
      )}
      {what === 'purchase' && (
        <>
          <div className="sx-left">
            <p className="ct-strong">{W.purchaseNow}</p>
            <p className="sx-reads">{purchase == null ? '' : purchaseWords(purchase, bought)}</p>
            <p className="sx-help">{W.purchaseNowLine}</p>
          </div>
          <Listed
            answers={answers}
            name="purchase"
            label={W.purchaseTo}
            choices={purchases
              .filter((each) => each.invoiceId !== one.invoiceId)
              .map(
                (each) =>
                  [
                    each.invoiceId,
                    purchaseWords(
                      each,
                      payments.find((paid) => paid.invoice.id === each.invoiceId),
                    ),
                  ] as const,
              )}
          />
          {joining != null && closedAs(joining) == null && (
            <p className="desk-help">{W.purchaseJoins(numberOf(joining.invoiceId, purchases))}</p>
          )}
          <Written answers={answers} name="why" label={W.purchaseWhy} />
          <Written answers={answers} name="proof" label={W.proof} help={W.purchaseProofHelp} />
        </>
      )}
      {what === 'handoff' && (
        <>
          <Picked
            answers={answers}
            name="how"
            legend={W.handoffHow}
            choices={[
              { id: 'passed', name: W.handoffPassed, line: W.handoffPassedLine },
              { id: 'failed', name: W.handoffNo, line: W.handoffNoLine },
            ]}
          />
          <WhenFields answers={answers} />
          {answers.form['how'] === 'failed' && (
            <Written answers={answers} name="why" label={W.why} help={W.keptHelp} />
          )}
        </>
      )}
      {what === 'acknowledged' && (
        <>
          <Picked
            answers={answers}
            name="by"
            legend={W.by}
            choices={[
              { id: 'paddle', name: ORIGIN_NAMES.paddle },
              { id: 'soirely', name: ORIGIN_NAMES.soirely },
            ]}
          />
          <WhenFields answers={answers} />
          <Listed answers={answers} name="channel" label={W.channel} choices={CHANNELS} />
          <Typed answers={answers} name="states" type="date" label={W.states} />
          <p className="desk-help">{W.acknowledgedHelp}</p>
        </>
      )}
      {what === 'kept' && (
        <>
          <Written answers={answers} name="amount" label={W.keptAmount} help={W.keptAmountHelp} />
          <Written answers={answers} name="evidence" label={W.keptEvidence} help={W.keptHelp} />
        </>
      )}
      {what === 'proof' && (
        <>
          <p className="desk-help">{W.proofLine}</p>
          <Written answers={answers} name="information" label={W.proofInformation} />
          <Written answers={answers} name="request" label={W.proofRequest} help={W.keptHelp} />
        </>
      )}
      {what === 'close' && (
        <>
          <p className="desk-help">{W.closeLine}</p>
          <Picked
            answers={answers}
            name="what"
            legend={W.closeWhat}
            choices={CLOSINGS.map(([id, name]) => ({
              id,
              name,
              line: id === 'late' ? W.closeLateLine : W.closeMistakeLine(purchases.length > 1),
            }))}
          />
          {answers.form['what'] === 'mistake' && unmatched.length > 0 && (
            <p className="desk-help">
              {W.closeUnmatched(unmatched.map((each) => each.words).join('; '))}
            </p>
          )}
          {answers.form['what'] === 'late' && (
            <>
              <Typed
                answers={answers}
                name="lastDay"
                type="date"
                label={W.closeLastDay}
                help={W.closeLastDayHelp}
              />
              {purchase != null && needsLegal(purchase, evidence) && (
                <>
                  <Written
                    answers={answers}
                    name="legal"
                    label={W.closeLegal}
                    help={legalHelp(purchase)}
                  />
                  <Picked
                    answers={answers}
                    name="review"
                    legend={W.closeReview}
                    choices={[
                      { id: 'confirms', name: W.closeReviewConfirms },
                      { id: 'open', name: W.closeReviewOpen },
                    ]}
                  />
                </>
              )}
            </>
          )}
          <Written answers={answers} name="reason" label={W.closeReason} />
          <Written answers={answers} name="keptAt" label={W.closeKept} help={W.keptHelp} />
        </>
      )}
      {what === 'reopen' && (
        <>
          <p className="desk-help">{W.reopenLine}</p>
          <Written answers={answers} name="why" label={W.reopenWhy} />
          <Written answers={answers} name="keptAt" label={W.followKept} help={W.keptHelp} />
        </>
      )}
      {what === 'match' && (
        <>
          <p className="desk-help">{W.matchLine}</p>
          {closedAs(one) != null && <p className="desk-help">{W.matchOpens}</p>}
          {listed.length > 0 && (
            <Listed
              answers={answers}
              name="which"
              label={W.which}
              choices={[
                ...listed.map((each) => [each.key, each.words] as const),
                ...(refundable.length === 0 ? [] : [[NOT_IN_LIST, W.whichOther] as const]),
              ]}
            />
          )}
          {(listed.length === 0 || answers.form['which'] === NOT_IN_LIST) && (
            <>
              <Picked
                answers={answers}
                name="outcome"
                legend={W.outcome}
                choices={[
                  { id: 'refunded', name: W.outcomeRefunded },
                  { id: 'declined', name: W.outcomeDeclined },
                ]}
              />
              <Listed
                answers={answers}
                name="payment"
                label={W.payment}
                choices={refundable.map(
                  (each) =>
                    [
                      each.invoice.id,
                      `${each.invoice.number} · ${day(each.invoice.issued)} · ${cash(leftOf(each), each.currency)} left`,
                    ] as const,
                )}
              />
              <Written
                answers={answers}
                name="adjustment"
                label={W.adjustment}
                help={W.adjustmentHelp}
              />
              <Written answers={answers} name="amount" label={W.amount} />
            </>
          )}
        </>
      )}
      {what === 'follow' && (
        <>
          <Listed answers={answers} name="did" label={W.did} choices={DIDS} />
          <Written answers={answers} name="keptAt" label={W.followKept} help={W.keptHelp} />
        </>
      )}
    </Dialog>
  );
}

function WhenFields({ answers }: { answers: Answers }) {
  return (
    <div className="sx-pair">
      <Typed answers={answers} name="date" type="date" label="Date" />
      <Typed answers={answers} name="time" type="time" label={W.gotTime} />
    </div>
  );
}

/** Written notice evidence against one Paddle transaction, on its row in Payments and invoices, with or without a cancellation. */
export function NoticeEvidence({
  purchase,
  entries,
  start,
  onAdd,
}: {
  purchase: Purchase;
  entries: readonly Evidence[];
  start: SupportCancellationState | null;
  onAdd: (entry: Evidence) => void;
}) {
  const [first, setFirst] = useState(() => noticeFormAt(start));
  const [asking, setAsking] = useState(first != null);
  const [correcting, setCorrecting] = useState<Evidence | null>(() =>
    start === 'cancelNoticeCorrect' ? (entries[0] ?? null) : null,
  );
  const [saved, setSaved] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const here = box.current;
    if (!startsAtNotice(start)) return;
    if (here != null && 'scrollIntoView' in here) here.scrollIntoView({ block: 'center' });
  }, [start]);

  const dismiss = () => {
    setAsking(false);
    setFirst(null);
    setCorrecting(null);
  };

  return (
    <div ref={box} className="sx-notice">
      <p className="sx-reads">
        <span className="sx-help">{W.noticeReads}: </span>
        {readsAs(purchase, entries)}
      </p>
      {entries.length > 0 && (
        <ul className="sx-list">
          {entries.map((one) => (
            <NoticeEntry
              key={one.id}
              one={one}
              entries={entries}
              onCorrect={() => {
                setCorrecting(one);
                setAsking(true);
              }}
            />
          ))}
        </ul>
      )}
      <button
        ref={opener}
        type="button"
        className="desk-text is-wraps"
        aria-label={W.noticeName(purchase.number)}
        onClick={() => setAsking(true)}
      >
        {W.noticeAct}
      </button>
      <p role="status" className={saved === '' ? 'visually-hidden' : 'sx-help'}>
        {saved}
      </p>
      {asking && (
        <NoticeDialog
          number={purchase.number}
          correcting={correcting}
          first={first ?? {}}
          shown={start === 'cancelNoticeInvalid' && first != null}
          onDismiss={dismiss}
          onSave={(form) => {
            const kind = form['kind'] as NoticeKind;
            onAdd({
              id: `e${String(entries.length + 10)}`,
              kind,
              on: needsDay(kind) ? (form['on'] ?? null) : null,
              source: (form['source'] ?? '').trim(),
              dated: form['dated'] ?? '',
              at: NOW,
              agent: AGENT,
              ...(correcting == null
                ? {}
                : { corrects: { id: correcting.id, why: (form['wrong'] ?? '').trim() } }),
            });
            dismiss();
            setSaved(
              correcting == null ? W.noticeSaved(purchase.number) : W.corrected(purchase.number),
            );
            focusWhenFree(() => opener.current);
          }}
        />
      )}
    </div>
  );
}

function NoticeEntry({
  one,
  entries,
  onCorrect,
}: {
  one: Evidence;
  entries: readonly Evidence[];
  onCorrect: () => void;
}) {
  const superseded = isSuperseded(one, entries);
  const corrects = correctsWords(one, entries);

  return (
    <li className="sx-entry">
      {superseded && (
        <span className="sx-look is-none">
          <Glyph name="minus" size={15} weight={2.6} />
          {W.superseded}
        </span>
      )}
      <span className={superseded ? 'sx-help' : undefined}>{evidenceWords(one)}</span>
      {corrects != null && <span className="sx-help">{corrects}</span>}
      {!superseded && (
        <button
          type="button"
          className="desk-text is-wraps"
          aria-label={W.correctName(`${evidenceName(one)}, entered ${atLine(one.at)}`)}
          onClick={onCorrect}
        >
          {W.correctAct}
        </button>
      )}
    </li>
  );
}

function NoticeDialog({
  number,
  correcting,
  first,
  shown,
  onDismiss,
  onSave,
}: {
  number: string;
  correcting: Evidence | null;
  first: Form;
  shown: boolean;
  onDismiss: () => void;
  onSave: (form: Form) => void;
}) {
  const answers = useAnswers(first, correcting == null ? checkNotice : checkCorrection, shown);
  const kind = answers.form['kind'] ?? '';

  return (
    <Dialog
      title={correcting == null ? W.noticeTitle(number) : W.correctTitle}
      verb={W.save}
      onDismiss={onDismiss}
      onConfirm={answers.submit(onSave)}
    >
      {correcting != null && (
        <div className="sx-left">
          <p className="ct-strong">{W.correcting}</p>
          <p className="sx-reads">{evidenceWords(correcting)}</p>
          <p className="sx-help">
            {correcting.kind === 'laterGiven' ? W.correctingDay : W.correctingLine}
          </p>
        </div>
      )}
      <Listed
        answers={answers}
        name="kind"
        label={W.noticeKind}
        choices={correcting == null ? NOTICES : correctionsFor(correcting)}
      />
      {needsDay(kind) && (
        <Typed
          answers={answers}
          name="on"
          type="date"
          label={kind === 'late' ? W.noticeReceived : W.noticeLater}
          {...(kind === 'laterGiven' ? { help: W.noticeLaterHelp } : {})}
        />
      )}
      <Written answers={answers} name="source" label={W.noticeSource} help={W.keptHelp} />
      <Typed answers={answers} name="dated" type="date" label={W.noticeDated} />
      {correcting != null && <Written answers={answers} name="wrong" label={W.wrong} />}
    </Dialog>
  );
}
