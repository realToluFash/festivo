import { type ReactNode, type Ref, useEffect, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { useShell } from '../../components/settingsShell.ts';
import {
  Line,
  RowList,
  RowShapes,
  Section,
  ShapeMark,
  TextAction,
} from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Shown } from '../events/EventsModel.ts';
import {
  type BudgetModel,
  type Ceilings,
  type Ledger,
  type Totals,
  cardThing,
  amountOf,
  canMark,
  categoriesIn,
  LIVE_CHANGE,
  categoryState,
  ceilingRowOf,
  ceilingState,
  days,
  isOverdue,
  money,
  nextDay,
  owed,
  payersOf,
  paymentOf,
  perHeadOf,
  headsOf,
  comparedCeilings,
  planOf,
  onlyErased,
  staffPayErased,
  totalsOf,
  washes,
  whole,
  wholeState,
} from './BudgetModel.ts';
import {
  CEILINGS,
  LEAD,
  LINES,
  type Line as CostLine,
  PAYMENTS,
  TODAY,
  VENDORS,
} from './BudgetSample.ts';
import { BudgetCard, FirstCard } from './BudgetCard.tsx';
import {
  Amount,
  CapsHead,
  CeilingMark,
  InfoLine,
  LiveLine,
  LiveMark,
  MarkWord,
  MoneyRow,
  OverdueTag,
  PageTitle,
  PlanLine,
  RingMark,
  StaleNotice,
  StateTag,
  UndoMark,
} from './BudgetParts.tsx';
import { STAFF_ERASED } from '../staffingErased.ts';
import { W, say } from './BudgetWords.ts';

const WASH_MS = 1600;

export interface HomeActions {
  onStep: (id: string) => void;
  onRow: (id: string) => void;
  rowRef: (id: string) => (node: ViewInstance | null) => void;
  onEverything: () => void;
  onUndo: (id: string, vendor: string) => void;
  onPayers: () => void;
  onRetry: () => void;
  stepRef?: Ref<ViewInstance>;
  ceilingAt?: (y: number) => void;
}

/** The card's one thing: an overdue payment, else the soonest due, in words (budget-a-spec.md §5). */
export function ceilingSentence(
  totals: Totals,
  locale: string,
  limit: number = CEILINGS.whole,
): string {
  const state = ceilingState(limit, totals.settled, totals.ifAll);
  if (state === 'over') return say.over(whole(totals.settled, locale), whole(limit, locale));
  if (state === 'overIf')
    return say.overIf(
      whole(totals.settled, locale),
      whole(totals.ifAll, locale),
      whole(limit, locale),
    );
  return say.within(whole(totals.ifAll, locale), whole(limit, locale));
}

export function cardSays(
  ledger: Ledger,
  totals: Totals,
  locale: string,
  ceilings: Ceilings = CEILINGS,
): { id: string | null; words: string | null } {
  const thing = cardThing(ledger, totals, ceilings);
  if (thing.kind === 'nothing') return { id: null, words: null };
  if (thing.kind === 'notPriced') return { id: null, words: say.notPricedLine(thing.count) };
  if (thing.kind === 'ceiling')
    return { id: null, words: ceilingSentence(totals, locale, ceilings.whole ?? CEILINGS.whole) };
  const next = thing.payment;
  const vendor = VENDORS[next.vendor].name;
  const amount = whole(next.amount, locale);
  const date = days.short(next.due, locale);
  if (isOverdue(next)) return { id: next.id, words: say.overdue(vendor, next.what, amount, date) };
  if (next.due === nextDay(TODAY))
    return { id: next.id, words: say.dueTomorrow(vendor, next.what, amount, date) };
  return { id: next.id, words: say.dueOn(vendor, next.what, amount, date) };
}

