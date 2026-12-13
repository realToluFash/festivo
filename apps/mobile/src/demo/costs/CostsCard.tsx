import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { SecondaryButton } from '../../components/Buttons.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { RowList } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { BudgetCard } from '../budget/BudgetCard.tsx';
import { money, whole } from '../budget/BudgetModel.ts';
import { InfoLine, MoneyRow, RingMark } from '../budget/BudgetParts.tsx';
import { W as BW, say as bsay } from '../budget/BudgetWords.ts';
import type { Shown } from '../events/EventsModel.ts';
import { type CostRow, type CostsRead, type CostsState, costsRead } from './CostsModel.ts';
import { C } from './CostsWords.ts';

const BUDGET: Href = '/demo/events/evt-wed-4?area=budget';
const openBudget = (): void => router.push(BUDGET);

export function CostsCard({
  state,
  event,
  locale,
}: {
  state: CostsState;
  event: Shown;
  locale: string;
}) {
  const read = costsRead(state);

  return (
    <View style={styles.card} testID="reports.costs">
      <Text size={19} weight="semibold" accessibilityRole="header" style={styles.title}>
        {C.title}
      </Text>
      {read.empty ? (
        <Text size={16} weight="semibold" testID="reports.costs.none">
          {BW.noCostsYet}
        </Text>
      ) : (
        <>
          {read.vendors && read.after != null && <After read={read} locale={locale} />}
          <BudgetCard
            event={event}
            state={null}
            notPriced={read.range.notPriced}
            low={whole(read.range.low, locale)}
            high={whole(read.range.high, locale)}
            says={null}
            step={null}
          />
          <RowList
            items={[
              {
                key: 'settled',
                row: (
                  <MoneyRow
                    title={BW.perHeadSettled}
                    line={
                      read.perHead.settled == null ? C.nobodyYes : C.forSaidYes(read.heads.settled)
                    }
                    value={
                      read.perHead.settled == null
                        ? C.noFigure
                        : money(read.perHead.settled, locale)
                    }
                    quiet
                  />
                ),
              },
              {
                key: 'ifAll',
                row: (
                  <MoneyRow
                    title={BW.perHeadIfAll}
                    line={C.forAll(read.heads.ifAll)}
                    value={money(read.perHead.ifAll, locale)}
                    quiet
                  />
                ),
              },
            ]}
          />
          {read.vendors && <Table read={read} locale={locale} />}
        </>
      )}
      <View style={styles.foot}>
        <SecondaryButton
          label={C.openBudget}
          link
          onPress={openBudget}
          testID="reports.costs.open"
        />
      </View>
    </View>
  );
}

function After({ read, locale }: { read: CostsRead; locale: string }) {
  const after = read.after;
  if (after == null) return null;
  const items = [
    {
      key: 'planned',
      title: C.plannedPerHead,
      line: C.settledFor(read.heads.settled),
      value: money(after.plannedPerHead, locale),
    },
    ...(after.perHeadCame == null
      ? []
      : [
          {
            key: 'came',
            title: C.paidPerHead,
            line: C.came(read.heads.came),
            value: money(after.perHeadCame, locale),
          },
        ]),
    {
      key: 'saidYes',
      title: C.perHeadSaidYes(read.heads.settled),
      line: C.paidToVendorsLower,
      value: money(after.perHeadSaidYes, locale),
    },
    {
      key: 'paid',
      title: C.paidToVendors,
      line: C.noVendorLeftOut,
      value: whole(after.paidToVendors, locale),
    },
  ];

  return (
    <View style={styles.after} testID="reports.costs.after">
      {after.perHeadCame == null && <InfoLine text={C.unrecorded} />}
      <RowList
        items={items.map((one) => ({
          key: one.key,
          row: <MoneyRow title={one.title} line={one.line} value={one.value} />,
        }))}
      />
    </View>
  );
}

