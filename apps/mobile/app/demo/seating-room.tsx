import { useLocalSearchParams } from 'expo-router';

import { SeatingRoomScreen } from '../../src/demo/seatingRoom/SeatingRoomScreen.tsx';
import { stateKeyOf } from '../../src/demo/seatingRoom/seatingRoomStates.ts';
import { languageOf } from '../../src/demo/seatingRoom/seatingRoomWords.ts';

export default function DemoSeatingRoom() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return (
    <SeatingRoomScreen key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />
  );
}
