import { useLocalSearchParams } from 'expo-router';

import { overviewPageOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';
import { StagePage } from '../../src/demo/overviewStages/StagePage.tsx';
import { stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStagesPage() {
  const { page, state } = useLocalSearchParams<{ page?: string; state?: string }>();

  return (
    <StagePage
      key={`${page ?? ''}:${state ?? ''}`}
      page={overviewPageOf(page)}
      state={stageStateOf(state)}
    />
  );
}
