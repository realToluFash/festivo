import { useLocalSearchParams } from 'expo-router';

import { ScanCodeDemo } from '../../src/demo/scanCode/ScanCodeDemo.tsx';
import { stateKeyOf } from '../../src/demo/scanCode/scanCodeStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoScanCode() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <ScanCodeDemo key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
