import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { CardStep, OnCard, TextAction } from '../components/SettingsParts.tsx';
import {
  Amount,
  AskInRow,
  Block,
  BudgetCard,
  BudgetRow,
  BudgetShell,
  Columns,
  Figure,
  GlassTags,
  CardStrong,
  OverdueTag,
  PageTitle,
  ReadOnlyLine,
  RingMark,
  Rows,
} from './BudgetParts.tsx';
import { type Payment, TODAY, longDay, money, overdue, shortDay, whole } from './budget.ts';
import { BUDGET_WORDS as BW } from './budgetWords.ts';
import { NotBuilt } from './EventParts.tsx';
import { EVENT_WORDS, type SampleEvent } from './events.ts';
import {
  AmendInPlace,
  BUSY_MS,
  MarkPaidDialog,
  PaymentDialog,
  QuoteDialog,
} from './QuoteForms.tsx';
import { BinMark, CancelDialog, CancelledMark, MadeDialog } from './Payments.tsx';
import {
  type Cancelling,
  type MadeOpen,
  type Shaping,
  cancelledLine,
  cancelledOf,
  deletedLine,
  eventDays,
  madePayment,
  offersShapes,
  paidLineOf,
  paymentsStart,
  paymentsVendor,
  scheduleOf,
  shapePayments,
  shapingOf,
} from './payments.ts';
import { PW } from './paymentsWords.ts';
import {
  type Amending,
  BLANK_PAYMENT,
  BLANK_QUOTE,
  type Budget,
  type BudgetViewer,
  type Due,
  type Marking,
  type Opened,
  type PaymentDraft,
  type PaymentOpen,
  type Quote,
  type BudgetAddresses,
  NO_COSTS_STATES,
  DUE_NEXT,
  budgetAt,
  budgetViewerOf,
  cardGap,
  differenceLine,
  differenceOf,
  differenceShort,
  directoryAt,
  draftOfPayment,
  draftOfQuote,
  draftToMark,
  everythingDue,
  firstOverdue,
  linesWords,
  markedPaid,
  nextPaymentId,
  parsedAmount,
  quotesStart,
  scheduledFor,
  sum,
  forgetBudget,
  keepBudget,
  keptBudget,
} from './quotes.ts';
import { BudgetHomeContent } from './BudgetHome.tsx';
import { isStaffErased, linesOf } from './budgetHome.ts';
import { ERASED_CLOCK } from './staffingErased.ts';
import { QW } from './quotesWords.ts';
import { SWM } from './switchToMenu.ts';
import './quotes.css';

export type BudgetPage = 'home' | 'due' | 'vendor';

/** An event's Budget at `?area=budget` (sc-87 on A): its home, Everything due at `&view=due`, and each vendor's page at `&vendor=`. */
export function BudgetArea({ event }: { event: SampleEvent }) {
  const [params] = useSearchParams();
  const state = params.get('state') ?? '';
  const viewer = budgetViewerOf(params.get('as'), state);
  const vendorId = paymentsVendor(state, params.get('vendor'));
  const page: BudgetPage =
    vendorId != null ? 'vendor' : params.get('view') === 'due' ? 'due' : 'home';
  const noCosts = params.get('costs') === 'none';

  return (
    <QuotesBody
      key={`${state}|${viewer.key}|${noCosts}`}
      event={event}
      state={state}
      noCosts={noCosts}
      page={page}
      vendorId={vendorId}
      viewer={viewer}
    />
  );
}

