import { useLocalSearchParams } from 'expo-router';

import { DestinationScreen } from '../../src/demo/pagePattern/DestinationScreen.tsx';
import { destinationOf } from '../../src/demo/pagePattern/pagePatternRules.ts';

export default function DemoPagePatternTo() {
  const { what } = useLocalSearchParams<{ what?: string }>();

  return <DestinationScreen to={destinationOf(what)} />;
}
