import { useLocalSearchParams } from 'expo-router';

import { ServiceNextDemo } from '../../src/demo/serviceNext/ServiceNextDemo.tsx';
import { stateKeyOf } from '../../src/demo/serviceNext/nextStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoServiceNext() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <ServiceNextDemo key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
