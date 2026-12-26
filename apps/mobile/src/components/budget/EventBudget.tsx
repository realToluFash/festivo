import {
  ApiError,
  type BudgetLine,
  type DuePayment,
  type OrganisationEvent,
  type Payer,
  VENDOR_CATEGORIES,
} from '@soirely/api-client';
import {
  type EventPhase,
  categoriesOf,
  ceilingSentence,
  ceilingStateWord,
  lineState,
  liveWords,
  minorMoney,
  paymentRefusal,
  rowLine,
  wallDay,
  wholeMoney,
} from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../../api.ts';

import { dateLocale } from '../../i18n/index.ts';
import { budgetAsOf } from '../../kit/budgetAge.ts';
import { type Moved, movedOf } from '../../kit/budgetLive.ts';
import type { BudgetFigures } from '../../kit/budgetStore.ts';
import {
  type VendorsGate,
  budgetWords,
  cardPayment,
  cardSentence,
  comparedOf,
  dayWords,
  dueSoonestFirst,
  excludesStaffPay,
  figureLine,
  perHeadWords,
  planRows,
  rangeWords,
  staleOf,
  vendorsGate,
} from '../../kit/budgetView.ts';
import { sidebarCardOf } from '../../kit/eventTop.ts';
import { type BudgetPage, pageAfter, pageKeyOf, payersNews } from '../../kit/payersView.ts';
import { failureWords, refusalWords, undoFailure } from '../../kit/markPaid.ts';
import { type BudgetSeen, useBudget } from '../../kit/useBudget.ts';
import type { Shown } from '../../kit/eventsList.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { PaneTitleRow } from '../PaneTitleRow.tsx';
import { bodyEdges } from '../bodyEdges.ts';
import { CardBackdrop } from '../EventCard.tsx';
import { OverTabs } from '../FrameOverlay.tsx';
import { readOut } from '../ReadOut.tsx';
import type { PageBack } from '../messages/EventMessages.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Screen } from '../Screen.tsx';
import { phoneTabBarClearance } from '../TodayCover.tsx';
import {
  CardSays,
  FailedBlock,
  GlassTag,
  Line,
  LoadingBlock,
  OnCard,
  RowList,
  Section,
  ShapeMark,
  SummaryCard,
  TextAction,
} from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { BodyTitle } from '../Title.tsx';
import { PAGE_TITLE, pageTitle } from '../topTitle.ts';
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
  PlanLine,
  RingMark,
  StateTag,
  Strip,
  UndoMark,
  Wash,
} from './BudgetParts.tsx';
import { DueNow } from './DueNow.tsx';
import { MarkPaid, type MarkOpen, type MarkSent } from './MarkPaid.tsx';
import { PayerDetail, PayersRow, type PayersWash, WhoIsPaying } from './Payers.tsx';
import { type PayerSends, SendBar, usePayerSends } from './PayerSend.tsx';

interface Marked {
  payment: DuePayment;
  amount: string;
  paidOn: string;
  failed?: string | undefined;
}

/** Mark paid and its Undo, offered only with vendors, budget.manage and figures that are live. */
interface Marks {
  can: boolean;
  marked: readonly Marked[];
  open: (payment: DuePayment) => void;
  undo: (payment: DuePayment) => void;
  rowRef: (id: string) => (node: ViewInstance | null) => void;
  everything: () => void;
}

/** What the last change saved elsewhere moved, washed for a moment, and its line. */
interface News {
  seq: number;
  moved: Moved;
  words: string | null;
  said: boolean;
  /** The same change as Who is paying says it: whose share moved, and by how much. */
  payers: { words: string | null; wash: PayersWash };
  /** The page it arrived on, where it washes and is read out; null once that page is left, so no page replays it. */
  on: string | null;
}

export interface BudgetBack extends PageBack {
  /** Budget chosen again in the event's nav: the tab itself, from either page. */
  toTab: () => void;
}

const FIGURE: Record<LayoutKind, number> = { phone: 30, tabletPortrait: 32, tabletLandscape: 34 };

