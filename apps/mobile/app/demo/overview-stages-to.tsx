import { useLocalSearchParams } from 'expo-router';

import { StageDestination } from '../../src/demo/overviewStages/StageDestination.tsx';
import { destinationOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStagesTo() {
  const { what } = useLocalSearchParams<{ what?: string }>();

  return <StageDestination to={destinationOf(what)} />;
}
