import { useLocalSearchParams } from 'expo-router';
import { type ReactNode, createContext, useContext, useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { DemoDock, DockSwitch } from '../bandHolds/Reach.tsx';
import {
  type HeldLanguage,
  type HeldRefresh,
  heldLanguageOf,
  heldRefreshOf,
} from './heldRefresh.ts';

const OutContext = createContext<boolean | null>(null);

/** Whether the held reload is out, or null where the page holds none. */
export function useHeldRefresh(): boolean | null {
  return useContext(OutContext);
}

/** sc-200744: with `?refresh=idle` or `?refresh=out`, a reload that starts and ends only from the dock, with no Offline band, in the app's language or `?lang=`. */
export function HeldRefreshProvider({ children }: { children: ReactNode }) {
  const params = useLocalSearchParams<{ refresh?: string; lang?: string }>();
  const start = heldRefreshOf(params.refresh);
  const language = heldLanguageOf(params.lang);

  if (start == null) return children;

  return (
    <Holding key={`${start}|${language ?? ''}`} start={start} language={language}>
      {children}
    </Holding>
  );
}

const WORDS = { on: 'At rest', off: 'Reload out' };

function Holding({
  start,
  language,
  children,
}: {
  start: HeldRefresh;
  language: HeldLanguage | null;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  const [out, setOut] = useState(start === 'out');
  const words = useMemo(
    () => (language == null ? i18n : i18n.cloneInstance({ lng: language, initAsync: false })),
    [i18n, language],
  );

  return (
    <I18nextProvider i18n={words}>
      <OutContext.Provider value={out}>{children}</OutContext.Provider>
      <DemoDock testID="demo.refresh">
        <DockSwitch
          on={!out}
          words={WORDS}
          onPress={() => setOut((was) => !was)}
          testID="demo.refresh.switch"
        />
      </DemoDock>
    </I18nextProvider>
  );
}
