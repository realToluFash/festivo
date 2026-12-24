import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { LIST_GAP } from './listFrame.ts';
import { useReadOut } from './ReadOut.tsx';
import { RowShapes } from './SummaryLoading.tsx';

/** Loading keeps the title: the card, the field and five rows in Sunk, and "Loading…" for screen readers. */
export function GuestsLoading({ cardHeight }: { cardHeight: number }) {
  const { t } = useTranslation();
  const words = t('pending.loading');
  useReadOut(words);

  return (
    <View style={styles.loading} accessible accessibilityLabel={words} testID="guests.loading">
      <View style={[styles.sunkCard, { height: cardHeight }]} />
      <View style={styles.sunkField} />
      <RowShapes lead="reply" />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { gap: LIST_GAP },
  sunkCard: { borderRadius: 26, backgroundColor: tokens.colorNeutralFill },
  sunkField: { height: 48, borderRadius: 14, backgroundColor: tokens.colorNeutralFill },
});
