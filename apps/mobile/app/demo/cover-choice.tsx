import { useLocalSearchParams } from 'expo-router';

import { CoverChoiceScreen } from '../../src/demo/coverChoice/CoverChoiceScreen.tsx';
import { coverStateOf, startOf } from '../../src/demo/coverChoice/coverChoiceRules.ts';

export default function DemoCoverChoice() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const start = startOf(coverStateOf(state));

  return <CoverChoiceScreen key={start.state} start={start} />;
}
