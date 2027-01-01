import { useLocalSearchParams } from 'expo-router';

import { RepeatingListScreen } from '../../src/demo/repeatingList/RepeatingListScreen.tsx';
import { kindOf, stateOf } from '../../src/demo/repeatingList/repeatingListRules.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoRepeatingList() {
  const { list, state, words } = useLocalSearchParams<{
    list?: string;
    state?: string;
    words?: string;
  }>();
  const kind = kindOf(list);
  const start = stateOf(state);
  const language = languageOf(words);

  return (
    <RepeatingListScreen
      key={`${kind}.${start}.${language}`}
      kind={kind}
      state={start}
      language={language}
    />
  );
}
