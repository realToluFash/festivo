import { useLocalSearchParams } from 'expo-router';

import { WriteScreen } from '../../src/demo/writeToGuests/WriteScreen.tsx';
import { stateKeyOf } from '../../src/demo/writeToGuests/writeStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoWriteToGuests() {
  const { state, words } = useLocalSearchParams<{ state?: string; words?: string }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <WriteScreen key={`${key}.${language}`} state={key} language={language} />;
}
