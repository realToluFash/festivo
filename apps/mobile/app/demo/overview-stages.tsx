import { useLocalSearchParams } from 'expo-router';

import { useFromList } from '../../src/demo/eventsHome/useFromList.ts';
import { OverviewStagesScreen } from '../../src/demo/overviewStages/StageScreen.tsx';
import { useLanguageUnder } from '../../src/demo/overviewStages/useBehind.ts';
import { opensAtEnd, stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStages() {
  const { state, at, event, list, words, n } = useLocalSearchParams<{
    state?: string;
    at?: string;
    event?: string;
    list?: string;
    words?: string;
    n?: string;
  }>();
  const id = typeof event === 'string' ? event : null;
  useFromList(id, list, n);
  const language = useLanguageUnder(words);

  return (
    <OverviewStagesScreen
      key={`${list ?? ''}.${n ?? ''}`}
      state={stageStateOf(state)}
      atEnd={opensAtEnd(at)}
      event={id}
      language={language}
    />
  );
}
