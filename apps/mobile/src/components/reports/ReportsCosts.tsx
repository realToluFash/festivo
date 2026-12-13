import { type OrganisationEvent } from '@soirely/api-client';
import { type EventPhase } from '@soirely/domain';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { sidebarCardOf } from '../../kit/eventTop.ts';
import { type CostRow, costsCard } from '../../kit/reportsCosts.ts';
import { useBudget } from '../../kit/useBudget.ts';
import { tokens } from '../../theme/tokens.ts';
import { InfoLine, MoneyRow, RingMark } from '../budget/BudgetParts.tsx';
import { SecondaryButton } from '../Buttons.tsx';
import { CardBackdrop } from '../EventCard.tsx';
import { Glyph } from '../Glyph.tsx';
import {
  CardSays,
  FailedBlock,
  GlassTag,
  Line,
  LoadingBlock,
  OnCard,
  SummaryCard,
} from '../Summary.tsx';
import { RowList } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';

/** Reports' What it costs on tablet landscape (sc-106): Budget's own figures, read and never worked out here, and every row, like Open the budget, opens the event's Budget, which in the app has no Against plan or vendor page (sc-93). */
export function ReportsCosts({
  event,
  phase,
  onBudget,
  onEventStale,
}: {
  event: OrganisationEvent;
  phase: EventPhase | null;
  onBudget: () => void;
  /** Budget refused the read, so the event's permissions are stale: reading it again sends a member without `budget.read` back to the coming panel. */
  onEventStale: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { seen, retry } = useBudget(event);

  const refused = seen.kind === 'refused';
  useEffect(() => {
    if (refused) onEventStale();
  }, [refused, onEventStale]);

  const open = (
    <View style={styles.foot}>
      <SecondaryButton
        label={t('eventBudget.plan.openBudget')}
        link
        onPress={onBudget}
        testID="reports.costs.open"
      />
    </View>
  );
  const title = (
    <Text size={19} weight="semibold" accessibilityRole="header" style={styles.title}>
      {t('reportsCosts.title')}
    </Text>
  );

  if (seen.kind === 'loading' || seen.kind === 'refused')
    return (
      <View style={styles.card} testID="reports.costs">
        {title}
        <LoadingBlock words={t('eventBudget.loading')} />
      </View>
    );
  if (seen.kind === 'never' || seen.kind === 'failed')
    return (
      <View style={styles.card} testID="reports.costs">
        {title}
        {seen.kind === 'never' ? (
          <Line text={t('eventBudget.neverLoaded')} size={16} />
        ) : (
          <FailedBlock
            title={t('eventBudget.failed')}
            line={t('eventBudget.failedLine')}
            onRetry={retry}
            testID="reports.costs.retry"
          />
        )}
      </View>
    );

  const { budget, plan } = seen.figures;
  const shown = sidebarCardOf(event, phase);
  const card = costsCard(t, budget, plan, locale, event.name);

  if (card == null)
    return (
      <View style={styles.card} testID="reports.costs">
        {title}
        <Text size={16} weight="semibold" testID="reports.costs.none">
          {t('eventBudget.noCosts')}
        </Text>
        {open}
      </View>
    );

  return (
    <View style={styles.card} testID="reports.costs">
      {title}
      {card.after != null && (
        <View style={styles.after} testID="reports.costs.after">
          {card.after.unrecorded && <InfoLine text={t('eventBudget.plan.unrecorded')} />}
          <RowList
            items={card.after.pairs.map((one) => ({
              key: one.key,
              row: (
                <MoneyRow
                  title={one.title}
                  line={one.line}
                  value={one.value}
                  testID={`reports.costs.after.${one.key}`}
                />
              ),
            }))}
          />
        </View>
      )}
      <SummaryCard
        size="wide"
        height={150}
        backdrop={shown == null ? undefined : <CardBackdrop event={shown} />}
        testID="reports.costs.range"
      >
        {card.range.notPriced != null && (
          <View style={styles.tags}>
            <GlassTag
              word={card.range.notPriced}
              shape={<RingMark dashed side={13} ink={tokens.colorInkOnDark} />}
              testID="reports.costs.notPriced"
            />
          </View>
        )}
        <CardSays text={card.range.figure} size={34} heading />
        <OnCard text={card.range.line} />
      </SummaryCard>
      <RowList
        items={card.perHead.map((one) => ({
          key: one.key,
          row: (
            <MoneyRow
              title={one.title}
              line={one.line}
              value={one.value}
              quiet
              testID={`reports.costs.perHead.${one.key}`}
            />
          ),
        }))}
      />
      {card.table != null && (
        <View testID="reports.costs.table">
          <View style={[styles.grid, styles.head]} importantForAccessibility="no-hide-descendants">
            <View style={styles.name} />
            {[
              t('eventBudget.plan.planned'),
              t('eventBudget.plan.committed'),
              t('eventBudget.plan.paid'),
            ].map((word) => (
              <Text key={word} size={13} weight="semibold" style={[styles.cell, styles.secondary]}>
                {word}
              </Text>
            ))}
            <View style={styles.chevron} />
          </View>
          {card.table.categories.map((one) => (
            <Row key={one.key} row={one} onPress={onBudget} />
          ))}
          {card.table.quotes.length > 0 && (
            <Text
              size={13}
              weight="semibold"
              accessibilityRole="header"
              style={[styles.secondary, styles.sub]}
            >
              {t('eventBudget.plan.across')}
            </Text>
          )}
          {card.table.quotes.map((one) => (
            <Row key={one.key} row={one} onPress={onBudget} />
          ))}
          <Row row={card.table.event} total />
        </View>
      )}
      {open}
    </View>
  );
}

function Row({
  row,
  onPress,
  total = false,
}: {
  row: CostRow;
  onPress?: () => void;
  total?: boolean;
}) {
  const { t } = useTranslation();
  const label = [
    row.name,
    row.line,
    `${t('eventBudget.plan.planned')}: ${row.planned.text}`,
    row.planned.count,
    row.committed == null || row.paid == null
      ? t('reportsCosts.plannedOnly')
      : `${t('eventBudget.plan.committed')}: ${row.committed}. ${t('eventBudget.plan.paid')}: ${row.paid}`,
  ]
    .filter((one) => one != null && one !== '')
    .join('. ');

  const cells = (
    <>
      <View style={styles.name}>
        <Text size={15} weight={total ? 'bold' : 'semibold'}>
          {row.name}
        </Text>
        {row.line != null && (
          <Text size={13} weight="medium" style={styles.secondary}>
            {row.line}
          </Text>
        )}
      </View>
      <View style={styles.cellBox}>
        {row.planned.unpriced ? (
          <View style={styles.markWord}>
            <RingMark dashed side={13} ink={tokens.colorInkSecondary} />
            <Text size={14} weight="medium" style={styles.secondary}>
              {row.planned.text}
            </Text>
          </View>
        ) : (
          <Figure text={row.planned.text} bold={total} />
        )}
        {row.planned.count != null && (
          <Text size={13} weight="medium" style={[styles.secondary, styles.right]}>
            {row.planned.count}
          </Text>
        )}
      </View>
      {row.committed == null || row.paid == null ? (
        <Text size={14} weight="medium" style={[styles.wide, styles.secondary]}>
          {t('reportsCosts.plannedOnly')}
        </Text>
      ) : (
        <>
          <Figure text={row.committed} bold={total} />
          <Figure text={row.paid} bold={total} />
        </>
      )}
      <View style={styles.chevron}>
        {!total && <Glyph name="chevron" size={16} ink={tokens.colorInkTertiary} weight={2.3} />}
      </View>
    </>
  );

  if (total)
    return (
      <View
        style={[styles.grid, styles.row, styles.total]}
        accessible
        accessibilityLabel={label}
        testID="reports.costs.event"
      >
        {cells}
      </View>
    );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.grid, styles.row, pressed && styles.pressed]}
      testID={`reports.costs.row.${row.key}`}
    >
      {cells}
    </Pressable>
  );
}

