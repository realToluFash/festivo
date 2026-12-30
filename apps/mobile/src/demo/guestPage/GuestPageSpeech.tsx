import { type ReactNode, createContext, useContext } from 'react';
import { I18nextProvider } from 'react-i18next';

import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { type Speech, speechIn } from './guestPageWords.ts';

const Speaking = createContext<Speech | null>(null);

/** The app's own parts under it ask the same instance for their words. */
export function SpeechProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const speech = speechIn(language);

  return (
    <I18nextProvider i18n={speech.i18n}>
      <Speaking.Provider value={speech}>{children}</Speaking.Provider>
    </I18nextProvider>
  );
}

export function useSpeech(): Speech {
  const speech = useContext(Speaking);
  if (speech == null) throw new Error('useSpeech outside SpeechProvider');

  return speech;
}
