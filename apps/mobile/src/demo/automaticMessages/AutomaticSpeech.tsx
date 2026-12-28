import { type ReactNode, createContext, useContext } from 'react';
import { I18nextProvider } from 'react-i18next';

import { SpeechProvider } from '../writeToGuests/WriteSpeech.tsx';
import { type Language, type Speech, speechIn } from './automaticWords.ts';

const Speaking = createContext<Speech | null>(null);

/** The Messages tab's own words round this demo's: the frame and the list ask for theirs. */
export function AutomaticSpeech({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const speech = speechIn(language);

  return (
    <SpeechProvider language={language}>
      <I18nextProvider i18n={speech.i18n}>
        <Speaking.Provider value={speech}>{children}</Speaking.Provider>
      </I18nextProvider>
    </SpeechProvider>
  );
}

export function useWords(): Speech {
  const speech = useContext(Speaking);
  if (speech == null) throw new Error('useWords outside AutomaticSpeech');

  return speech;
}