function QuotesBody({
  event,
  state,
  noCosts,
  page,
  vendorId,
  viewer,
}: {
  event: SampleEvent;
  state: string;
  noCosts: boolean;
  page: BudgetPage;
  vendorId: string | null;
  viewer: BudgetViewer;
}) {
  const [start] = useState(() => {
    if (state !== '') forgetBudget();
    // sc-85's states with no costs start with no quote either; a link back from a vendor keeps the quotes.
    const from =
      state === ''
        ? noCosts
          ? 'empty_quoted'
          : state
        : !NO_COSTS_STATES.includes(state) && linesOf(state).length === 0
          ? 'empty_no_quote'
          : state;
    return paymentsStart(quotesStart(from, vendorId, longDay), state, vendorId);
  });
  const [budget, setBudget] = useState<Budget>(
    () => (state === '' ? keptBudget(noCosts) : null) ?? start.budget,
  );

  useEffect(() => {
    if (noCosts || NO_COSTS_STATES.includes(state)) keepBudget(budget, true);
    else if (budget !== start.budget) keepBudget(budget, false);
  }, [budget, start.budget, state, noCosts]);
  const [hasCosts, setHasCosts] = useState(() => !noCosts && linesOf(state).length > 0);
  const [quote, setQuote] = useState<Opened | null>(start.quote);
  const [payment, setPayment] = useState<PaymentOpen | null>(start.payment);
  const [amending, setAmending] = useState<Amending | null>(start.amending);
  const [removing, setRemoving] = useState<string | null>(start.removing);
  const [removeFails, setRemoveFails] = useState(state === 'remove_failed');
  const [notRemoved, setNotRemoved] = useState(false);
  const [quotesFailed, setQuotesFailed] = useState(
    state === 'quotes_failed' || state === 'empty_quotes_failed',
  );
  const [retrying, setRetrying] = useState(false);
  const [earlier, setEarlier] = useState(start.earlier);
  const [marking, setMarking] = useState<Marking | null>(start.marking);
  const [marked, setMarked] = useState<string | null>(start.marked);
  const [said, setSaid] = useState(start.said);
  const [cancelling, setCancelling] = useState<Cancelling | null>(start.cancelling);
  const [made, setMade] = useState<MadeOpen | null>(start.made);
  const [shaping, setShaping] = useState<Shaping | null>(start.shaping);
  const [addedPaid, setAddedPaid] = useState<readonly string[]>(start.addedPaid);
  const [deleted, setDeleted] = useState<string | null>(start.deleted);
  const [focusOn, setFocusOn] = useState<{ id: string } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);
  const readOnly = start.readOnly;
  const erased = isStaffErased(state) ? state : null;
  const at = budgetAt(event.id, viewer, readOnly, !hasCosts, start.guard, erased);
  const open = page === 'vendor' ? budget.quotes.find((one) => one.vendor.id === vendorId) : null;
  const marks = marking == null ? null : budget.payments.find((one) => one.id === marking.id);
  const cancels =
    cancelling == null ? null : budget.payments.find((one) => one.id === cancelling.id);
  const vendorOf = (id: string) => budget.quotes.find((one) => one.vendor.id === id)?.vendor.name;
  const markVendor = marks == null ? undefined : vendorOf(marks.vendorId);
  const markedPayment = marked == null ? null : budget.payments.find((one) => one.id === marked);
  const homeMarked =
    markedPayment == null
      ? null
      : { payment: markedPayment, vendor: vendorOf(markedPayment.vendorId) ?? '' };
  const trail =
    page === 'home'
      ? [{ label: BW.budget }]
      : [
          { label: BW.budget, to: at.home },
          { label: page === 'due' ? BW.everythingDueTitle : (open?.vendor.name ?? BW.budget) },
        ];

  function retry() {
    if (retrying) return;
    setRetrying(true);
    window.setTimeout(() => {
      setRetrying(false);
      setQuotesFailed(false);
      title.current?.focus();
    }, BUSY_MS);
  }

  useEffect(() => {
    if (opened.current) title.current?.focus();
    opened.current = true;
  }, [page, vendorId]);

  useEffect(() => {
    if (focusOn == null) return;
    let frame = 0;
    let timer = 0;
    let tries = 20;
    // The page is inert until the dialog's layer goes, and the dialog hands focus back first.
    const go = () => {
      const to = document.querySelector<HTMLElement>(
        `[data-payment="${focusOn.id}"] :is(.desk-text, button.desk-row)`,
      );
      if (to != null && to.closest('[inert]') == null)
        timer = window.setTimeout(() => to.focus(), 0);
      else if (tries-- > 0) frame = window.requestAnimationFrame(go);
    };
    frame = window.requestAnimationFrame(go);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [focusOn]);

  const markPaid = (one: Payment) =>
    setMarking({ id: one.id, draft: draftToMark(one), problems: {}, refused: null });
  const changeOne = (id: string, change: (one: Payment) => Payment) =>
    setBudget((now) => ({
      ...now,
      payments: now.payments.map((one) => (one.id === id ? change(one) : one)),
    }));
  const undo = (id: string) => {
    setMarked(null);
    setSaid('');
    setDeleted(null);
    if (addedPaid.includes(id)) {
      const gone = budget.payments.find((one) => one.id === id);
      setBudget((now) => ({ ...now, payments: now.payments.filter((one) => one.id !== id) }));
      setAddedPaid((now) => now.filter((one) => one !== id));
      if (gone != null) setDeleted(deletedLine(gone, vendorOf(gone.vendorId) ?? ''));
      title.current?.focus();
      return;
    }
    changeOne(id, (one) => ({ ...one, paid: null }));
    setFocusOn({ id });
  };

  return (
    <BudgetShell event={event} trail={trail} {...(erased != null ? { now: ERASED_CLOCK } : {})}>
      {(tell) => (
        <>
          {page === 'vendor' && open != null ? (
            <VendorPage
              event={event}
              quote={open}
              budget={budget}
              viewer={viewer}
              readOnly={readOnly}
              guard={start.guard}
              earlier={earlier}
              amending={amending}
              removing={removing}
              notRemoved={notRemoved}
              marked={marked}
              addedPaid={addedPaid}
              deleted={deleted}
              back={at.home}
              titleRef={title}
              onEarlier={setEarlier}
              onQuote={(form) =>
                setQuote({
                  form,
                  draft: draftOfQuote(open),
                  problems: {},
                  refusal: null,
                  list: false,
                })
              }
              onAddPayment={() => {
                setPayment({ draft: BLANK_PAYMENT, problems: {} });
                setShaping(offersShapes(budget, open.vendor.id) ? shapingOf('rows') : null);
              }}
              onMarkPaid={markPaid}
              onUndo={undo}
              onCancel={(one) => setCancelling({ id: one.id, why: '', problem: null })}
              onRestore={(id) => {
                changeOne(id, (one) => ({ ...one, cancelled: null }));
                setFocusOn({ id });
              }}
              onAlreadyMade={() =>
                setMade({
                  draft: {
                    vendorId: open.vendor.id,
                    what: '',
                    amount: '',
                    paidOn: TODAY,
                    reference: '',
                  },
                  problems: {},
                })
              }
              onAmending={setAmending}
              onAmended={(id, draft) => {
                const amount = parsedAmount(draft.amount) ?? 0;
                setBudget((now) => ({
                  ...now,
                  payments: now.payments.map((one) =>
                    one.id === id
                      ? { ...one, what: draft.what.trim(), amount, dueOn: draft.dueOn }
                      : one,
                  ),
                }));
                setAmending(null);
                tell(QW.paymentChanged(draft.what.trim(), money(amount), longDay(draft.dueOn)));
              }}
              onRemoving={(id) => {
                setRemoving(id);
                setNotRemoved(false);
              }}
              onRemove={(id) => {
                if (removeFails) {
                  setRemoveFails(false);
                  setNotRemoved(true);
                  return;
                }
                setNotRemoved(false);
                const gone = budget.payments.find((one) => one.id === id);
                setBudget((now) => ({
                  ...now,
                  payments: now.payments.filter((one) => one.id !== id),
                }));
                setRemoving(null);
                title.current?.focus();
                if (gone != null) tell(QW.paymentRemoved(gone.what, money(gone.amount)));
              }}
            />
          ) : page === 'due' ? (
            <EverythingDue
              due={everythingDue(budget)}
              back={at.home}
              vendorAt={at.vendor}
              titleRef={title}
            />
          ) : (
            <BudgetHomeContent
              event={event}
              state={state}
              tell={tell}
              titleRef={title}
              payments={budget.payments}
              onMark={readOnly ? undefined : markPaid}
              readOnly={readOnly}
              guard={start.guard}
              noCosts={!hasCosts}
              quotesBeside={quotesFailed || !readOnly || budget.quotes.length > 0}
              onCosts={setHasCosts}
              dueNext={
                quotesFailed ? (
                  <QuotesNotLoaded title={BW.dueNext} busy={retrying} onRetry={retry} />
                ) : (
                  <DueNext
                    due={everythingDue(budget)}
                    more={at.due}
                    marked={homeMarked}
                    {...(readOnly ? {} : { onMark: markPaid, onUndo: undo })}
                  />
                )
              }
              vendorsQuoted={
                quotesFailed ? (
                  <QuotesNotLoaded title={BW.vendorsQuoted} busy={retrying} onRetry={retry} />
                ) : (
                  <VendorsQuoted
                    budget={budget}
                    vendorAt={at.vendor}
                    onAdd={
                      readOnly
                        ? undefined
                        : () =>
                            setQuote({
                              form: 'add',
                              draft: BLANK_QUOTE,
                              problems: {},
                              refusal: null,
                              list: false,
                            })
                    }
                  />
                )
              }
            />
          )}
          <p className="visually-hidden" role="status">
            {said}
          </p>
          {quote != null && (
            <QuoteDialog
              opened={quote}
              budget={budget}
              vendors={start.vendors}
              current={quote.form === 'add' ? null : (open ?? null)}
              viewer={viewer}
              costs={hasCosts}
              onOpened={setQuote}
              onList={(list) => setQuote((now) => now && { ...now, list })}
              onClose={() => setQuote(null)}
              onSaved={(next, words) => {
                setBudget(next);
                setQuote(null);
                if (quote.form === 'revise') setEarlier(false);
                tell(words);
              }}
            />
          )}
          {payment != null && open != null && (
            <PaymentDialog
              opened={payment}
              quote={open}
              shaping={shaping}
              days={eventDays(event)}
              onOpened={setPayment}
              onShaping={setShaping}
              onClose={() => setPayment(null)}
              onShaped={(rows) => {
                if (!offersShapes(budget, open.vendor.id)) {
                  setShaping((now) => now && { ...now, raced: true });
                  return;
                }
                setBudget((now) => ({
                  ...now,
                  payments: [...now.payments, ...shapePayments(rows, open.vendor.id, now.payments)],
                }));
                setPayment(null);
                setShaping(null);
                tell(
                  rows
                    .map((row) => QW.paymentAdded(row.what, money(row.amount), longDay(row.dueOn)))
                    .join(' '),
                );
              }}
              onSaved={(draft: PaymentDraft) => {
                const amount = parsedAmount(draft.amount) ?? 0;
                setBudget((now) => ({
                  ...now,
                  payments: [
                    ...now.payments,
                    {
                      id: nextPaymentId(now.payments),
                      vendorId: open.vendor.id,
                      what: draft.what.trim(),
                      amount,
                      dueOn: draft.dueOn,
                      paid: null,
                      cancelled: null,
                    },
                  ],
                }));
                setPayment(null);
                tell(QW.paymentAdded(draft.what.trim(), money(amount), longDay(draft.dueOn)));
              }}
            />
          )}
          {marking != null && marks != null && markVendor != null && (
            <MarkPaidDialog
              marking={marking}
              payment={marks}
              vendor={markVendor}
              event={event.name}
              onMarking={setMarking}
              onClose={() => setMarking(null)}
              onSaved={(draft) => {
                const next = markedPaid(marks, draft, viewer.name);
                changeOne(next.id, () => next);
                setMarking(null);
                setAmending((now) => (now?.id === next.id ? null : now));
                setRemoving((now) => (now === next.id ? null : now));
                setMarked(next.id);
                setSaid(QW.markedPaid(money(next.paid?.amount ?? 0), longDay(draft.paidOn)));
                setFocusOn({ id: next.id });
              }}
            />
          )}
          {cancelling != null && cancels != null && open != null && (
            <CancelDialog
              cancelling={cancelling}
              payment={cancels}
              vendor={open.vendor.name}
              onCancelling={setCancelling}
              onClose={() => setCancelling(null)}
              onSaved={(why) => {
                changeOne(cancels.id, (one) => cancelledOf(one, why));
                setCancelling(null);
                setFocusOn({ id: cancels.id });
              }}
            />
          )}
          {made != null && open != null && (
            <MadeDialog
              made={made}
              budget={budget}
              onMade={setMade}
              onClose={() => setMade(null)}
              onSaved={(draft) => {
                const next = madePayment(draft, budget.payments, viewer.name);
                setBudget((now) => ({ ...now, payments: [...now.payments, next] }));
                setMade(null);
                setMarked(next.id);
                setAddedPaid((now) => [...now, next.id]);
                setSaid(QW.markedPaid(money(next.amount), longDay(draft.paidOn)));
                setFocusOn({ id: next.id });
              }}
            />
          )}
        </>
      )}
    </BudgetShell>
  );
}

