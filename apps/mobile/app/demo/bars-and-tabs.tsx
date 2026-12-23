import { useLocalSearchParams } from 'expo-router';

import { BarsAndTabsScreen } from '../../src/demo/barsAndTabs/BarsAndTabsScreen.tsx';
import { languageOf, stateOf } from '../../src/demo/barsAndTabs/barsAndTabsRules.ts';

export default function DemoBarsAndTabs() {
  const { state, lang } = useLocalSearchParams<{ state?: string; lang?: string }>();
  const start = { state: stateOf(state), language: languageOf(lang) };

  return <BarsAndTabsScreen key={JSON.stringify(start)} start={start} />;
}
