import { type ReactNode, createContext, useContext } from 'react';

import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { type ListWords, listWords } from './guestListWords.ts';

const Speaking = createContext<ListWords | null>(null);

export function ListSpeech({ language, children }: { language: Language; children: ReactNode }) {
  return <Speaking.Provider value={listWords(language)}>{children}</Speaking.Provider>;
}

export function useListWords(): ListWords {
  const words = useContext(Speaking);
  if (words == null) throw new Error('useListWords outside ListSpeech');

  return words;
}
