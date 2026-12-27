import { useLocalSearchParams } from 'expo-router';

import { AddGuestRoute } from '../../src/demo/addGuest/AddGuestRoute.tsx';
import { stateOf } from '../../src/demo/addGuest/addGuestRules.ts';

export default function DemoAddGuest() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const start = stateOf(state);

  return <AddGuestRoute key={start} state={start} />;
}