function Figure({ text, bold = false }: { text: string; bold?: boolean }) {
  return (
    <Text size={15} weight={bold ? 'bold' : 'semibold'} style={[styles.cell, styles.figures]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorCard,
  },
  title: { lineHeight: 19 * 1.3 },
  after: { gap: tokens.spaceSm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  grid: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  head: {
    paddingHorizontal: tokens.spaceMd,
    paddingBottom: tokens.spaceXs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tokens.colorBorder,
  },
  row: {
    minHeight: 44,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceMd,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tokens.colorBorder,
  },
  total: { borderBottomWidth: 0 },
  pressed: { backgroundColor: tokens.colorInset },
  name: { flex: 1.5, minWidth: 0 },
  cell: { flex: 1, minWidth: 0, textAlign: 'right' },
  cellBox: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
  wide: { flex: 2, minWidth: 0, textAlign: 'right' },
  right: { textAlign: 'right' },
  figures: { fontVariant: ['tabular-nums'] },
  chevron: { width: 16 },
  markWord: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  sub: {
    paddingTop: tokens.spaceLg,
    paddingHorizontal: tokens.spaceMd,
    paddingBottom: tokens.spaceXs,
  },
  secondary: { color: tokens.colorInkSecondary },
  foot: { flexDirection: 'row' },
});
