import { useLocalSearchParams } from 'expo-router';

import { GuestReach } from '../../src/demo/guestReach/GuestReach.tsx';
import { reachStepOf } from '../../src/demo/guestReach/guestReachRules.ts';

export default function GuestReachDemo() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  const from = reachStepOf(step);

  return <GuestReach key={from} from={from} />;
}
