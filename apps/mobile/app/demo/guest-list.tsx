import { useLocalSearchParams } from 'expo-router';

import { GuestListScreen } from '../../src/demo/guestList/GuestListScreen.tsx';
import { stateKeyOf } from '../../src/demo/guestList/guestListRules.ts';

export default function DemoGuestList() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);

  return <GuestListScreen key={key} state={key} />;
}
