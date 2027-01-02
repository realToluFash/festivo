import { useLocalSearchParams } from 'expo-router';

import { SharedSheetScreen } from '../../src/demo/sharedSheet/SharedSheetScreen.tsx';
import { pickerOf, stateOf } from '../../src/demo/sharedSheet/sharedSheetRules.ts';

export default function DemoSharedSheet() {
  const { state, picker } = useLocalSearchParams<{ state?: string; picker?: string }>();
  const start = stateOf(state);
  const opens = pickerOf(picker);

  return <SharedSheetScreen key={`${start}.${opens ?? ''}`} state={start} picker={opens} />;
}
