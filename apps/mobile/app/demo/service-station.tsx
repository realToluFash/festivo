import { useLocalSearchParams } from 'expo-router';

import { KitchenStationDemo } from '../../src/demo/kitchenStation/KitchenStationDemo.tsx';
import { stateKeyOf } from '../../src/demo/kitchenStation/stationStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoServiceStation() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return (
    <KitchenStationDemo key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />
  );
}
