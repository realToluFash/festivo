import { useLocalSearchParams } from 'expo-router';

import { WriteForEvent } from '../../src/demo/writeToGuests/Route.tsx';
import { WriteScreen } from '../../src/demo/writeToGuests/WriteScreen.tsx';
import { stateKeyOf } from '../../src/demo/writeToGuests/writeStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoWriteToGuests() {
  const { state, words, event, to, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    event?: string;
    to?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);
  if (typeof event === 'string')
    return (
      <WriteForEvent
        key={`${event}.${to ?? ''}.${language}`}
        event={event}
        asked={typeof to === 'string' ? to : null}
        typed={typeof state === 'string' ? key : null}
        language={language}
      />
    );

  return <WriteScreen key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
