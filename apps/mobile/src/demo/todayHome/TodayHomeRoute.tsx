import { type Href, router, useFocusEffect, useNavigation } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  type Looking,
  type Shell,
  ShellContext,
  type ShellSection,
  layoutOf,
} from '../../components/settingsShell.ts';
import { PageToast } from '../../components/Summary.tsx';
import { PHONE_TAB_BAR, type Tab } from '../../components/TodayCover.tsx';
import type { Tell } from '../../components/TodayParts.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { OrgSwitcherProvider, useCurrentPlace } from '../OrgSwitcher.tsx';
import type { Place } from '../OrgSwitcherModel.ts';
import { settingsHref } from '../settings/Route.tsx';
import { lookingAs } from '../settings/sample.ts';
import { useCoverStatusBar } from '../Welcome.tsx';
import type { TodayLink } from './homeLinks.ts';
import { TodayHomeScreen } from './TodayHomeScreen.tsx';
import { type Language, languageOf, speechIn } from './todayHomeSpeech.ts';
import { useKeptUnder } from '../useKeptUnder.ts';
import { tabFoot } from '../tabFoot.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

export const IRE: Place = { id: 'org-ire-events', name: 'Ire Events', role: 'Owner' };
const OTHERS: readonly Place[] = [
  { id: 'org-casa-lumen', name: 'Casa Lumen Eventos', role: 'Admin' },
  {
    id: 'org-atelier-celeste-receptions',
    name: 'Atelier Céleste Réceptions et Mariages',
    role: 'Member',
  },
];
export const AS_OWNER = [IRE, ...OTHERS] as const;
export const AS_MEMBER = [{ ...IRE, role: 'Member' }, ...OTHERS] as const;

export const EFE: Looking = {
  name: 'Efe Okonjo',
  initials: 'EO',
  email: 'efe@ire.events',
  role: 'Member',
};

/** A top screen's own shell: the other tabs a press away, and Back to the list of demos. */
export function TodayHomeShell({
  at = 'Today',
  looking,
  places,
  children,
}: {
  at?: Tab;
  looking: Looking;
  places: readonly Place[] | null;
  children: ReactNode;
}) {
  const layout = layoutOf(useLayout().kind);
  const insets = useSafeAreaInsets();
  const [told, setTold] = useState<string>();
  const tell = useCallback<Tell>((words) => setTold(words), []);
  const toList = useCallback(() => router.dismissTo('/demo'), []);
  const navigation = useNavigation();

  useCoverStatusBar('dark', false);
  // Signed in, the steps behind are gone: Back goes to the list, never into sign-in.
  useSystemBack(true, toList);
  useFocusEffect(
    useCallback(() => {
      const demo = navigation.getParent();
      demo?.setOptions({ gestureEnabled: false });

      return () => demo?.setOptions({ gestureEnabled: true });
    }, [navigation]),
  );

  const viewer = looking.role === 'Member' ? 'member' : 'owner';
  const shell = useMemo<Shell>(
    () => ({
      layout,
      viewer,
      looking,
      open: null,
      openSection: (section: ShellSection) => router.push(settingsHref(viewer, section)),
      toSettings: () => router.push(settingsHref(viewer, null)),
      tell,
      onTab: (tab: Tab) => {
        if (tab === 'Settings') router.replace('/demo/settings');
        else if (tab !== at) router.replace(`/demo/${tab.toLowerCase()}` as Href);
      },
      listColumn: null,
    }),
    [at, layout, viewer, looking, tell],
  );

  return (
    <ShellContext.Provider value={shell}>
      <OrgSwitcherProvider state={null} places={places} tell={tell}>
        <View style={styles.fill}>
          {children}
          {told != null && (
            <PageToast
              words={told}
              onClose={() => setTold(undefined)}
              bottom={
                layout === 'phone'
                  ? tabFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceMd
                  : Math.max(insets.bottom, tokens.spaceLg)
              }
            />
          )}
        </View>
      </OrgSwitcherProvider>
    </ShellContext.Provider>
  );
}

function Shown({ state, language }: { state: StateName; language: Language }) {
  const place = useCurrentPlace();

  return (
    <TodayHomeScreen
      key={place?.id}
      state={state}
      language={language}
      holds={place == null || place.id === IRE.id}
    />
  );
}

/** /demo/today, with ?state= for each of its states and ?words= for their language. */
export function TodayHomeRoute({ state, link }: { state: StateName; link: TodayLink }) {
  const language = languageOf(link.words);
  const member = STATES[state].who.role === 'Member';
  useKeptUnder();

  return (
    <I18nextProvider key={`${state}.${language}.${link.n ?? ''}`} i18n={speechIn(language).i18n}>
      <TodayHomeShell
        looking={member ? EFE : lookingAs('owner')}
        places={link.state == null ? null : member ? AS_MEMBER : AS_OWNER}
      >
        <Shown state={state} language={language} />
      </TodayHomeShell>
    </I18nextProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: tokens.colorCard } });
