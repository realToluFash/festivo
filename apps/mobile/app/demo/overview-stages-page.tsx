import { useLocalSearchParams } from 'expo-router';

import { overviewPageOf } from '../../src/demo/overviewHome/overviewHomeRules.ts';
import { StagePage } from '../../src/demo/overviewStages/StagePage.tsx';
import { useLanguageUnder } from '../../src/demo/overviewStages/useBehind.ts';
import { stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStagesPage() {
  const { page, state, event, words } = useLocalSearchParams<{
    page?: string;
    state?: string;
    event?: string;
    words?: string;
  }>();
  const language = useLanguageUnder(words);

  return (
    <StagePage
      key={`${page ?? ''}:${state ?? ''}:${event ?? ''}:${language}`}
      page={overviewPageOf(page)}
      state={stageStateOf(state)}
      event={typeof event === 'string' ? event : null}
      language={language}
    />
  );
}
