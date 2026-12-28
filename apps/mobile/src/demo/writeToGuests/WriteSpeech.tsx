import { type ReactNode, createContext, useContext, useMemo } from 'react';
import { I18nextProvider } from 'react-i18next';

import type { EventFacts } from './writeSample.ts';
import { type Language, type Speech, speechIn } from './writeWords.ts';

const Speaking = createContext<Speech | null>(null);

export function SpeechProvider({
  language,
  event,
  children,
}: {
  language: Language;
  event?: EventFacts | undefined;
  children: ReactNode;
}) {
  const speech = useMemo(() => speechIn(language, event), [language, event]);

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
