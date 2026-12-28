import { useLocalSearchParams } from 'expo-router';

import { SeatingRoomScreen } from '../../src/demo/seatingRoom/SeatingRoomScreen.tsx';
import { languageOf } from '../../src/demo/seatingRoom/seatingRoomWords.ts';

export default function DemoSeatingRoom() {
  const { state, event, words, n } = useLocalSearchParams<{
    state?: string;
    event?: string;
    words?: string;
    n?: string;
  }>();
  const key = typeof state === 'string' ? state : undefined;
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return (
    <SeatingRoomScreen
      key={`${key}.${event}.${language}.${n ?? ''}`}
      state={key}
      event={typeof event === 'string' ? event : null}
      language={language}
    />
  );
}
