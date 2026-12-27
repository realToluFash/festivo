import { type DimensionValue, StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { useReadOut } from './ReadOut.tsx';

const ROW_BARS: readonly [DimensionValue, DimensionValue][] = [
  ['58%', '38%'],
  ['46%', '52%'],
  ['64%', '34%'],
  ['50%', '44%'],
];

const REPLY_BARS: typeof ROW_BARS = [...ROW_BARS, ['54%', '40%']];

const ICON_BARS: readonly [DimensionValue, DimensionValue][] = [
  ['44%', '36%'],
  ['38%', '30%'],
  ['34%', '40%'],
  ['46%', '32%'],
  ['30%', '36%'],
  ['52%', '44%'],
];

type RowLead = 'disc' | 'icon' | 'reply';

const LEAD_BARS: Record<RowLead, typeof ROW_BARS> = {
  disc: ROW_BARS,
  icon: ICON_BARS,
  reply: REPLY_BARS,
};

/** A Sunk block where the card goes and the rows' shapes, heard as the words alone. */
export function LoadingBlock({
  words,
  height = 200,
  lead = 'disc',
}: {
  words: string;
  height?: number;
  lead?: RowLead;
}) {
  useReadOut(words);

  return (
    <View style={styles.blocks} accessible accessibilityLabel={words}>
      <View style={[styles.sunkCard, { height }]} />
      <RowShapes lead={lead} />
    </View>
  );
}

/** One sunk segment where a list's tabs go while it loads. */
export function SunkTabs() {
  return <View style={styles.sunkTabs} />;
}

/** Rows' shapes where a section's rows go while they load; with `words`, a screen reader stops on them and hears those. */
export function RowShapes({
  count,
  words,
  lead = 'disc',
}: {
  count?: number;
  words?: string;
  lead?: RowLead;
}) {
  const bars = LEAD_BARS[lead];

  return (
    <View
      accessible={words != null}
      accessibilityLabel={words}
      accessibilityState={words == null ? undefined : { busy: true }}
    >
      {bars.slice(0, count ?? bars.length).map(([first, second], index) => (
        <View key={index}>
          {index > 0 && <View style={[styles.loadingRule, lead !== 'disc' && styles.markRule]} />}
          <View style={styles.loadingRow}>
            <View style={styles[lead]} />
            <View style={styles.bars}>
              <View style={[styles.barThick, { width: first }]} />
              <View style={[styles.barThin, { width: second }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  blocks: { gap: 18 },
  sunkCard: { borderRadius: 26, backgroundColor: tokens.colorNeutralFill },
  sunkTabs: { height: tokens.sizeHit, borderRadius: 22, backgroundColor: tokens.colorNeutralFill },
  loadingRule: { height: 1, marginLeft: 52, backgroundColor: tokens.colorBorder },
  loadingRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  disc: { width: 40, height: 40, borderRadius: 20, backgroundColor: tokens.colorNeutralFill },
  icon: { width: 28, height: 28, borderRadius: 8, backgroundColor: tokens.colorNeutralFill },
  reply: {
    width: 22,
    height: 22,
    marginHorizontal: 3,
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
  },
  markRule: { marginLeft: 40 },
  bars: { flex: 1, gap: tokens.spaceSm },
  barThick: { height: 14, borderRadius: 7, backgroundColor: tokens.colorNeutralFill },
  barThin: { height: 12, borderRadius: 6, backgroundColor: tokens.colorNeutralFill },
});
