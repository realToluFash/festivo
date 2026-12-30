import { useLocalSearchParams } from 'expo-router';

import { OverviewStagesScreen } from '../../src/demo/overviewStages/StageScreen.tsx';
import { opensAtEnd, stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStages() {
  const { state, at, event } = useLocalSearchParams<{
    state?: string;
    at?: string;
    event?: string;
  }>();

  return (
    <OverviewStagesScreen
      state={stageStateOf(state)}
      atEnd={opensAtEnd(at)}
      event={typeof event === 'string' ? event : null}
    />
  );
}