function CostsComing() {
  return (
    <div className="ev-dashed qt-coming">
      <p className="desk-line">{QW.costsComing}</p>
      <div>
        <NotBuilt words={EVENT_WORDS.notBuilt('sc-85')} />
      </div>
    </div>
  );
}

/** Due next or Vendors quoted when the event's quotes and payments did not load: the block keeps its place, says so and offers Try again. */
function QuotesNotLoaded({
  title,
  busy,
  onRetry,
}: {
  title: string;
  busy: boolean;
  onRetry: () => void;
}) {
  return (
    <Block title={title}>
      <p className="desk-line is-ink">{QW.quotesNotLoaded}</p>
      <TextAction label={busy ? QW.trying : QW.tryAgain} onClick={onRetry} />
    </Block>
  );
}

/** Budget's home as far as sc-87 goes: the title, then the costs at the left, Due next and Vendors quoted at the right. */
export function BudgetHome({
  budget,
  readOnly,
  titleRef,
  at,
  left = <CostsComing />,
  marked = null,
  onAdd,
  onMark,
  onUndo,
}: {
  budget: Budget;
  readOnly: boolean;
  titleRef: RefObject<HTMLHeadingElement | null>;
  at: BudgetAddresses;
  left?: ReactNode;
  marked?: { payment: Payment; vendor: string } | null;
  onAdd: () => void;
  onMark: (payment: Payment) => void;
  onUndo: (id: string) => void;
}) {
  return (
    <>
      <PageTitle title={BW.budget} titleRef={titleRef} />
      {readOnly && <ReadOnlyLine />}
      <Columns
        left={left}
        right={
          <>
            <DueNext
              due={everythingDue(budget)}
              more={at.due}
              marked={marked}
              {...(readOnly ? {} : { onMark, onUndo })}
            />
            <VendorsQuoted
              budget={budget}
              vendorAt={at.vendor}
              onAdd={readOnly ? undefined : onAdd}
            />
          </>
        }
      />
    </>
  );
}

