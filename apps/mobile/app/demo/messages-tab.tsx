import { useLocalSearchParams } from 'expo-router';

import { WriteShell } from '../../src/demo/writeToGuests/WriteScreen.tsx';
import { TAB_STARTS, tabKeyOf } from '../../src/demo/writeToGuests/tabStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoMessagesTab() {
  const { state, words } = useLocalSearchParams<{ state?: string; words?: string }>();
  const key = tabKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return (
    <WriteShell
      key={`${key}.${language}`}
      begin={TAB_STARTS[key]}
      language={language}
      about={null}
    />
  );
}
