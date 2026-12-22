import { useLocalSearchParams } from 'expo-router';

import { OverviewDestination } from '../../src/demo/overviewHome/OverviewDestination.tsx';
import { destinationOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';

export default function DemoOverviewHomeTo() {
  const { what } = useLocalSearchParams<{ what?: string }>();

  return <OverviewDestination to={destinationOf(what)} />;
}
