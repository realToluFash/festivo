import { useLocalSearchParams } from 'expo-router';

import { useFromList } from '../../src/demo/eventsHome/useFromList.ts';
import { GuestListRoute } from '../../src/demo/guestList/Route.tsx';
import { choiceOf, stateKeyOf } from '../../src/demo/guestList/guestListRules.ts';
import { useLanguageUnder } from '../../src/demo/overviewStages/useBehind.ts';

export default function DemoGuestList() {
  const { state, event, filter, words, n, list } = useLocalSearchParams<{
    state?: string;
    event?: string;
    list?: string;
    filter?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const id = typeof event === 'string' ? event : null;
  useFromList(id, list, n);

  const choice = choiceOf(typeof filter === 'string' ? filter : undefined);
  const language = useLanguageUnder(typeof words === 'string' ? words : undefined);

  return (
    <GuestListRoute
      key={`${key}.${id ?? ''}.${choice ?? ''}.${language}.${list ?? ''}.${n ?? ''}`}
      state={key}
      event={id}
      filter={choice}
      language={language}
    />
  );
}
