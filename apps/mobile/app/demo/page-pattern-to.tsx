import { useLocalSearchParams } from 'expo-router';

import { DestinationScreen } from '../../src/demo/pagePattern/DestinationScreen.tsx';
import { destinationOf } from '../../src/demo/pagePattern/pagePatternRules.ts';

export default function DemoPagePatternTo() {
  const { what, from } = useLocalSearchParams<{ what?: string; from?: string }>();

  return <DestinationScreen to={destinationOf(what)} from={from} />;
}