/** The event's Budget in the app (sc-93), read-mostly on purpose: the range now and what is due, at the venue; everything that edits lives on the web. */
export function EventBudget({
  event,
  phase,
  kind,
  now,
  titleRef,
  onEventStale,
  opensPayers = false,
  onBack,
  opensDue = false,
  onDueOpened,
}: {
  event: OrganisationEvent;
  phase: EventPhase | null;
  kind: LayoutKind;
  now: Date;
  titleRef: RefObject<TextHandle | null>;
  onEventStale: () => void;
  /** Opened by a link to Who is paying. */
  opensPayers?: boolean;
  /** Who is paying's way back, which the frame draws as Messages' is. */
  onBack: (back: BudgetBack | null) => void;
  /** Opened by a reminder's Everything due on <event>: Everything due opens once there is one (sc-102309). */
  opensDue?: boolean;
  onDueOpened?: () => void;
}) {
  const { t } = useTranslation();
  const { seen, retry } = useBudget(event);
  const [page, setPage] = useState<BudgetPage>(() =>
    opensPayers ? { kind: 'payers' } : { kind: 'tab' },
  );
  /** The payer removed on the web while their page was open, said on the list until it is left. */
  const [removed, setRemoved] = useState<string | null>(null);
  const locale = dateLocale();
  const phone = kind === 'phone';
  const shown = sidebarCardOf(event, phase);
  const [opened, setOpened] = useState<MarkOpen | null>(null);
  const [marked, setMarked] = useState<readonly Marked[]>([]);
  const [due, setDue] = useState<{ id: number; payments: readonly DuePayment[] } | null>(null);
  const [news, setNews] = useState<News | null>(null);
  const change = seen.kind === 'shown' ? seen.change : undefined;
  const changed = seen.kind === 'shown' ? seen.figures : null;
  const rows = useRef<Partial<Record<string, ViewInstance | null>>>({});
  const from = useRef('card');
  /** Every line shown here, so one back from the web's Undo reads as put back, not added. */
  const [known] = useState(() => new Set<string>());
  const opener = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return rows.current[from.current] ?? null;
      },
    }),
    [],
  );

  const refused = seen.kind === 'refused';
  useEffect(() => {
    if (refused) onEventStale();
  }, [refused, onEventStale]);

  // The saved line and its Undo stay until the person leaves the tab or the app goes to the background; no timer (WCAG 2.2 SC 2.2.1).
  useEffect(() => {
    const away = AppState.addEventListener('change', (next) => {
      if (next === 'background') setMarked([]);
    });
    return () => away.remove();
  }, []);

  const pageKey = pageKeyOf(page);
  // A change saved elsewhere: what moved washes, and one line names it, read out as it arrives (Decided, 7 Dec 2026).
  if (change != null && changed != null && change.seq !== news?.seq) {
    for (const line of change.was.budget.lines) known.add(line.id);
    const moved = movedOf(change.was, changed);
    const words = liveWords(budgetWords(t), change.was.budget, changed.budget, locale, known);
    const payers = payersNews(t, change.was.payers, changed.payers, locale);
    setNews({
      seq: change.seq,
      moved,
      words: words ?? news?.words ?? null,
      said: words != null,
      payers: {
        words: payers.words ?? news?.payers.words ?? null,
        wash: { seq: change.seq, ids: payers.ids },
      },
      on: pageKey,
    });
  } else if (news?.on != null && news.on !== pageKey) setNews({ ...news, on: null });
  const fresh = news?.on === pageKey ? news : null;
  for (const line of changed?.budget.lines ?? []) known.add(line.id);
  const onTab = page.kind === 'tab';
  useEffect(() => {
    if (fresh == null) return;
    if (!onTab) {
      if (fresh.payers.words != null && fresh.payers.wash.ids.size > 0) readOut(fresh.payers.words);
      return;
    }
    if (fresh.said && fresh.words != null) readOut(fresh.words);
  }, [fresh, onTab]);

  const payerList = seen.kind === 'shown' ? seen.figures.payers.payers : null;
  const openPayer =
    page.kind === 'payer' ? (payerList?.find((one) => one.id === page.id) ?? null) : null;
  const after = pageAfter(page, payerList);
  if (after != null) {
    if (after.removed != null) setRemoved(after.removed);
    setPage(after.page);
  }

  useEffect(() => {
    const toTab = () => {
      setRemoved(null);
      setPage({ kind: 'tab' });
    };
    onBack(
      page.kind === 'tab'
        ? null
        : page.kind === 'payers'
          ? { label: t('eventNav.budget'), go: toTab, toTab, ownBar: false }
          : {
              label: t('eventBudget.payers.title'),
              go: () => setPage({ kind: 'payers' }),
              toTab,
              ownBar: false,
            },
    );
  }, [page.kind, onBack, t]);
  useEffect(() => () => onBack(null), [onBack]);

  const firstPage = useRef(true);
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    moveScreenReaderFocus(titleRef.current);
  }, [pageKey, titleRef]);

  const figures = seen.kind === 'shown' ? seen.figures : null;
  const notUpdated = seen.kind === 'shown' && seen.failed === true;
  const currency = figures?.quotes.currency ?? '';
  const timeZone = figures?.quotes.timeZone || event.timeZone || 'UTC';
  const today = wallDay(now, timeZone);
  const sends = usePayerSends({
    eventId: event.id,
    eventName: event.name,
    live: seen.kind === 'shown' && seen.live,
    notUpdated,
    timeZone,
    locale,
    retry,
  });
  const insets = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(0);
  const can =
    seen.kind === 'shown' &&
    seen.live &&
    figures != null &&
    vendorsGate(figures.plan, figures.quotes) === 'on' &&
    event.permissions.includes('budget.manage');

  const onMark = (sent: MarkSent, sendingSaid: () => Promise<void>) => {
    if (opened == null) return;
    const { payment } = opened;
    setOpened({ ...opened, phase: 'sending' });
    api.markPaid(event.id, payment.id, { ...sent, currency }).then(
      async () => {
        await sendingSaid();
        setOpened(null);
        setMarked((was) => [
          ...was.filter((one) => one.payment.id !== payment.id),
          { payment, amount: sent.amount, paidOn: sent.paidOn },
        ]);
        readOut(
          t('eventBudget.mark.saved', {
            amount: minorMoney(sent.amount, currency, locale),
            day: dayWords(sent.paidOn, locale, true),
          }),
        );
        retry();
      },
      async (error: unknown) => {
        const refusal = paymentRefusal(error instanceof ApiError ? error : null);
        if (refusal == null) {
          setOpened({ payment, phase: 'form', refusal: failureWords(t, error) });
          return;
        }
        await sendingSaid();
        const name = new Intl.DisplayNames([locale], { type: 'currency' }).of(currency) ?? currency;
        setOpened({ payment, phase: 'refused', refusal: refusalWords(t, refusal, error, name) });
        retry();
      },
    );
  };

  const marks: Marks = {
    can,
    marked,
    open: (payment) => {
      from.current = rows.current[payment.id] == null ? 'card' : payment.id;
      setOpened({ payment, phase: 'form', refusal: null });
    },
    undo: (payment) => {
      api.undoPaid(event.id, payment.id).then(
        () => {
          setMarked((was) => was.filter((one) => one.payment.id !== payment.id));
          readOut(
            t('eventBudget.mark.unmarked', {
              vendor: payment.vendor,
              what: payment.description,
            }),
          );
          retry();
        },
        (error: unknown) => {
          const name =
            new Intl.DisplayNames([locale], { type: 'currency' }).of(currency) ?? currency;
          const failed = undoFailure(t, error, name);
          setMarked((was) =>
            was.map((one) => (one.payment.id === payment.id ? { ...one, failed } : one)),
          );
          readOut(failed);
        },
      );
    },
    rowRef: (id) => (node) => {
      rows.current[id] = node;
    },
    everything: () => {
      if (figures == null) return;
      from.current = 'everything';
      setDue((was) => ({ id: (was?.id ?? 0) + 1, payments: dueSoonestFirst(figures.quotes.due) }));
    },
  };

  const everythingOffered =
    figures != null &&
    vendorsGate(figures.plan, figures.quotes) === 'on' &&
    figures.quotes.due.length > 0;
  const openDue = useEffectEvent(() => {
    if (everythingOffered) marks.everything();
    onDueOpened?.();
  });
  const dueAsked = opensDue && figures != null;
  useEffect(() => {
    if (dueAsked) openDue();
  }, [dueAsked]);

  const pageTitleWords =
    page.kind === 'tab'
      ? t('eventNav.budget')
      : page.kind === 'payers'
        ? t('eventBudget.payers.title')
        : (openPayer?.name ?? page.name);
  const heading = (
    <View style={[styles.heading, !phone && styles.tabletHeading]}>
      <PaneTitleRow
        title={
          <BodyTitle
            size={PAGE_TITLE}
            line={1.12}
            accessibilityRole="header"
            ref={titleRef}
            style={[pageTitle, styles.grow]}
          >
            {pageTitleWords}
          </BodyTitle>
        }
        words={pageTitleWords}
        size={PAGE_TITLE}
        titleStyle={pageTitle}
        beside={
          seen.kind === 'shown' &&
          seen.live &&
          seen.liveMark === true && <LiveMark word={t('eventBudget.liveMark')} />
        }
        gap={tokens.spaceMd}
        rowStyle={styles.titleRow}
        testID="budget.titleRow"
      />
      {phone && onTab && (
        <Text size={15} weight="medium" style={styles.secondary}>
          {event.name}
        </Text>
      )}
    </View>
  );

  const bar =
    phone && openPayer != null && ['first', 'again'].includes(sends.offer(openPayer)) ? (
      <OverTabs>
        <View
          style={[styles.sendBar, { bottom: phoneTabBarClearance(insets.bottom) + tokens.spaceMd }]}
          onLayout={(layout) => setBarHeight(layout.nativeEvent.layout.height)}
        >
          <SendBar sends={sends} payer={openPayer} />
        </View>
      </OverTabs>
    ) : null;

  return (
    <>
      <Screen key={pageKey} edges={bodyEdges(kind)} contentStyle={styles[kind]}>
        {heading}
        {seen.kind === 'shown' && (onTab ? news?.words : news?.payers.words) != null && (
          <LiveLine words={(onTab ? news?.words : news?.payers.words) ?? ''} />
        )}
        <Body
          seen={seen}
          retry={retry}
          event={event}
          shown={shown}
          kind={kind}
          now={now}
          locale={locale}
          marks={marks}
          news={fresh}
          page={page.kind === 'payer' && openPayer == null ? { kind: 'payers' } : page}
          openPayer={openPayer}
          removed={removed}
          sends={sends}
          onPayers={() => setPage({ kind: 'payers' })}
          onPayer={(payer) => {
            setRemoved(null);
            setPage({ kind: 'payer', id: payer.id, name: payer.name });
          }}
        />
        {bar != null && <View style={{ height: barHeight + tokens.spaceMd }} />}
      </Screen>
      {bar}
      <MarkPaid
        open={can || opened?.phase !== 'form' ? opened : null}
        kind={kind}
        opener={opener}
        eventName={event.name}
        currency={currency}
        today={today}
        locale={locale}
        onClose={() => setOpened(null)}
        onMark={onMark}
      />
      {figures != null && (
        <DueNow
          rows={due}
          eventId={event.id}
          eventName={event.name}
          quotes={figures.quotes}
          can={can}
          live={seen.kind === 'shown' && seen.live}
          getting={seen.kind === 'shown' && seen.getting}
          failed={notUpdated}
          asOf={budgetAsOf(t, figures.at, now, locale, { notUpdated, of: 'payments' })}
          currency={currency}
          today={today}
          locale={locale}
          kind={kind}
          opener={opener}
          onClose={() => setDue(null)}
          retry={retry}
        />
      )}
    </>
  );
}