function DueRow({ due, to, onMark }: { due: Due; to?: string; onMark?: () => void }) {
  return (
    <BudgetRow
      title={due.vendor.name}
      lines={[`${due.payment.what} · ${BW.due(shortDay(due.payment.dueOn))}`]}
      tag={due.overdue ? <OverdueTag /> : undefined}
      end={
        <>
          <Amount value={money(due.payment.amount)} />
          {onMark != null && <span className="visually-hidden">{BW.markPaid}</span>}
        </>
      }
      {...(to == null ? {} : { to })}
      {...(onMark == null ? {} : { onOpen: onMark })}
    />
  );
}

/** Due next: the soonest owed, each row opening its own Mark paid; one just marked stays lit with Undo, as the app's does. */
export function DueNext({
  due,
  more,
  marked = null,
  onMark,
  onUndo,
}: {
  due: readonly Due[];
  more: string;
  marked?: { payment: Payment; vendor: string } | null;
  onMark?: (payment: Payment) => void;
  onUndo?: (id: string) => void;
}) {
  return (
    <Block
      title={BW.dueNext}
      action={
        due.length > 0 && (
          <Link className="desk-text" to={more}>
            {BW.everythingDue(due.length)}
            <Glyph name="chevron" size={16} weight={2.4} />
          </Link>
        )
      }
    >
      {due.length === 0 && marked == null ? (
        <p className="desk-line">{BW.nothingDue}</p>
      ) : (
        <Rows>
          {marked != null && marked.payment.paid != null && (
            <li data-payment={marked.payment.id}>
              <BudgetRow
                lead={<PaidMark large />}
                title={marked.vendor}
                lines={[
                  QW.markedPaid(money(marked.payment.paid.amount), longDay(marked.payment.paid.on)),
                ]}
                lit
                end={
                  onUndo != null && (
                    <button
                      type="button"
                      className="desk-text"
                      onClick={() => onUndo(marked.payment.id)}
                    >
                      <Glyph name="undo" size={16} weight={2.4} />
                      {BW.undo}
                    </button>
                  )
                }
              />
            </li>
          )}
          {due.slice(0, DUE_NEXT).map((one) => (
            <li key={one.payment.id} data-payment={one.payment.id}>
              <DueRow
                due={one}
                {...(onMark == null ? {} : { onMark: () => onMark(one.payment) })}
              />
            </li>
          ))}
        </Rows>
      )}
    </Block>
  );
}

