import { useLocalSearchParams } from 'expo-router';

import { WhosHereScreen } from '../../src/demo/overviewStages/StageWhosHere.tsx';
import { stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';
import { whosViewOf } from '../../src/demo/overviewStages/overviewStagesWhosHere.ts';

export default function DemoOverviewStagesWhosHere() {
  const { state, event, view } = useLocalSearchParams<{
    state?: string;
    event?: string;
    view?: string;
  }>();

  return (
    <WhosHereScreen
      state={stageStateOf(state)}
      event={typeof event === 'string' ? event : null}
      view={whosViewOf(view)}
    />
  );
}
