import { useLocalSearchParams } from 'expo-router';

import { GuestListScreen } from '../../src/demo/guestList/GuestListScreen.tsx';
import { stateKeyOf } from '../../src/demo/guestList/guestListRules.ts';

export default function DemoGuestList() {
  const { state, event } = useLocalSearchParams<{ state?: string; event?: string }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const id = typeof event === 'string' ? event : null;

  return <GuestListScreen key={`${key}.${id ?? ''}`} state={key} event={id} />;
}