/** Each vendor quoted on the event: the quote in the minor unit over its difference, a shape with words; the row opens the vendor. */
export function VendorsQuoted({
  budget,
  vendorAt,
  onAdd,
}: {
  budget: Budget;
  vendorAt: (id: string) => string;
  onAdd?: (() => void) | undefined;
}) {
  return (
    <Block
      title={BW.vendorsQuoted}
      action={onAdd != null && <TextAction label={BW.addAQuote} before="plus" onClick={onAdd} />}
    >
      {budget.quotes.length === 0 ? (
        <p className="desk-line">{BW.noQuotes}</p>
      ) : (
        <Rows>
          {budget.quotes.map((quote) => {
            const scheduled = sum(scheduledFor(budget, quote.vendor.id));

            return (
              <li key={quote.vendor.id}>
                <BudgetRow
                  title={quote.vendor.name}
                  lines={[QW.vendorLine(quote.vendor.category, quote.vendor.contact)]}
                  end={
                    <Amount
                      value={money(quote.amount)}
                      line={
                        <>
                          <DifferenceMark quoted={quote.amount} scheduled={scheduled} />
                          {differenceShort(quote.amount, scheduled, money)}
                        </>
                      }
                    />
                  }
                  to={vendorAt(quote.vendor.id)}
                />
              </li>
            );
          })}
        </Rows>
      )}
    </Block>
  );
}

