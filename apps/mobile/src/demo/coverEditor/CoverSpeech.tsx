import { type ReactNode, createContext, useContext, useMemo } from 'react';

import type { Language } from '../writeToGuests/writeWords.ts';
import { type CoverWords, coverWordsIn } from './coverEditorWords.ts';

const Speaking = createContext<{ language: Language; W: CoverWords }>({
  language: 'en',
  W: coverWordsIn('en'),
});

export function CoverSpeech({ language, children }: { language: Language; children: ReactNode }) {
  const speech = useMemo(() => ({ language, W: coverWordsIn(language) }), [language]);

  return <Speaking.Provider value={speech}>{children}</Speaking.Provider>;
}

export function useCoverWords(): CoverWords {
  return useContext(Speaking).W;
}

export function useCoverLanguage(): Language {
  return useContext(Speaking).language;
}
