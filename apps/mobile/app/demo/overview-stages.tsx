import { useLocalSearchParams } from 'expo-router';

import { useFromList } from '../../src/demo/eventsHome/useFromList.ts';
import { CanRunFloorScreen } from '../../src/demo/newDates/CanRunFloor.tsx';
import { CAN_RUN_FLOOR } from '../../src/demo/newDates/canRunFloorHref.ts';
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

  if (state === CAN_RUN_FLOOR) return <CanRunFloorScreen language={language} />;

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
