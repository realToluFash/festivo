import { useLocalSearchParams } from 'expo-router';

import { useFromList } from '../../src/demo/eventsHome/useFromList.ts';
import { OverviewStagesScreen } from '../../src/demo/overviewStages/StageScreen.tsx';
import { opensAtEnd, stageStateOf } from '../../src/demo/overviewStages/overviewStagesRules.ts';

export default function DemoOverviewStages() {
  const { state, at, event, list, n } = useLocalSearchParams<{
    state?: string;
    at?: string;
    event?: string;
    list?: string;
    n?: string;
  }>();
  const id = typeof event === 'string' ? event : null;
  useFromList(id, list, n);

  return (
    <OverviewStagesScreen
      key={`${list ?? ''}.${n ?? ''}`}
      state={stageStateOf(state)}
      atEnd={opensAtEnd(at)}
      event={id}
    />
  );
}
