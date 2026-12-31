import { type ReactNode, createContext, useContext } from 'react';
import { I18nextProvider } from 'react-i18next';

import type { EventFacts } from '../writeToGuests/writeSample.ts';
import { SpeechProvider } from '../writeToGuests/WriteSpeech.tsx';
import { type Language, type Speech, speechIn } from './automaticWords.ts';

const Speaking = createContext<Speech | null>(null);

/** The Messages tab's own words round this demo's: the frame and the list ask for theirs. */
export function AutomaticSpeech({
  language,
  event,
  children,
}: {
  language: Language;
  event: EventFacts | undefined;
  children: ReactNode;
}) {
  const speech = speechIn(language);

  return (
    <SpeechProvider language={language} event={event}>
      <I18nextProvider i18n={speech.i18n}>
        <AutomaticWords language={language}>{children}</AutomaticWords>
      </I18nextProvider>
    </SpeechProvider>
  );
}

/** Its own words alone, inside a page that already speaks as the Messages tab does. */
export function AutomaticWords({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  return <Speaking.Provider value={speechIn(language)}>{children}</Speaking.Provider>;
}

export function useWords(): Speech {
  const speech = useContext(Speaking);
  if (speech == null) throw new Error('useWords outside AutomaticSpeech');

  return speech;
}
