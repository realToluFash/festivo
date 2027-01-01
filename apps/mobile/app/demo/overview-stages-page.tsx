import { useLocalSearchParams } from 'expo-router';

import { overviewPageOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';
import { StagePage } from '../../src/demo/overviewStages/StagePage.tsx';
import { stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStagesPage() {
  const { page, state, event, answers } = useLocalSearchParams<{
    page?: string;
    state?: string;
    event?: string;
    answers?: string;
  }>();

  return (
    <StagePage
      key={`${page ?? ''}:${state ?? ''}:${event ?? ''}:${answers ?? ''}`}
      page={overviewPageOf(page)}
      state={stageStateOf(state)}
      event={typeof event === 'string' ? event : null}
      answers={typeof answers === 'string' ? answers : undefined}
    />
  );
}
