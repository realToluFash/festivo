import { useLocalSearchParams } from 'expo-router';

import { PagePatternScreen } from '../../src/demo/pagePattern/PagePatternScreen.tsx';
import { menuOpenOf, patternStateOf } from '../../src/demo/pagePattern/pagePatternRules.ts';

export default function DemoPagePattern() {
  const { state, menu } = useLocalSearchParams<{ state?: string; menu?: string }>();
  const start = { state: patternStateOf(state), menu: menuOpenOf(menu) };

  return <PagePatternScreen key={JSON.stringify(start)} start={start} />;
}
