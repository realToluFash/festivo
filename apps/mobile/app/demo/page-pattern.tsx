import { useLocalSearchParams } from 'expo-router';

import { PagePatternScreen } from '../../src/demo/pagePattern/PagePatternScreen.tsx';
import {
  eventTitleOf,
  menuOpenOf,
  patternStateOf,
} from '../../src/demo/pagePattern/pagePatternRules.ts';

export default function DemoPagePattern() {
  const { state, menu, event } = useLocalSearchParams<{
    state?: string;
    menu?: string;
    event?: string;
  }>();
  const start = {
    state: patternStateOf(state),
    menu: menuOpenOf(menu),
    title: eventTitleOf(event),
  };

  return <PagePatternScreen key={JSON.stringify(start)} start={start} />;
}
