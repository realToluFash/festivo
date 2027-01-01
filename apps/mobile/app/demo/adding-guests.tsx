import { useLocalSearchParams } from 'expo-router';

import { AddingGuestsScreen } from '../../src/demo/addingGuests/AddingGuestsScreen.tsx';
import { stateKeyOf } from '../../src/demo/addingGuests/addingGuestsStates.ts';
import { languageOf } from '../../src/demo/addingGuests/addingGuestsWords.ts';

export default function DemoAddingGuests() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return (
    <AddingGuestsScreen key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />
  );
}
