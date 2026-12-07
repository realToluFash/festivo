import type { BudgetLine, DuePayment, OrganisationEvent } from '@soirely/api-client';
import type { EventPhase } from '@soirely/domain';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { ageWords, asOfTime } from '../../kit/budgetAge.ts';
import type { BudgetFigures } from '../../kit/budgetStore.ts';
import {
  type VendorsGate,
  cardPayment,
  cardSentence,
  categoriesOf,
  costLine,
  dayWords,
  dueSoonestFirst,
  lineState,
  minorMoney,
  planRows,
  rangeWords,
  todayIn,
  vendorsGate,
} from '../../kit/budgetView.ts';
import { sidebarCardOf } from '../../kit/eventTop.ts';
import { type BudgetSeen, useBudget } from '../../kit/useBudget.ts';
import type { Shown } from '../../kit/eventsList.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { bodyEdges } from '../bodyEdges.ts';
import { CardBackdrop } from '../EventCard.tsx';
import { Screen } from '../Screen.tsx';
import {
  CardSays,
  FailedBlock,
  GlassTag,
  Line,
  LoadingBlock,
  OnCard,
  RowList,
  Section,
  SummaryCard,
} from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { BodyTitle } from '../Title.tsx';
import { PAGE_TITLE, pageTitle } from '../topTitle.ts';
import {
  Amount,
  CapsHead,
  InfoLine,
  LiveMark,
  MarkWord,
  MoneyRow,
  OverdueTag,
  PlanLine,
  RingMark,
  Strip,
} from './BudgetParts.tsx';

const FIGURE: Record<LayoutKind, number> = { phone: 30, tabletPortrait: 32, tabletLandscape: 34 };

/** The event's Budget in the app (sc-93), read-mostly on purpose: the range now and what is due, at the venue; everything that edits lives on the web. */
export function EventBudget({
  event,
  phase,
  kind,
  now,
  titleRef,
}: {
  event: OrganisationEvent;
  phase: EventPhase | null;
  kind: LayoutKind;
  now: Date;
  titleRef: RefObject<TextHandle | null>;
}) {
  const { t } = useTranslation();
  const { seen, retry } = useBudget(event.id);
  const locale = dateLocale();
  const phone = kind === 'phone';
  const shown = sidebarCardOf(event, phase);

  const heading = (
    <View style={styles.heading}>
      <View style={styles.titleRow}>
        <BodyTitle
          size={PAGE_TITLE}
          accessibilityRole="header"
          ref={titleRef}
          style={[pageTitle, styles.grow]}
        >
          {t('eventNav.budget')}
        </BodyTitle>
        {seen.kind === 'shown' && seen.live && <LiveMark word={t('eventBudget.live')} />}
      </View>
      {phone && (
        <Text size={15} weight="medium" style={styles.secondary}>
          {event.name}
        </Text>
      )}
    </View>
  );

  return (
    <Screen edges={bodyEdges(kind)} contentStyle={phone ? styles.phone : styles.tablet}>
      {heading}
      <Body
        seen={seen}
        retry={retry}
        event={event}
        shown={shown}
        kind={kind}
        now={now}
        locale={locale}
      />
    </Screen>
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
}: {
  seen: BudgetSeen;
  retry: () => void;
  event: OrganisationEvent;
  shown: Shown | null;
  kind: LayoutKind;
  now: Date;
  locale: string;
}) {
  const { t } = useTranslation();
  const big = useAccessibilitySizes();

  if (seen.kind === 'loading' || seen.kind === 'refused')
    return <LoadingBlock words={t('eventBudget.loading')} />;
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

  const { figures, live, getting } = seen;
  const gate = vendorsGate(figures.plan, figures.quotes);
  const notices = (
    <>
      {!live && (
        <Strip
          words={t('eventBudget.asOf', {
            time: asOfTime(new Date(figures.at), event.timeZone, locale),
            age: ageWords(new Date(figures.at), now, locale),
          })}
        />
      )}
      {!live && getting && <InfoLine text={t('eventBudget.reconnecting')} glyph="refresh" status />}
    </>
  );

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
      </>
    );

  const card = (
    <BudgetCard figures={figures} gate={gate} shown={shown} kind={kind} now={now} locale={locale} />
  );
  const after = (
    <>
      {!live && gate !== 'without' && <InfoLine text={t('eventBudget.markingNeedsConnection')} />}
      {gate === 'readOnly' && <PlanLine text={t('eventBudget.readOnly')} />}
    </>
  );
  const perHead = <PerHead figures={figures} locale={locale} />;
  const due =
    gate === 'without' ? null : (
      <DueNext figures={figures} gate={gate} locale={locale} count={kind === 'phone' ? 3 : 2} />
    );
  const plan = <AgainstPlan figures={figures} locale={locale} />;
  const costs = <Costs figures={figures} locale={locale} />;

  if (kind === 'phone' || big)
    return (
      <>
        {notices}
        {card}
        {after}
        {perHead}
        {due}
        {plan}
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
          {due}
          {plan}
        </View>
        <View style={styles.left}>{costs}</View>
      </View>
    </>
  );
}

