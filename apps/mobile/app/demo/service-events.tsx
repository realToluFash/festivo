import { useLocalSearchParams } from 'expo-router';

import { roleOf } from '../../src/demo/serviceEvents/events.ts';
import { ServiceEventsDemo } from '../../src/demo/serviceEvents/ServiceEventsDemo.tsx';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoServiceEvents() {
  const { state, words, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    n?: string;
  }>();
  const role = roleOf(typeof state === 'string' ? state : undefined);
  const language = languageOf(typeof words === 'string' ? words : undefined);

  return <ServiceEventsDemo key={`${role}.${language}.${n ?? ''}`} {...{ role, language }} />;
}
