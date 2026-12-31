import { useLocalSearchParams } from 'expo-router';

import { NewEventDemo } from '../../src/demo/newEvent/NewEventDemo.tsx';
import { cardOf, openerOf, stateKeyOf } from '../../src/demo/newEvent/newEventStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

type Params = Partial<Record<'state' | 'words' | 'from' | 'at' | 'n', string>>;

export default function DemoNewEvent() {
  const { state, words, from, at, n } = useLocalSearchParams<Params>();
  const key = stateKeyOf(state);
  const language = languageOf(words);
  const opener = openerOf(from);

  return (
    <NewEventDemo
      key={`${key}.${language}.${opener ?? ''}.${at ?? ''}.${n ?? ''}`}
      state={key}
      language={language}
      from={opener}
      at={cardOf(at)}
    />
  );
}