function BudgetCard({
  figures,
  gate,
  shown,
  kind,
  now,
  locale,
}: {
  figures: BudgetFigures;
  gate: VendorsGate;
  shown: Shown | null;
  kind: LayoutKind;
  now: Date;
  locale: string;
}) {
  const { t } = useTranslation();
  const { budget, quotes } = figures;
  const next = gate === 'without' ? null : cardPayment(quotes.due);
  const early = quotes.quotes.every((quote) => quote.payments.length === 0);
  const says =
    next != null
      ? cardSentence(t, next, budget.currency, locale, todayIn(quotes.timeZone || 'UTC', now))
      : early && budget.notPriced > 0
        ? t('eventBudget.card.notPriced', { count: budget.notPriced })
        : null;

  return (
    <SummaryCard
      size={kind === 'phone' ? 'page' : 'wide'}
      height={200}
      backdrop={shown == null ? undefined : <CardBackdrop event={shown} />}
      testID="budget.card"
    >
      {budget.notPriced > 0 && (
        <View style={styles.tags}>
          <GlassTag
            word={t('eventBudget.notPricedCount', { count: budget.notPriced })}
            shape={<RingMark dashed side={13} ink={tokens.colorInkOnDark} />}
            testID="budget.card.notPriced"
          />
        </View>
      )}
      <CardSays text={rangeWords(t, budget, locale)} size={FIGURE[kind]} heading />
      <OnCard text={t('eventBudget.rangeLine')} />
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
          value={
            head.amount == null
              ? t('eventBudget.noFigure')
              : minorMoney(head.amount, budget.currency, locale)
          }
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
}: {
  figures: BudgetFigures;
  gate: VendorsGate;
  locale: string;
  count: number;
}) {
  const { t } = useTranslation();
  const { quotes } = figures;
  const shown = dueSoonestFirst(quotes.due).slice(0, count);

  return (
    <Section title={t('eventBudget.dueNext')}>
      {shown.length === 0 ? (
        <Line text={t('eventBudget.nothingDue')} />
      ) : (
        <RowList
          items={shown.map((payment) => ({
            key: payment.id,
            row: (
              <DueRow payment={payment} gate={gate} currency={quotes.currency} locale={locale} />
            ),
          }))}
        />
      )}
    </Section>
  );
}

function DueRow({
  payment,
  gate,
  currency,
  locale,
}: {
  payment: DuePayment;
  gate: VendorsGate;
  currency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const line = t('eventBudget.dueLine', {
    what: payment.description,
    date: dayWords(payment.dueOn, locale),
  });

  return (
    <MoneyRow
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

function AgainstPlan({ figures, locale }: { figures: BudgetFigures; locale: string }) {
  const { t } = useTranslation();
  const rows = planRows(t, figures.plan, figures.quotes, locale);
  if (rows.length === 0) return null;

  return (
    <Section title={t('eventBudget.plan.title')}>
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
    </Section>
  );
}

function Costs({ figures, locale }: { figures: BudgetFigures; locale: string }) {
  const { t } = useTranslation();
  const { lines } = figures.budget;

  return (
    <Section title={t('eventBudget.costs')}>
      {categoriesOf(lines).map((category) => (
        <View key={category}>
          <CapsHead title={t(`eventBudget.category.${category}`)} />
          <RowList
            items={lines
              .filter((line) => line.category === category)
              .map((line) => ({
                key: line.id,
                row: <CostRow line={line} locale={locale} />,
              }))}
          />
        </View>
      ))}
    </Section>
  );
}

function CostRow({ line, locale }: { line: BudgetLine; locale: string }) {
  const { t } = useTranslation();
  const state = lineState(line);
  const settled = minorMoney(line.cost.confirmed, line.currency, locale);
  const trail: ReactNode =
    state === 'notPriced' ? (
      <MarkWord
        mark={<RingMark dashed ink={tokens.colorInkSecondary} />}
        word={t('eventBudget.notPriced')}
      />
    ) : state === 'nothingYet' ? (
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
      line={costLine(t, line, locale)}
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
  tablet: {
    gap: 18,
    paddingHorizontal: tokens.space4xl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space6xl,
  },
  heading: { gap: tokens.spaceXxs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  columns: { flexDirection: 'row-reverse', alignItems: 'flex-start' },
  right: { gap: 18 },
  left: { flex: 1, minWidth: 0, gap: 18 },
});
