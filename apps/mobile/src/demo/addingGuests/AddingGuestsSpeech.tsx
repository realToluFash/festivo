import { countryChoices } from '@soirely/domain';
import { type ReactNode, createContext, useContext, useMemo } from 'react';
import { I18nextProvider } from 'react-i18next';

import { type Language, type Say, speechIn } from './addingGuestsWords.ts';

interface Spoken {
  language: Language;
  t: Say;
  countryName: (code: string) => string;
}

function spokenIn(language: Language): Spoken {
  const { t } = speechIn(language);
  const names = new Map(countryChoices(language).map(({ code, name }) => [code, name]));

  return { language, t, countryName: (code) => names.get(code) ?? code };
}

const Speaking = createContext<Spoken | null>(null);

export function SpeechProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const spoken = useMemo(() => spokenIn(language), [language]);

  return (
    <I18nextProvider i18n={speechIn(language).i18n}>
      <Speaking.Provider value={spoken}>{children}</Speaking.Provider>
    </I18nextProvider>
  );
}

export function useSpeech(): Spoken {
  const spoken = useContext(Speaking);
  if (spoken == null) throw new Error('useSpeech outside SpeechProvider');

  return spoken;
}
