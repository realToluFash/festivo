import { useLocalSearchParams } from 'expo-router';

import { HoursScreen } from '../../src/demo/correctTimes/HoursScreen.tsx';
import { stateKeyOf } from '../../src/demo/correctTimes/hoursStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoCorrectTimes() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <HoursScreen key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
