import { useLocalSearchParams } from 'expo-router';

import { GrowingFieldScreen } from '../../src/demo/growingField/GrowingFieldScreen.tsx';
import { stateOf } from '../../src/demo/growingField/growingFieldRules.ts';

export default function DemoGrowingField() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const start = stateOf(state);

  return <GrowingFieldScreen key={start} state={start} />;
}