function Body({
  seen,
  retry,
  event,
  shown,
  kind,
  now,
  locale,
  marks,
  news,
  page,
  openPayer,
  removed,
  sends,
  onPayers,
  onPayer,
}: {
  seen: BudgetSeen;
  retry: () => void;
  event: OrganisationEvent;
  shown: Shown | null;
  kind: LayoutKind;
  now: Date;
  locale: string;
  marks: Marks;
  news: News | null;
  page: BudgetPage;
  openPayer: Payer | null;
  removed: string | null;
  sends: PayerSends;
  onPayers: () => void;
  onPayer: (payer: Payer) => void;
}) {
  const { t } = useTranslation();
  const big = useAccessibilitySizes();
  const washOf = (moved: (one: Moved) => boolean) =>
    news != null && moved(news.moved) ? news.seq : null;

  if (seen.kind === 'loading' || seen.kind === 'refused')
    return (
      <LoadingBlock
        words={t(page.kind === 'tab' ? 'eventBudget.loading' : 'eventBudget.payers.loading')}
      />
    );
  if (seen.kind === 'never') return <Line text={t('eventBudget.neverLoaded')} size={16} />;
  if (seen.kind === 'failed')
    return (
      <FailedBlock
        title={t('eventBudget.failed')}
        line={t('eventBudget.failedLine')}
        onRetry={retry}
        testID="budget.failed.retry"
      />
    );

  const { figures } = seen;
  const stale = staleOf(seen);
  const gate = vendorsGate(figures.plan, figures.quotes);
  const notices = stale != null && (
    <>
      <Strip
        words={budgetAsOf(t, figures.at, now, locale, {
          notUpdated: stale.notUpdated,
          of: 'figures',
        })}
      />
      {stale.tryAgain && (
        <TextAction label={t('frame.tryAgain')} onPress={retry} testID="budget.figures.tryAgain" />
      )}
      {stale.getting && <InfoLine text={t('eventBudget.reconnecting')} glyph="refresh" status />}
    </>
  );

  if (page.kind === 'payer' && openPayer != null)
    return (
      <PayerDetail
        figures={figures}
        payer={openPayer}
        shown={shown}
        locale={locale}
        notices={notices}
        wash={news?.payers.wash ?? null}
        sends={sends}
      />
    );
  if (page.kind !== 'tab')
    return (
      <WhoIsPaying
        figures={figures}
        shown={shown}
        kind={kind}
        locale={locale}
        notices={notices}
        removed={removed}
        wash={news?.payers.wash ?? null}
        sends={sends}
        onPayer={onPayer}
      />
    );
  const payersRow = <PayersRow figures={figures} locale={locale} onOpen={onPayers} />;

  if (figures.budget.lines.length === 0)
    return (
      <>
        {notices}
        <SummaryCard
          size={kind === 'phone' ? 'page' : 'wide'}
          height={200}
          backdrop={shown == null ? undefined : <CardBackdrop event={shown} />}
          testID="budget.card"
        >
          <CardSays text={t('eventBudget.noCosts')} heading />
          <OnCard text={t('eventBudget.costsOnComputer')} />
        </SummaryCard>
        {payersRow}
      </>
    );

  const card = (
    <BudgetCard
      figures={figures}
      shown={shown}
      kind={kind}
      now={now}
      locale={locale}
      marks={marks}
    />
  );
  const after = (
    <>
      {stale != null && gate !== 'without' && (
        <InfoLine
          text={t(
            stale.notUpdated
              ? 'eventBudget.markingWhenCurrent'
              : 'eventBudget.markingNeedsConnection',
          )}
        />
      )}
      {gate === 'readOnly' && <PlanLine text={t('eventBudget.readOnly')} />}
    </>
  );
  const stacked = kind === 'phone' || big;
  const perHead = (
    <Wash on={washOf((one) => one.perHead)}>
      <PerHead figures={figures} locale={locale} />
    </Wash>
  );
  const due =
    gate === 'without' ? null : (
      <DueNext
        figures={figures}
        gate={gate}
        locale={locale}
        count={kind === 'phone' ? 3 : 2}
        marks={marks}
        everything={gate === 'on' ? (stacked ? 'head' : 'foot') : 'none'}
        wash={washOf((one) => one.due)}
      />
    );
  const plan = <AgainstPlan figures={figures} locale={locale} wash={washOf((one) => one.plan)} />;
  const ceiling = <Ceiling figures={figures} locale={locale} wash={washOf((one) => one.ceiling)} />;
  const costs = (
    <Costs figures={figures} locale={locale} moved={news?.moved} seq={news?.seq ?? null} />
  );

  if (stacked)
    return (
      <>
        {notices}
        {card}
        {after}
        {perHead}
        {due}
        {ceiling}
        {plan}
        {payersRow}
        {costs}
      </>
    );

  const side = kind === 'tabletLandscape';
  return (
    <>
      {notices}
      {card}
      {after}
      <View style={[styles.columns, { gap: side ? tokens.space5xl : tokens.space3xl }]}>
        <View style={[styles.right, { width: side ? 340 : 306 }]}>
          {perHead}
          {ceiling}
          {due}
          {plan}
          {payersRow}
        </View>
        <View style={styles.left}>{costs}</View>
      </View>
    </>
  );
}

