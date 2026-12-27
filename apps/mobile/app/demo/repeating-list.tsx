import { useLocalSearchParams } from 'expo-router';

import { RepeatingListScreen } from '../../src/demo/repeatingList/RepeatingListScreen.tsx';
import { kindOf, stateOf } from '../../src/demo/repeatingList/repeatingListRules.ts';

export default function DemoRepeatingList() {
  const { list, state } = useLocalSearchParams<{ list?: string; state?: string }>();
  const kind = kindOf(list);
  const start = stateOf(state);

  return <RepeatingListScreen key={`${kind}.${start}`} kind={kind} state={start} />;
}
