import { useLocalSearchParams } from 'expo-router';

import { OverviewPageScreen } from '../../src/demo/overviewHome/OverviewHomeScreen.tsx';
import { overviewPageOf, overviewStateOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';

export default function DemoOverviewHomePage() {
  const { page, state } = useLocalSearchParams<{ page?: string; state?: string }>();

  return <OverviewPageScreen page={overviewPageOf(page)} state={overviewStateOf(state)} />;
}
