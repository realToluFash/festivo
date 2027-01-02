import { useLocalSearchParams } from 'expo-router';

import { languageOf } from '../../src/demo/addingGuests/addingGuestsWords.ts';
import { GuestPageScreen } from '../../src/demo/guestPage/GuestPageScreen.tsx';
import { stateKeyOf } from '../../src/demo/guestPage/guestPageStates.ts';

export default function DemoGuestPage() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <GuestPageScreen key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