function DifferenceMark({ quoted, scheduled }: { quoted: number; scheduled: number }) {
  const kind = differenceOf(quoted, scheduled);

  return kind === 'matches' ? (
    <PaidMark />
  ) : (
    <RingMark state={kind === 'short' ? 'overIfAll' : 'over'} />
  );
}

export function PaidMark({ large = false }: { large?: boolean }) {
  return (
    <span className={large ? 'qt-tick is-large' : 'qt-tick'} aria-hidden="true">
      <Glyph name="tick" size={large ? 13 : 9} weight={3.4} />
    </span>
  );
}

function BackLink({ to }: { to: string }) {
  return (
    <Link className="desk-text qt-back" to={to}>
      <Glyph name="back" size={16} weight={2.4} />
      {BW.budget}
    </Link>
  );
}

/** Everything due (sc-87's AC): every unpaid payment, soonest first then by vendor name, each opening its vendor. */
export function EverythingDue({
  due,
  back,
  vendorAt,
  titleRef,
}: {
  due: readonly Due[];
  back: string;
  vendorAt: (id: string) => string;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <BackLink to={back} />
      <PageTitle title={BW.everythingDueTitle} titleRef={titleRef} />
      <div className="qt-list">
        {due.length === 0 ? (
          <p className="desk-line">{BW.nothingDue}</p>
        ) : (
          <Rows>
            {due.map((one) => (
              <li key={one.payment.id}>
                <DueRow due={one} to={vendorAt(one.vendor.id)} />
              </li>
            ))}
          </Rows>
        )}
      </div>
    </>
  );
}

