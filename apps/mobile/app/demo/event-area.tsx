import { useLocalSearchParams } from 'expo-router';

import { areaOf } from '../../src/demo/events/EventsSample.ts';
import { frameInOf } from '../../src/demo/events/everyAreaAssistant.ts';
import { AreaOfEvent } from '../../src/demo/overviewStages/AreaOfEvent.tsx';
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

  return (
    <AreaOfEvent
      key={`${event}:${shown}:${words ?? ''}`}
      id={event}
      area={shown === 'overview' ? 'menu' : shown}
      language={frameInOf(words)}
    />
  );
}