/** The card's one thing, as the demo's: a payment due with its Mark paid; early on, what is not priced; said only while Mark paid can be offered. */
function BudgetCard({
  figures,
  shown,
  kind,
  now,
  locale,
  marks,
}: {
  figures: BudgetFigures;
  shown: Shown | null;
  kind: LayoutKind;
  now: Date;
  locale: string;
  marks: Marks;
}) {
  const { t } = useTranslation();
  const { budget, quotes } = figures;
  const next = marks.can ? cardPayment(quotes.due) : null;
  const early = quotes.quotes.every((quote) => quote.payments.length === 0);
  const compared = comparedOf(budget.ceiling.whole);
  const says = !marks.can
    ? null
    : next != null
      ? cardSentence(t, next, budget.currency, locale, wallDay(now, quotes.timeZone || 'UTC'))
      : early && budget.notPriced > 0
        ? t('eventBudget.card.notPriced', { count: budget.notPriced })
        : compared != null
          ? ceilingSentence(budgetWords(t), compared, budget.currency, locale)
          : null;
  const line = figureLine(t, budget, locale);
  const excludes = excludesStaffPay(t, budget);

  return (
    <SummaryCard
      size={kind === 'phone' ? 'page' : 'wide'}
      height={200}
      backdrop={shown == null ? undefined : <CardBackdrop event={shown} />}
      step={
        next == null
          ? null
          : {
              label: t('eventBudget.markPaid'),
              onPress: () => marks.open(next),
              ref: marks.rowRef('card'),
              testID: 'budget.card.step',
            }
      }
      testID="budget.card"
    >
      {(budget.notPriced > 0 || compared != null) && (
        <View style={styles.tags}>
          {compared != null && (
            <GlassTag
              word={ceilingStateWord(budgetWords(t), compared.state)}
              shape={<CeilingMark state={compared.state} side={13} ink={tokens.colorInkOnDark} />}
              testID="budget.card.ceiling"
            />
          )}
          {budget.notPriced > 0 && (
            <GlassTag
              word={t('eventBudget.notPricedCount', { count: budget.notPriced })}
              shape={<RingMark dashed side={13} ink={tokens.colorInkOnDark} />}
              testID="budget.card.notPriced"
            />
          )}
        </View>
      )}
      <CardSays text={rangeWords(t, budget, locale)} size={FIGURE[kind]} heading />
      {line != null && <OnCard text={line} />}
      {excludes != null && <OnCard text={excludes} />}
      {says != null && <OnCard text={says} strong />}
    </SummaryCard>
  );
}

