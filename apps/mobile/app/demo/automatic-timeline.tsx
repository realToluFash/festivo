import { useLocalSearchParams } from 'expo-router';

import { AutomaticScreen } from '../../src/demo/automaticMessages/AutomaticScreen.tsx';
import { stateKeyOf } from '../../src/demo/automaticMessages/automaticStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoAutomaticTimeline() {
  const { state, words } = useLocalSearchParams<{ state?: string; words?: string }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <AutomaticScreen key={`${key}.${language}`} state={key} language={language} />;
}
