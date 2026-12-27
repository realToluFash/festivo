import { useLocalSearchParams } from 'expo-router';

import { GuestListScreen } from '../../src/demo/guestList/GuestListScreen.tsx';
import { choiceOf, stateKeyOf } from '../../src/demo/guestList/guestListRules.ts';

export default function DemoGuestList() {
  const { state, event, filter } = useLocalSearchParams<{
    state?: string;
    event?: string;
    filter?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const id = typeof event === 'string' ? event : null;

  const choice = choiceOf(typeof filter === 'string' ? filter : undefined);

  return (
    <GuestListScreen
      key={`${key}.${id ?? ''}.${choice ?? ''}`}
      state={key}
      event={id}
      filter={choice}
    />
  );
}
