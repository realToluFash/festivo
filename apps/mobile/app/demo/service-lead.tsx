import { useLocalSearchParams } from 'expo-router';

import { ServiceLeadDemo } from '../../src/demo/serviceLead/ServiceLeadDemo.tsx';
import { stateKeyOf } from '../../src/demo/serviceLead/leadStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoServiceLead() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const key = stateKeyOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <ServiceLeadDemo key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}