function PerHead({ figures, locale }: { figures: BudgetFigures; locale: string }) {
  const { t } = useTranslation();
  const { budget } = figures;
  const row = (key: 'confirmed' | 'potential', title: string) => {
    const head = budget.perHead[key];

    return {
      key,
      row: (
        <MoneyRow
          title={title}
          line={t('eventBudget.coming', { count: head.heads })}
          more={excludesStaffPay(t, budget)}
          value={perHeadWords(t, budget, key, locale)}
          quiet
          testID={`budget.perHead.${key}`}
        />
      ),
    };
  };

  return (
    <RowList
      items={[
        row('confirmed', t('eventBudget.perHeadSettled')),
        row('potential', t('eventBudget.perHeadIfAll')),
      ]}
    />
  );
}

function DueNext({
  figures,
  gate,
  locale,
  count,
  marks,
  everything,
  wash,
}: {
  figures: BudgetFigures;
  gate: VendorsGate;
  locale: string;
  count: number;
  marks: Marks;
  /** In the head on the iPhone; at the foot in the iPad's narrow column (ux, 7 Nov). */
  everything: 'head' | 'foot' | 'none';
  wash: number | null;
}) {
  const { t } = useTranslation();
  const { quotes } = figures;
  const all =
    everything !== 'none' && quotes.due.length > 0 ? (
      <TextAction
        label={t('eventBudget.dueNow.everything', { count: quotes.due.length })}
        after="chevron"
        onPress={marks.everything}
        ref={marks.rowRef('everything')}
        testID="budget.everythingDue"
      />
    ) : null;
  const done = new Map(marks.marked.map((one) => [one.payment.id, one]));
  const shown = dueSoonestFirst([
    ...quotes.due.filter((payment) => !done.has(payment.id)),
    ...marks.marked.map((one) => one.payment),
  ]).slice(0, count);

  return (
    <Section title={t('eventBudget.dueNext')} right={everything === 'head' ? all : undefined}>
      <Wash on={wash}>
        {shown.length === 0 ? (
          <Line text={t('eventBudget.nothingDue')} />
        ) : (
          <RowList
            items={shown.map((payment) => ({
              key: payment.id,
              selected: done.has(payment.id),
              row: (
                <DueRow
                  payment={payment}
                  marked={done.get(payment.id) ?? null}
                  gate={gate}
                  currency={quotes.currency}
                  locale={locale}
                  marks={marks}
                />
              ),
            }))}
          />
        )}
      </Wash>
      {everything === 'foot' && all}
    </Section>
  );
}

