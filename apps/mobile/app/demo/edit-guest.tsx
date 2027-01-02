import { useLocalSearchParams } from 'expo-router';

import { languageOf } from '../../src/demo/addingGuests/addingGuestsWords.ts';
import { STARTS, stateKeyOf } from '../../src/demo/editGuest/editGuestStates.ts';
import { GuestPageFrom } from '../../src/demo/guestPage/GuestPageScreen.tsx';

export default function DemoEditGuest() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return (
    <GuestPageFrom
      key={`${key}.${language}.${n ?? ''}`}
      start={STARTS[key].page}
      language={language}
    />
  );
}
