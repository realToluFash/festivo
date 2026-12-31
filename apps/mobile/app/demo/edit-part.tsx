import { useLocalSearchParams } from 'expo-router';

import { EditPartDemo } from '../../src/demo/editPart/EditPartDemo.tsx';
import { stateKeyOf } from '../../src/demo/editPart/partStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoEditPart() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <EditPartDemo key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