function DueRow({
  payment,
  marked,
  gate,
  currency,
  locale,
  marks,
}: {
  payment: DuePayment;
  marked: Marked | null;
  gate: VendorsGate;
  currency: string;
  locale: string;
  marks: Marks;
}) {
  const { t } = useTranslation();
  const line = t('eventBudget.dueLine', {
    what: payment.description,
    date: dayWords(payment.dueOn, locale),
  });

  if (marked != null)
    return (
      <MoneyRow
        title={payment.vendor}
        line={
          marked.failed ??
          t('eventBudget.mark.saved', {
            amount: minorMoney(marked.amount, currency, locale),
            day: dayWords(marked.paidOn, locale, true),
          })
        }
        lead={<ShapeMark kind="yes" side={22} ink={tokens.colorInkOnDark} />}
        lit
        action={
          marks.can ? (
            <TextAction
              label={t('eventBudget.mark.undo')}
              renderMark={(ink) => <UndoMark ink={ink} />}
              onPress={() => marks.undo(payment)}
              accessibilityLabel={t('eventBudget.mark.undoFor', { vendor: payment.vendor })}
              testID={`budget.undo.${payment.id}`}
            />
          ) : undefined
        }
        testID={`budget.due.${payment.id}`}
      />
    );

  return (
    <MoneyRow
      ref={marks.rowRef(payment.id)}
      opens={marks.can}
      hint={marks.can ? t('eventBudget.markPaid') : undefined}
      onPress={marks.can ? () => marks.open(payment) : undefined}
      title={payment.vendor}
      tag={
        payment.overdue
          ? { node: <OverdueTag word={t('eventBudget.overdue')} />, word: t('eventBudget.overdue') }
          : undefined
      }
      line={
        gate === 'readOnly' && payment.overdue
          ? `${line} · ${t('eventBudget.noLongerChased')}`
          : line
      }
      value={minorMoney(payment.amount, currency, locale)}
      testID={`budget.due.${payment.id}`}
    />
  );
}

