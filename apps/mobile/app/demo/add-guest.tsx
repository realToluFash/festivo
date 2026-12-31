import { useLocalSearchParams } from 'expo-router';

import { AddGuestScreen } from '../../src/demo/addGuest/AddGuestScreen.tsx';
import { stateKeyOf } from '../../src/demo/addGuest/guestFormStates.ts';
import { languageOf } from '../../src/demo/addingGuests/addingGuestsWords.ts';

export default function DemoAddGuest() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <AddGuestScreen key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
