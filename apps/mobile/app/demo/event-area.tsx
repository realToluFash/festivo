import { useLocalSearchParams } from 'expo-router';

import { areaOf } from '../../src/demo/events/EventsSample.ts';
import { AreaOfEvent } from '../../src/demo/overviewStages/AreaOfEvent.tsx';
import { useLanguageUnder } from '../../src/demo/overviewStages/useBehind.ts';
import { WEDDING } from '../../src/demo/overviewStages/overviewWay.ts';

export default function DemoEventArea() {
  const {
    event = WEDDING,
    area,
    words,
  } = useLocalSearchParams<{
    event?: string;
    area?: string;
    words?: string;
  }>();
  const shown = areaOf(area) ?? 'menu';
  const language = useLanguageUnder(words);

  return (
    <AreaOfEvent
      key={`${event}:${shown}:${language}`}
      id={event}
      area={shown === 'overview' ? 'menu' : shown}
      language={language}
    />
  );
}