function AgainstPlan({
  figures,
  locale,
  wash,
}: {
  figures: BudgetFigures;
  locale: string;
  wash: number | null;
}) {
  const { t } = useTranslation();
  const rows = planRows(t, figures.plan, figures.quotes, locale);
  if (rows.length === 0) return null;

  return (
    <Section title={t('eventBudget.plan.title')}>
      <Wash on={wash}>
        <RowList
          items={rows.map((row) => ({
            key: row.key,
            row: (
              <MoneyRow
                title={t(`eventBudget.plan.${row.key}`)}
                line={row.line}
                more={row.more}
                value={row.value}
                quiet
                testID={`budget.plan.${row.key}`}
              />
            ),
          }))}
        />
      </Wash>
    </Section>
  );
}

/** The whole event's ceiling with its state and sentence, read only: the apps set nothing (sc-90, sc-93). */
function Ceiling({
  figures,
  locale,
  wash,
}: {
  figures: BudgetFigures;
  locale: string;
  wash: number | null;
}) {
  const { t } = useTranslation();
  const { budget } = figures;
  const whole = budget.ceiling.whole;
  if (whole == null) return null;
  const compared = comparedOf(whole);
  const ink = compared?.state === 'within' ? tokens.colorInkSecondary : tokens.colorAttentionText;
  const word = compared == null ? null : ceilingStateWord(budgetWords(t), compared.state);

  return (
    <Section title={t('eventBudget.ceiling.title')}>
      <Wash on={wash}>
        <MoneyRow
          title={t('eventBudget.ceiling.row', {
            amount: wholeMoney(whole.amount, budget.currency, locale),
          })}
          line={ceilingSentence(budgetWords(t), whole, budget.currency, locale)}
          {...(compared != null &&
            word != null && {
              lead: <CeilingMark state={compared.state} side={22} ink={ink} />,
              tag: { node: null, word },
              trail: <StateTag state={compared.state} word={word} />,
            })}
          testID="budget.ceiling"
        />
      </Wash>
    </Section>
  );
}