/** A vendor's page: A's card (quoted, what is not scheduled, one step), its Schedule at the left, the quote at the right. */
export function VendorPage({
  event,
  quote,
  budget,
  viewer,
  readOnly,
  guard,
  earlier,
  amending,
  removing,
  notRemoved,
  marked,
  addedPaid,
  deleted,
  back,
  titleRef,
  onEarlier,
  onQuote,
  onAddPayment,
  onMarkPaid,
  onUndo,
  onCancel,
  onRestore,
  onAlreadyMade,
  onAmending,
  onAmended,
  onRemoving,
  onRemove,
}: {
  event: SampleEvent;
  quote: Quote;
  budget: Budget;
  viewer: BudgetViewer;
  readOnly: boolean;
  guard: boolean;
  earlier: boolean;
  amending: Amending | null;
  removing: string | null;
  notRemoved: boolean;
  marked: string | null;
  addedPaid: readonly string[];
  deleted: string | null;
  back: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onEarlier: (open: boolean) => void;
  onQuote: (form: 'revise' | 'correct') => void;
  onAddPayment: () => void;
  onMarkPaid: (payment: Payment) => void;
  onUndo: (id: string) => void;
  onCancel: (payment: Payment) => void;
  onRestore: (id: string) => void;
  onAlreadyMade: () => void;
  onAmending: (next: Amending | null) => void;
  onAmended: (id: string, draft: PaymentDraft) => void;
  onRemoving: (id: string | null) => void;
  onRemove: (id: string) => void;
}) {
  const payments = scheduleOf(budget, quote.vendor.id);
  const scheduled = sum(scheduledFor(budget, quote.vendor.id));
  const late = firstOverdue(budget, quote.vendor.id);
  const { vendor } = quote;

  return (
    <>
      <BackLink to={back} />
      <div className="qt-vendor-top">
        <h1 ref={titleRef} className="bud-title" tabIndex={-1}>
          {viewer.readsVendors ? (
            <Link className="qt-vendor-link" to={directoryAt(vendor.id, viewer.key)}>
              {vendor.name}
            </Link>
          ) : (
            vendor.name
          )}
        </h1>
        <p className="desk-line">{QW.vendorLine(vendor.category, vendor.contact)}</p>
      </div>
      {readOnly && !guard && <ReadOnlyLine />}
      {guard && <p className="desk-note">{SWM.guard}</p>}
      <BudgetCard event={event} label={vendor.name}>
        <GlassTags tags={[{ word: vendor.category }, { word: vendor.contact }]} />
        <OnCard>{QW.quoted}</OnCard>
        <Figure>{whole(quote.amount)}</Figure>
        <OnCard>
          {QW.quotedOn(shortDay(quote.quotedOn), differenceLine(quote.amount, scheduled, cardGap))}
        </OnCard>
        {late != null && (
          <CardStrong>{QW.wasDue(late.what, money(late.amount), shortDay(late.dueOn))}</CardStrong>
        )}
        {!readOnly && (
          <div className="bud-card-foot">
            <CardStep
              label={late != null ? BW.markPaid : QW.addAPayment}
              onClick={() => (late != null ? onMarkPaid(late) : onAddPayment())}
            />
          </div>
        )}
      </BudgetCard>
      <Columns
        left={
          <Block title={QW.schedule}>
            {deleted != null && (
              <p className="pay-deleted" role="status">
                <BinMark />
                {deleted}
              </p>
            )}
            {payments.length === 0 ? (
              <div className="qt-empty">
                <p className="desk-line">{QW.noPayments}</p>
                {!readOnly && (
                  <TextAction label={QW.addAPayment} before="plus" onClick={onAddPayment} />
                )}
              </div>
            ) : (
              <>
                <Rows>
                  {payments.map((one) => (
                    <ScheduleRow
                      key={one.id}
                      payment={one}
                      quote={quote}
                      readOnly={readOnly}
                      amending={amending?.id === one.id ? amending : null}
                      removing={removing === one.id}
                      notRemoved={removing === one.id && notRemoved}
                      lit={marked === one.id}
                      added={addedPaid.includes(one.id)}
                      reader={viewer.name}
                      onMarkPaid={() => onMarkPaid(one)}
                      onUndo={() => onUndo(one.id)}
                      onCancel={() => onCancel(one)}
                      onRestore={() => onRestore(one.id)}
                      onChange={() =>
                        onAmending({ id: one.id, draft: draftOfPayment(one), problems: {} })
                      }
                      onAmending={onAmending}
                      onAmended={(draft) => onAmended(one.id, draft)}
                      onRemoving={(asking) => onRemoving(asking ? one.id : null)}
                      onRemove={() => onRemove(one.id)}
                    />
                  ))}
                </Rows>
                <Rows>
                  <li>
                    <BudgetRow
                      lead={<DifferenceMark quoted={quote.amount} scheduled={scheduled} />}
                      title={differenceLine(quote.amount, scheduled, money)}
                      lines={[QW.quotedScheduled(money(quote.amount), money(scheduled))]}
                    />
                  </li>
                </Rows>
              </>
            )}
            {!readOnly && (
              <div className="pay-made">
                <TextAction label={PW.alreadyMade} before="plus" onClick={onAlreadyMade} />
              </div>
            )}
          </Block>
        }
        right={
          <Block
            title={QW.theQuote}
            action={
              !readOnly && (
                <span className="qt-head-actions">
                  <TextAction label={QW.reviseTheQuote} onClick={() => onQuote('revise')} />
                  <TextAction label={QW.correctTheQuote} onClick={() => onQuote('correct')} />
                </span>
              )
            }
          >
            <Rows>
              <li>
                <BudgetRow title={QW.whatItCovers} lines={[quote.covers]} />
              </li>
              <li>
                <BudgetRow
                  title={QW.quoteNumber}
                  lines={[quote.number === '' ? QW.noQuoteNumber : quote.number]}
                />
              </li>
              <li>
                <BudgetRow title={QW.budgetLines} lines={[linesWords(quote.lines)]} />
              </li>
              {quote.earlier.length > 0 && (
                <li>
                  <BudgetRow
                    title={earlier ? QW.theEarlier : QW.showEarlier}
                    lines={quote.earlier.map((one) =>
                      QW.earlierLine(
                        money(one.amount),
                        shortDay(one.quotedOn),
                        earlier ? (one.number ?? '') : '',
                      ),
                    )}
                    open={earlier}
                    onOpen={() => onEarlier(!earlier)}
                  />
                </li>
              )}
            </Rows>
          </Block>
        }
      />
    </>
  );
}

