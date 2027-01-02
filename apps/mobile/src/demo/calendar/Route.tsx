import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PHONE_TAB_BAR, type Tab } from '../../components/TodayCover.tsx';
import type { Tell } from '../../components/TodayParts.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { OrgSwitcherProvider } from '../OrgSwitcher.tsx';
import { type Place, switcherStateOf } from '../OrgSwitcherModel.ts';
import { useCoverStatusBar } from '../Welcome.tsx';
import { layoutOf } from '../../components/settingsShell.ts';
import { settingsHref } from '../settings/Route.tsx';
import { useKeptUnder } from '../useKeptUnder.ts';
import { lookingAs } from '../settings/sample.ts';
import { tabFoot } from '../tabFoot.ts';
import { placesOf } from './calendarPlaces.ts';
import { CalendarScreen } from './CalendarScreen.tsx';
import { languageOf, speechIn } from './calendarSpeech.ts';
import { stateNamed } from './calendarStates.ts';
import { type Shell, ShellContext, type ShellSection } from '../../components/settingsShell.ts';
import { PageToast } from '../../components/Summary.tsx';

/** The Calendar on sample data, in the tabs' shell: Today, Events and Settings a tab away. */
export function CalendarShell({
  switcher,
  places = null,
  children,
}: {
  switcher?: string | undefined;
  places?: readonly Place[] | null;
  children: ReactNode;
}) {
  const layout = layoutOf(useLayout().kind);
  const insets = useSafeAreaInsets();
  const [told, setTold] = useState<string>();
  const tell = useCallback<Tell>((words) => setTold(words), []);

  useCoverStatusBar('dark', false);

  const openSection = useCallback(
    (section: ShellSection) => router.push(settingsHref('owner', section)),
    [],
  );
  const toSettings = useCallback(() => router.push(settingsHref('owner', null)), []);
  const onTab = useCallback(
    (tab: Tab) => {
      if (tab === 'Today') router.replace('/demo/today');
      else if (tab === 'Events') router.replace('/demo/events');
      else if (tab === 'Settings') toSettings();
    },
    [toSettings],
  );
  const shell = useMemo<Shell>(
    () => ({
      layout,
      viewer: 'owner',
      looking: lookingAs('owner'),
      open: null,
      openSection,
      toSettings,
      tell,
      onTab,
      listColumn: null,
    }),
    [layout, openSection, toSettings, tell, onTab],
  );
  const foot = tabFoot(insets.bottom);

  return (
    <ShellContext.Provider value={shell}>
      <OrgSwitcherProvider state={switcherStateOf(switcher)} places={places} tell={tell}>
        <View style={styles.fill}>
          {children}
          {told != null && (
            <PageToast
              words={told}
              onClose={() => setTold(undefined)}
              bottom={
                layout === 'phone'
                  ? foot + PHONE_TAB_BAR + tokens.spaceMd
                  : Math.max(insets.bottom, tokens.spaceLg)
              }
            />
          )}
        </View>
      </OrgSwitcherProvider>
    </ShellContext.Provider>
  );
}

/** /demo/calendar, with ?state= for each of its states and ?words= for their language. */
export function CalendarRoute() {
  const params = useLocalSearchParams<{
    state?: string;
    words?: string;
    switcher?: string;
    n?: string;
  }>();
  const state = stateNamed(params.state);
  const language = languageOf(params.words);
  useKeptUnder();

  return (
    <I18nextProvider
      key={`${state}.${language}.${params.switcher ?? ''}.${params.n ?? ''}`}
      i18n={speechIn(language).i18n}
    >
      <CalendarShell switcher={params.switcher} places={placesOf(state)}>
        <CalendarScreen state={state} language={language} />
      </CalendarShell>
    </I18nextProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.colorCard },
});