function Table({ read, locale }: { read: CostsRead; locale: string }) {
  const categories = read.rows.filter((one) => one.line == null);
  const quotes = read.rows.filter((one) => one.line != null);

  return (
    <View testID="reports.costs.table">
      <View style={[styles.grid, styles.head]} importantForAccessibility="no-hide-descendants">
        <View style={styles.name} />
        {[BW.planned, BW.committed, BW.paid].map((word) => (
          <Text key={word} size={13} weight="semibold" style={[styles.cell, styles.secondary]}>
            {word}
          </Text>
        ))}
        <View style={styles.chevron} />
      </View>
      {categories.map((one) => (
        <Row key={one.key} row={one} locale={locale} />
      ))}
      {quotes.length > 0 && (
        <Text
          size={13}
          weight="semibold"
          accessibilityRole="header"
          style={[styles.secondary, styles.sub]}
        >
          {C.across}
        </Text>
      )}
      {quotes.map((one) => (
        <Row key={one.key} row={one} locale={locale} />
      ))}
      <View
        style={[styles.grid, styles.row, styles.total]}
        accessible
        accessibilityLabel={[
          `${BW.planned}: ${whole(read.event.planned, locale)}`,
          read.event.notPriced > 0 ? bsay.notPriced(read.event.notPriced) : null,
          `${BW.committed}: ${whole(read.event.committed, locale)}`,
          `${BW.paid}: ${whole(read.event.paid, locale)}`,
        ]
          .filter(Boolean)
          .join('. ')}
        testID="reports.costs.event"
      >
        <View style={styles.name} />
        <Planned
          planned={read.event.planned}
          notPriced={read.event.notPriced}
          unpriced={false}
          locale={locale}
          bold
        />
        <Figure text={whole(read.event.committed, locale)} bold />
        <Figure text={whole(read.event.paid, locale)} bold />
        <View style={styles.chevron} />
      </View>
    </View>
  );
}

function plannedWords(row: CostRow, locale: string): string {
  if (row.unpriced) return BW.notPriced;
  if (row.planned == null) return C.nothingPlanned;

  return whole(row.planned, locale);
}

function Row({ row, locale }: { row: CostRow; locale: string }) {
  const label = [
    row.name,
    row.line,
    `${BW.planned}: ${plannedWords(row, locale)}`,
    row.notPriced > 0 && !row.unpriced ? bsay.notPriced(row.notPriced) : null,
    row.committed == null
      ? C.plannedOnly
      : `${BW.committed}: ${whole(row.committed, locale)}. ${BW.paid}: ${whole(row.paid ?? 0, locale)}`,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <Pressable
      onPress={openBudget}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.grid, styles.row, pressed && styles.pressed]}
      testID={`reports.costs.row.${row.key}`}
    >
      <View style={styles.name}>
        <Text size={15} weight="semibold">
          {row.name}
        </Text>
        {row.line != null && (
          <Text size={13} weight="medium" style={styles.secondary}>
            {row.line}
          </Text>
        )}
      </View>
      {row.line != null && row.planned == null && !row.unpriced ? (
        <Text size={14} weight="medium" style={[styles.cell, styles.secondary]}>
          {C.nothingPlanned}
        </Text>
      ) : (
        <Planned
          planned={row.planned}
          notPriced={row.notPriced}
          unpriced={row.unpriced}
          locale={locale}
        />
      )}
      {row.committed == null ? (
        <Text size={14} weight="medium" style={[styles.wide, styles.secondary]}>
          {C.plannedOnly}
        </Text>
      ) : (
        <>
          <Figure text={whole(row.committed, locale)} />
          <Figure text={row.paid == null ? '' : whole(row.paid, locale)} />
        </>
      )}
      <View style={styles.chevron}>
        <Glyph name="chevron" size={16} ink={tokens.colorInkTertiary} weight={2.3} />
      </View>
    </Pressable>
  );
}

function Planned({
  planned,
  notPriced,
  unpriced,
  locale,
  bold = false,
}: {
  planned: number | null;
  notPriced: number;
  unpriced: boolean;
  locale: string;
  bold?: boolean;
}) {
  return (
    <View style={styles.cellBox}>
      {unpriced || planned == null ? (
        <View style={styles.markWord}>
          <RingMark dashed side={13} ink={tokens.colorInkSecondary} />
          <Text size={14} weight="medium" style={styles.secondary}>
            {BW.notPriced}
          </Text>
        </View>
      ) : (
        <Figure text={whole(planned, locale)} bold={bold} />
      )}
      {notPriced > 0 && !unpriced && (
        <Text size={13} weight="medium" style={[styles.secondary, styles.right]}>
          {bsay.notPriced(notPriced)}
        </Text>
      )}
    </View>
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
