import { StyleSheet, View } from 'react-native';

import { Refreshing } from '../../components/Refreshing.tsx';

/** The product's Refreshing… with its words handed in, so the demo can speak Portuguese, wrapping as Guests' own line does (sc-71821). */
export function RefreshingWords({
  words,
  testID,
  active = true,
}: {
  words: string;
  testID: string;
  active?: boolean;
}) {
  return <Refreshing words={words} testID={testID} wraps active={active} />;
}

/** Refreshing… whose room is kept while nothing reloads, unseen and unheard, so what is under it never moves (sc-215926). */
export function KeptRefreshing({
  showing,
  words,
  testID,
}: {
  showing: boolean;
  words: string;
  testID: string;
}) {
  return (
    <View
      style={!showing && styles.kept}
      accessibilityElementsHidden={!showing}
      importantForAccessibility={showing ? 'auto' : 'no-hide-descendants'}
    >
      <RefreshingWords words={words} testID={testID} active={showing} />
    </View>
  );
}

const styles = StyleSheet.create({ kept: { opacity: 0 } });
