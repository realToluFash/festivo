import { useLocalSearchParams } from 'expo-router';

import { overviewPageOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';
import { StagePage } from '../../src/demo/overviewStages/StagePage.tsx';
import { stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStagesPage() {
  const { page, state, event } = useLocalSearchParams<{
    page?: string;
    state?: string;
    event?: string;
  }>();

  return (
    <StagePage
      key={`${page ?? ''}:${state ?? ''}:${event ?? ''}`}
      page={overviewPageOf(page)}
      state={stageStateOf(state)}
      event={typeof event === 'string' ? event : null}
    />
  );
}
