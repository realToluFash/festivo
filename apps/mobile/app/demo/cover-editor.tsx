import { useLocalSearchParams } from 'expo-router';

import { CoverEditorScreen } from '../../src/demo/coverEditor/CoverEditorScreen.tsx';
import {
  coverStateOf,
  failsOf,
  handsOf,
  opensAtEnd,
} from '../../src/demo/coverEditor/coverEditorRules.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoCoverEditor() {
  const { state, at, photo, fails, words, n } = useLocalSearchParams<{
    state?: string;
    at?: string;
    photo?: string;
    fails?: string;
    words?: string;
    n?: string;
  }>();
  const shown = coverStateOf(state);
  const language = languageOf(words);

  return (
    <CoverEditorScreen
      key={`${language}.${n ?? ''}`}
      state={shown}
      atEnd={opensAtEnd(at)}
      hands={handsOf(photo, shown)}
      fails={failsOf(fails)}
      language={language}
    />
  );
}
