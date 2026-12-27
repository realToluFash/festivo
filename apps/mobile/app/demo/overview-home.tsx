import { useLocalSearchParams } from 'expo-router';

import { OverviewHomeScreen } from '../../src/demo/overviewHome/OverviewHomeScreen.tsx';
import { menuOpenOf, overviewStateOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';

export default function DemoOverviewHome() {
  const { state, menu } = useLocalSearchParams<{ state?: string; menu?: string }>();
  const shown = overviewStateOf(state);
  const open = menuOpenOf(menu);

  return <OverviewHomeScreen key={`${shown}:${open}`} state={shown} menu={open} />;
}