/** A changed figure washes Tint for 1.6 s; with Reduce motion it changes at once (sc-85, sc-93). */
export function Wash({
  on,
  onDone,
  children,
}: {
  on: boolean;
  onDone: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!on) return undefined;
    if (reduced) {
      onDone();
      return undefined;
    }
    // A row is on screen before its figure changes, so the wash starts full when the change arrives.
    fade.setValue(1);
    const run = Animated.timing(fade, {
      toValue: 0,
      delay: WASH_MS,
      duration: tokens.motionBase,
      useNativeDriver: true,
    });
    run.start(({ finished }) => {
      if (finished) onDone();
    });
    return () => {
      run.stop();
      fade.setValue(0);
    };
  }, [on, reduced, fade, onDone]);

  return (
    <View>
      <Animated.View pointerEvents="none" style={[styles.wash, { opacity: fade }]} />
      {children}
    </View>
  );
}

const excludesOf = (lines: readonly CostLine[]) =>
  staffPayErased(lines) ? STAFF_ERASED.excludes : undefined;

function PerHead({
  m,
  locale,
  onWashed,
}: {
  m: BudgetModel;
  locale: string;
  onWashed: () => void;
}) {
  const heads = headsOf(m.lines);
  const head = perHeadOf(totalsOf(m.lines), heads);
  const more = excludesOf(m.lines);
  const each = (pence: number) =>
    onlyErased(m.lines) ? STAFF_ERASED.notCounted : money(pence, locale);
  return (
    <Wash on={washes(m, 'perHead')} onDone={onWashed}>
      <RowList
        items={[
          {
            key: 'settled',
            row: (
              <MoneyRow
                title={W.perHeadSettled}
                line={say.coming(heads.settled)}
                more={more}
                value={each(head.settled)}
                quiet
              />
            ),
          },
          {
            key: 'ifAll',
            row: (
              <MoneyRow
                title={W.perHeadIfAll}
                line={say.coming(heads.ifAll)}
                more={more}
                value={each(head.ifAll)}
                quiet
              />
            ),
          },
        ]}
      />
    </Wash>
  );
}

function DueNext({
  m,
  locale,
  count,
  link,
  actions,
}: {
  m: BudgetModel;
  locale: string;
  count: number;
  /** In the head on the iPhone; at the foot in the iPad's narrow column (ux, 7 Nov). */
  link: 'head' | 'foot' | 'none';
  actions: HomeActions;
}) {
  const due = owed(m.ledger);
  const shown = PAYMENTS.filter(
    (payment) => due.includes(payment) || m.marked.includes(payment.id),
  ).slice(0, count);
  const everything = due.length;
  const all =
    link !== 'none' && everything > 0 ? (
      <TextAction
        label={say.everythingDue(everything)}
        after="chevron"
        onPress={actions.onEverything}
        ref={actions.rowRef('everything')}
        testID="budget.everythingDue"
      />
    ) : null;

  return (
    <Section title={W.dueNext} right={link === 'head' ? all : undefined}>
      {shown.length === 0 ? (
        <Line text={W.nothingDue} />
      ) : (
        <RowList
          items={shown.map((payment) => {
            const vendor = VENDORS[payment.vendor].name;
            const marked = m.marked.includes(payment.id);
            const paid = m.ledger.paid[payment.id];
            return {
              key: payment.id,
              selected: marked,
              row: marked ? (
                <MoneyRow
                  title={vendor}
                  line={say.markedPaid(
                    money(paid?.amount ?? payment.amount, locale),
                    days.long(paid?.on ?? TODAY, locale),
                  )}
                  lead={<ShapeMark kind="yes" side={22} ink={tokens.colorInkOnDark} />}
                  lit
                  action={
                    canMark(m) ? (
                      <TextAction
                        label={W.undo}
                        renderMark={(ink) => <UndoMark ink={ink} />}
                        onPress={() => actions.onUndo(payment.id, vendor)}
                        accessibilityLabel={`${W.undo}, ${vendor}`}
                        testID={`budget.undo.${payment.id}`}
                      />
                    ) : undefined
                  }
                  testID={`budget.due.${payment.id}`}
                />
              ) : (
                <MoneyRow
                  ref={actions.rowRef(payment.id)}
                  title={vendor}
                  tag={
                    isOverdue(payment)
                      ? { node: <OverdueTag word={W.overdue} />, word: W.overdue }
                      : undefined
                  }
                  line={
                    m.vendors === 'readOnly' && isOverdue(payment)
                      ? `${say.dueLine(payment.what, days.short(payment.due, locale))} · ${W.noLongerChased}`
                      : say.dueLine(payment.what, days.short(payment.due, locale))
                  }
                  value={money(payment.amount, locale)}
                  opens={canMark(m)}
                  hint={canMark(m) ? W.markPaid : undefined}
                  onPress={canMark(m) ? () => actions.onRow(payment.id) : undefined}
                  testID={`budget.due.${payment.id}`}
                />
              ),
            };
          })}
        />
      )}
      {link === 'foot' && all}
    </Section>
  );
}

