import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { RepeatingListScreen } from '../../src/demo/repeatingList/RepeatingListScreen.tsx';
import { kindOf, stateOf } from '../../src/demo/repeatingList/repeatingListRules.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoRepeatingList() {
  const { i18n } = useTranslation();
  const { list, state, words } = useLocalSearchParams<{
    list?: string;
    state?: string;
    words?: string;
  }>();
  const kind = kindOf(list);
  const start = stateOf(state);
  const language = languageOf(words ?? i18n.resolvedLanguage);

  return (
    <RepeatingListScreen
      key={`${kind}.${start}.${language}`}
      kind={kind}
      state={start}
      language={language}
    />
  );
}