function CategoryState({
  held,
  currency,
  locale,
}: {
  held: BudgetFigures['budget']['ceiling']['categories'][number];
  currency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const compared = comparedOf(held);

  return compared == null ? (
    <Text size={13} weight="semibold" style={styles.notCompared}>
      {t('eventBudget.ceiling.notCompared', {
        amount: wholeMoney(held.amount, currency, locale),
      })}
    </Text>
  ) : (
    <StateTag state={compared.state} word={ceilingStateWord(budgetWords(t), compared.state)} />
  );
}

function Costs({
  figures,
  locale,
  moved,
  seq,
}: {
  figures: BudgetFigures;
  locale: string;
  moved: Moved | undefined;
  seq: number | null;
}) {
  const { t } = useTranslation();
  const { ceiling, currency, lines } = figures.budget;

  return (
    <Section title={t('eventBudget.costs')}>
      {categoriesOf(VENDOR_CATEGORIES, lines).map((category) => {
        const held = ceiling.categories.find((one) => one.category === category);
        return (
          <View key={category}>
            <Wash on={moved?.categories.has(category) === true ? seq : null}>
              <CapsHead
                title={t(`eventBudget.category.${category}`)}
                right={
                  held != null ? (
                    <CategoryState held={held} currency={currency} locale={locale} />
                  ) : undefined
                }
              />
            </Wash>
            <RowList
              items={lines
                .filter((line) => line.category === category)
                .map((line) => ({
                  key: line.id,
                  row: (
                    <Wash on={moved?.lines.has(line.id) === true ? seq : null}>
                      <CostRow line={line} locale={locale} />
                    </Wash>
                  ),
                }))}
            />
          </View>
        );
      })}
    </Section>
  );
}

function CostRow({ line, locale }: { line: BudgetLine; locale: string }) {
  const { t } = useTranslation();
  const state = lineState(line);
  const settled = minorMoney(line.cost?.confirmed ?? '0', line.currency, locale);
  const trail: ReactNode =
    state === 'notPriced' ? (
      <MarkWord
        mark={<RingMark dashed ink={tokens.colorInkSecondary} />}
        word={t('eventBudget.notPriced')}
      />
    ) : state === 'nothingYet' || state === 'erased' ? (
      <MarkWord
        mark={<RingMark ink={tokens.colorInkSecondary} />}
        word={t('eventBudget.notCounted')}
      />
    ) : (
      <Amount text={settled} />
    );

  return (
    <MoneyRow
      title={line.label}
      line={rowLine(budgetWords(t), line, locale)}
      value={
        state === 'priced'
          ? settled
          : state === 'notPriced'
            ? t('eventBudget.notPriced')
            : t('eventBudget.notCounted')
      }
      trail={trail}
      testID={`budget.cost.${line.id}`}
    />
  );
}

const styles = StyleSheet.create({
  phone: {
    gap: 18,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceSm,
    paddingBottom: tokens.space3xl,
  },
  sendBar: {
    position: 'absolute',
    left: tokens.spaceXxl,
    right: tokens.spaceXxl,
  },
  tabletPortrait: {
    gap: 18,
    paddingHorizontal: tokens.space5xl,
    paddingTop: tokens.space3xl,
    paddingBottom: tokens.space6xl,
  },
  tabletLandscape: {
    gap: 18,
    paddingHorizontal: 30,
    paddingTop: 26,
    paddingBottom: tokens.space6xl,
  },
  heading: { gap: tokens.spaceXxs },
  tabletHeading: { paddingTop: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  notCompared: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  columns: { flexDirection: 'row-reverse', alignItems: 'flex-start' },
  right: { gap: 18 },
  left: { flex: 1, minWidth: 0, gap: 18 },
});