function Ceiling({
  m,
  locale,
  onWashed,
  onLayout,
}: {
  m: BudgetModel;
  locale: string;
  onWashed: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const totals = totalsOf(m.lines);
  const limit = m.ceilings.whole;
  if (limit == null) return null;
  if (staffPayErased(m.lines))
    return (
      <View onLayout={onLayout}>
        <Section title={W.ceiling}>
          <MoneyRow
            title={ceilingRowOf(limit, locale)}
            line={STAFF_ERASED.notCompared}
            testID="budget.ceiling"
          />
        </Section>
      </View>
    );
  const state = ceilingState(limit, totals.settled, totals.ifAll);
  const sentence = ceilingSentence(totals, locale, limit);

  return (
    <View onLayout={onLayout}>
      <Section title={W.ceiling}>
        <Wash on={washes(m, 'ceiling')} onDone={onWashed}>
          <MoneyRow
            title={ceilingRowOf(limit, locale)}
            line={sentence}
            lead={
              <CeilingMark
                state={state}
                side={22}
                ink={state === 'within' ? tokens.colorInkSecondary : tokens.colorAttentionText}
              />
            }
            tag={{ node: null, word: say.state(state) }}
            trail={<StateTag state={state} />}
            testID="budget.ceiling"
          />
        </Wash>
      </Section>
    </View>
  );
}

function AgainstPlan({
  m,
  locale,
  onWashed,
}: {
  m: BudgetModel;
  locale: string;
  onWashed: () => void;
}) {
  const totals = totalsOf(m.lines);
  const plan = planOf(m.ledger, totals);
  const rows: [string, string, string | undefined, (string | undefined)?][] = [
    [
      W.planned,
      onlyErased(m.lines) ? STAFF_ERASED.notCounted : money(plan.planned, locale),
      totals.notPriced > 0 ? say.notPriced(totals.notPriced) : undefined,
      excludesOf(m.lines),
    ],
    [W.committed, money(plan.committed, locale), W.whatQuoted],
    [W.paid, money(plan.paid, locale), say.paymentsMarked(plan.paidCount)],
    [
      W.stillToPay,
      money(plan.stillToPay, locale),
      say.paymentsScheduled(plan.scheduledCount),
      plan.notScheduled > 0 ? say.notScheduled(money(plan.notScheduled, locale)) : undefined,
    ],
  ];

  return (
    <Section title={W.againstPlan}>
      <RowList
        items={rows.map(([title, value, line, more]) => ({
          key: title,
          row: (
            <Wash on={washes(m, 'totals') && title === W.planned} onDone={onWashed}>
              <MoneyRow
                title={title}
                line={line}
                more={more}
                value={value}
                quiet
                testID={`budget.plan.${title}`}
              />
            </Wash>
          ),
        }))}
      />
    </Section>
  );
}

function WhoIsPaying({
  m,
  locale,
  onPayers,
}: {
  m: BudgetModel;
  locale: string;
  onPayers: () => void;
}) {
  const payers = payersOf(m.lines, m.payerList);
  const line =
    m.payers === 'none'
      ? W.noPayersYet
      : m.payers === 'noCosts' || payers.noPayerCosts === 0
        ? say.payers(m.payerList.length)
        : say.payersLine(m.payerList.length, whole(payers.noPayer, locale));

  return (
    <Section title={W.whoIsPaying}>
      <MoneyRow
        title={W.whoIsPaying}
        line={line}
        opens
        onPress={onPayers}
        testID="budget.whoIsPaying"
      />
    </Section>
  );
}

function costLine(line: CostLine, locale: string): string {
  if (line.erased) return STAFF_ERASED.pay;
  const amount = amountOf(line);
  if (amount.kind === 'notPriced') return W.noPriceYet;
  const rate =
    line.basis === 'fixed' || line.rate == null
      ? null
      : say.rate(money(line.rate, locale), line.basis);
  if (amount.kind === 'nothingYet') return say.nothingYetLine(rate ?? '', line.source);
  if (rate == null) return W.aFixedAmount;
  return say.quantity(rate, line.settled, line.source);
}

function Costs({ m, locale, onWashed }: { m: BudgetModel; locale: string; onWashed: () => void }) {
  return (
    <Section title={W.costs}>
      {categoriesIn(m.lines).map((category) => {
        const state = categoryState(category, m.lines, m.ceilings);
        const limit = m.ceilings.categories[category];
        const erased = staffPayErased(m.lines.filter((line) => line.category === category));
        return (
          <View key={category}>
            <CapsHead
              title={category}
              right={
                state != null ? (
                  <StateTag state={state} />
                ) : erased && limit != null ? (
                  <Text size={13} weight="semibold" style={styles.ceiling}>
                    {STAFF_ERASED.ceiling(whole(limit, locale))}
                  </Text>
                ) : undefined
              }
            />
            <RowList
              items={m.lines
                .filter((line) => line.category === category)
                .map((line) => {
                  const amount = amountOf(line);
                  const trail =
                    amount.kind === 'notPriced' ? (
                      <MarkWord
                        mark={<RingMark dashed ink={tokens.colorInkSecondary} />}
                        word={W.notPriced}
                      />
                    ) : amount.kind === 'nothingYet' ? (
                      <MarkWord
                        mark={<RingMark ink={tokens.colorInkSecondary} />}
                        word={W.notCounted}
                      />
                    ) : (
                      <Amount text={money(amount.settled, locale)} />
                    );
                  const value =
                    amount.kind === 'priced'
                      ? money(amount.settled, locale)
                      : amount.kind === 'notPriced'
                        ? W.notPriced
                        : W.notCounted;
                  return {
                    key: line.key,
                    row: (
                      <Wash
                        on={washes(m, 'totals') && line.key === LIVE_CHANGE.line}
                        onDone={onWashed}
                      >
                        <MoneyRow
                          title={line.name}
                          line={costLine(line, locale)}
                          value={value}
                          trail={trail}
                          testID={`budget.cost.${line.key}`}
                        />
                      </Wash>
                    ),
                  };
                })}
            />
          </View>
        );
      })}
    </Section>
  );
}

/** sc-93's Budget in A: the title, the card, then flat rows in the spec's reading order. */
export function BudgetHome({
  m,
  event,
  locale,
  actions,
  onWashed,
}: {
  m: BudgetModel;
  event: Shown;
  locale: string;
  actions: HomeActions;
  onWashed: () => void;
}) {
  const { layout } = useShell();
  const big = useAccessibilitySizes();
  const phone = layout === 'phone';
  // At the accessibility sizes the iPad's narrow column breaks words, so its blocks stack as the phone's do.
  const stacked = phone || big;
  const title = (
    <PageTitle
      title={W.budget}
      line={phone ? event.name : undefined}
      right={m.showLive && m.link === 'live' ? <LiveMark word={W.live} /> : undefined}
    />
  );
  const live = m.liveLine ? <LiveLine words={m.liveSays ?? liveWords(m.lines, locale)} /> : null;
  const news = m.news == null ? null : <LiveLine words={m.news} />;

  if (m.figures === 'never')
    return (
      <>
        {title}
        <Line text={W.neverLoaded} size={16} />
      </>
    );

  if (m.figures === 'loading')
    return (
      <>
        {title}
        <View style={styles.sunk} />
        <Line text={W.loading} />
        <RowShapes count={4} />
      </>
    );

  if (!m.costs)
    return (
      <>
        {title}
        <FirstCard event={event} />
        <WhoIsPaying m={m} locale={locale} onPayers={actions.onPayers} />
      </>
    );

  const totals = totalsOf(m.lines);
  const ceilings = comparedCeilings(m.ceilings, m.lines);
  const next = canMark(m) ? cardSays(m.ledger, totals, locale, ceilings) : null;
  const nextId = next?.id ?? null;
  const card = (
    <BudgetCard
      event={event}
      state={wholeState(ceilings, totals)}
      notPriced={totals.notPriced}
      excludes={excludesOf(m.lines) ?? null}
      none={onlyErased(m.lines)}
      low={whole(totals.settled, locale)}
      high={whole(totals.ifAll, locale)}
      says={next?.words ?? null}
      step={
        nextId == null
          ? null
          : {
              label: W.markPaid,
              onPress: () => actions.onStep(nextId),
              ...(actions.stepRef == null ? {} : { ref: actions.stepRef }),
            }
      }
    />
  );
  const notices = (
    <>
      <StaleNotice link={m.link} of="figures" onRetry={actions.onRetry} />
    </>
  );
  const after = (
    <>
      {m.link === 'offline' && <InfoLine text={W.markingNeedsConnection} />}
      {(m.link === 'failed' || m.link === 'retrying') && <InfoLine text={W.markingWhenCurrent} />}
      {m.vendors === 'readOnly' && <PlanLine text={W.readOnly} />}
    </>
  );
  const ceilingAt = (event: LayoutChangeEvent) => actions.ceilingAt?.(event.nativeEvent.layout.y);

  if (stacked)
    return (
      <>
        {title}
        {live}
        {notices}
        {card}
        {news}
        {after}
        <PerHead m={m} locale={locale} onWashed={onWashed} />
        <DueNext
          m={m}
          locale={locale}
          count={phone ? 3 : 2}
          link={m.vendors === 'on' ? 'head' : 'none'}
          actions={actions}
        />
        <Ceiling
          m={m}
          locale={locale}
          onWashed={onWashed}
          {...(phone ? { onLayout: ceilingAt } : {})}
        />
        <AgainstPlan m={m} locale={locale} onWashed={onWashed} />
        <WhoIsPaying m={m} locale={locale} onPayers={actions.onPayers} />
        <Costs m={m} locale={locale} onWashed={onWashed} />
      </>
    );

  const side = layout === 'landscape';
  return (
    <>
      {title}
      {live}
      {notices}
      {card}
      {news}
      {after}
      <View style={[styles.columns, { gap: side ? tokens.space5xl : tokens.space3xl }]}>
        <View style={[styles.right, { width: side ? 340 : 306 }]}>
          <PerHead m={m} locale={locale} onWashed={onWashed} />
          <Ceiling m={m} locale={locale} onWashed={onWashed} />
          <DueNext
            m={m}
            locale={locale}
            count={2}
            link={m.vendors === 'on' ? 'foot' : 'none'}
            actions={actions}
          />
          <AgainstPlan m={m} locale={locale} onWashed={onWashed} />
          <WhoIsPaying m={m} locale={locale} onPayers={actions.onPayers} />
        </View>
        <View style={styles.left}>
          <Costs m={m} locale={locale} onWashed={onWashed} />
        </View>
      </View>
    </>
  );
}

/** sc-85's live line, what changed and by how much, as the colleague's rate arrives. */
export function liveWords(lines: readonly CostLine[], locale: string): string {
  const line = LINES.find((one) => one.key === LIVE_CHANGE.line);
  const before = totalsOf(LINES).settled;
  const after = totalsOf(lines).settled;
  const rate = say.rate(money(LIVE_CHANGE.to, locale), 'perHead');
  return say.rateChanged(
    LEAD,
    line?.name ?? '',
    rate,
    money(Math.abs(after - before), locale),
    after >= before,
  );
}

export function paymentVendor(id: string): string {
  return VENDORS[paymentOf(id).vendor].name;
}

const styles = StyleSheet.create({
  wash: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: -10,
    right: -10,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  ceiling: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
  sunk: { height: 200, borderRadius: 26, backgroundColor: tokens.colorNeutralFill },
  columns: { flexDirection: 'row-reverse', alignItems: 'flex-start' },
  right: { gap: 18 },
  left: { flex: 1, minWidth: 0, gap: 18 },
});