/** One payment on the Schedule: owed with Mark paid, Change and Remove under it; paid with the tick and who marked it. */
function ScheduleRow({
  payment,
  quote,
  readOnly,
  amending,
  removing,
  notRemoved,
  lit,
  added,
  reader,
  onMarkPaid,
  onUndo,
  onCancel,
  onRestore,
  onChange,
  onAmending,
  onAmended,
  onRemoving,
  onRemove,
}: {
  payment: Payment;
  quote: Quote;
  readOnly: boolean;
  amending: Amending | null;
  removing: boolean;
  notRemoved: boolean;
  lit: boolean;
  added: boolean;
  reader: string;
  onMarkPaid: () => void;
  onUndo: () => void;
  onCancel: () => void;
  onRestore: () => void;
  onChange: () => void;
  onAmending: (next: Amending | null) => void;
  onAmended: (draft: PaymentDraft) => void;
  onRemoving: (asking: boolean) => void;
  onRemove: () => void;
}) {
  const change = useRef<HTMLButtonElement>(null);
  const backToChange = (tries = 10) =>
    window.requestAnimationFrame(() => {
      if (change.current != null) change.current.focus();
      else if (tries > 0) backToChange(tries - 1);
    });

  if (payment.paid != null)
    return (
      <li data-payment={payment.id}>
        <BudgetRow
          lead={<PaidMark large />}
          title={payment.what}
          lines={[
            !added
              ? paidLineOf(payment)
              : payment.paid.by === reader
                ? (readOnly ? PW.addedByYouHeld : PW.addedByYou)(longDay(payment.paid.on))
                : (readOnly ? PW.addedByHeld : PW.addedBy)(
                    longDay(payment.paid.on),
                    payment.paid.by,
                  ),
            ...(payment.paid.reference === '' ? [] : [PW.paidReference(payment.paid.reference)]),
          ]}
          lit={lit}
          end={
            added || !readOnly ? (
              <span className="bud-row-end">
                {added && <Amount value={money(payment.paid.amount)} />}
                {!readOnly && (
                  <button type="button" className="desk-text" onClick={onUndo}>
                    <Glyph name="undo" size={16} weight={2.4} />
                    {BW.undo}
                  </button>
                )}
              </span>
            ) : undefined
          }
        />
      </li>
    );

  if (payment.cancelled != null)
    return (
      <li data-payment={payment.id}>
        <BudgetRow
          lead={<CancelledMark />}
          title={payment.what}
          lines={[cancelledLine(payment)]}
          end={
            readOnly ? undefined : (
              <button type="button" className="desk-text" onClick={onRestore}>
                {PW.restore}
              </button>
            )
          }
        />
      </li>
    );

  if (amending != null)
    return (
      <li data-payment={payment.id}>
        <AmendInPlace
          amending={amending}
          quote={quote}
          onAmending={onAmending}
          onCancel={() => {
            onAmending(null);
            backToChange();
          }}
          onSaved={(draft) => {
            onAmended(draft);
            backToChange();
          }}
        />
      </li>
    );

  return (
    <li data-payment={payment.id}>
      <BudgetRow
        title={payment.what}
        lines={[
          readOnly && overdue(payment)
            ? `${BW.due(shortDay(payment.dueOn))} · ${PW.noLongerChased}`
            : BW.due(shortDay(payment.dueOn)),
        ]}
        tag={overdue(payment) ? <OverdueTag /> : undefined}
        end={<Amount value={money(payment.amount)} />}
      />
      {readOnly ? null : removing ? (
        <AskInRow
          question={QW.removeAsk}
          problem={notRemoved ? QW.notRemoved : null}
          onKeep={() => {
            onRemoving(false);
            backToChange();
          }}
          onGo={onRemove}
        />
      ) : (
        <div className="bud-row-actions">
          <button type="button" className="desk-text" onClick={onMarkPaid}>
            {BW.markPaid}
          </button>
          <button type="button" className="desk-text pay-quiet" onClick={onCancel}>
            {PW.cancelPayment}
          </button>
          <button ref={change} type="button" className="desk-text" onClick={onChange}>
            {QW.change}
          </button>
          <TextAction label={BW.remove} red onClick={() => onRemoving(true)} />
        </div>
      )}
    </li>
  );
}
