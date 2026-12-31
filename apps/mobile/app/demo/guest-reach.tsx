import { useLocalSearchParams } from 'expo-router';

import { GuestReach } from '../../src/demo/guestReach/GuestReach.tsx';

export default function GuestReachDemo() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  const from = step === 'cost' || step === 'sent' ? step : 'reach';

  return <GuestReach key={from} from={from} />;
}
