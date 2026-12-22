import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { LIST_GAP } from './listFrame.ts';
import { useReadOut } from './ReadOut.tsx';

/** Loading keeps the title: the card, the field and five rows in Sunk, and "Loading…" for screen readers. */
export function GuestsLoading({ cardHeight }: { cardHeight: number }) {
  const { t } = useTranslation();
  const words = t('pending.loading');
  useReadOut(words);

  return (
    <View style={styles.loading} accessible accessibilityLabel={words} testID="guests.loading">
      <View style={[styles.sunkCard, { height: cardHeight }]} />
      <View style={styles.sunkField} />
      <View>
        {['58%', '46%', '64%', '50%', '54%'].map((first, index) => (
          <View key={first}>
            {index > 0 && <View style={styles.sunkRule} />}
            <View style={styles.sunkRow}>
              <View style={styles.sunkDisc} />
              <View style={styles.bars}>
                <View style={[styles.barThick, { width: first as `${number}%` }]} />
                <View
                  style={[
                    styles.barThin,
                    {
                      width: (['38%', '52%', '34%', '44%', '40%'][index] ?? '40%') as `${number}%`,
                    },
                  ]}
                />
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { gap: LIST_GAP },
  sunkCard: { borderRadius: 26, backgroundColor: tokens.colorNeutralFill },
  sunkField: { height: 48, borderRadius: 14, backgroundColor: tokens.colorNeutralFill },
  sunkRule: { height: 1, marginLeft: 40, backgroundColor: tokens.colorBorder },
  sunkRow: { height: 64, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  sunkDisc: {
    width: 22,
    height: 22,
    marginHorizontal: 3,
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
  },
  bars: { flex: 1, gap: tokens.spaceSm },
  barThick: { height: 14, borderRadius: 7, backgroundColor: tokens.colorNeutralFill },
  barThin: { height: 12, borderRadius: 6, backgroundColor: tokens.colorNeutralFill },
});
