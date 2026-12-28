import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ComponentType, useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Toast } from '../../components/Toast.tsx';
import { SECTION_HREF } from '../../kit/appNav.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { useBoldTextSwitch } from '../boldText/boldTextStore.ts';
import { OrgSwitcherProvider, PausedHere } from '../OrgSwitcher.tsx';
import { ReachProvider } from '../bandHolds/Reach.tsx';
import { switcherStateOf } from '../OrgSwitcherModel.ts';
import { PHONE_TAB_BAR, type Tab } from '../../components/TodayCover.tsx';
import type { Tell } from '../../components/TodayParts.tsx';
import { useCoverStatusBar } from '../Welcome.tsx';
import { AccountSection } from './Account.tsx';
import { AuditLogSection } from './AuditLog.tsx';
import { DataHubSection } from './DataHub.tsx';
import { type DataPage, dataViewerOf } from './DataModel.ts';
import { DataOpenContext } from './DataParts.tsx';
import { EmailDomainsSection } from './EmailDomains.tsx';
import { SeenBy } from './Frame.tsx';
import { MembersSection } from './Members.tsx';
import { NotificationsSection } from './Notifications.tsx';
import { OrganisationSection } from './Organisation.tsx';
import { PersonalisationSection } from './Personalisation.tsx';
import { PlanOpenContext, PlanSection } from './Plan.tsx';
import { holdChoice, schemeOf } from './PersonalisationModel.ts';
import { lookingAs, managesOrganisation, memberLooking, SECTIONS, viewerOf } from './sample.ts';
import { underSavedName, useSavedName } from './savedName.ts';
import { SecuritySection } from './Security.tsx';
import { heldOf, pausedStandsIn } from './HeldModel.ts';
import { HeldRefreshProvider } from './HeldRefresh.tsx';
import { WayBackToNone } from '../../components/wayBackToNone.ts';
import { boardFrom, fromNoneOf, noOrgHome } from './fromNone.ts';
import { SettingsColumn, SettingsHome, sectionsFor } from './SettingsHome.tsx';
import { SignInRulesSection } from './SignInRules.tsx';
import { SingleSignOnSection } from './SingleSignOn.tsx';
import {
  layoutOf,
  type Looking,
  type Shell,
  ShellContext,
  type ShellSection,
  type Viewer,
} from '../../components/settingsShell.ts';

const PAGES: Record<ShellSection, ComponentType> = {
  account: AccountSection,
  security: SecuritySection,
  notifications: NotificationsSection,
  personalisation: PersonalisationSection,
  organisation: OrganisationSection,
  members: MembersSection,
  signInRules: SignInRulesSection,
};

const DATA_PAGES: Record<DataPage, ComponentType> = {
  hub: DataHubSection,
  emailDomains: EmailDomainsSection,
  auditLog: AuditLogSection,
};

const ANA = 'ana.souza@ire.events';

/** The demo's paths are the app's own under /demo: /demo/settings/sign-in-rules; Personalisation's is ahead of the app's. */
export function slugOf(section: ShellSection): string {
  if (section === 'personalisation') return 'personalisation';

  return SECTION_HREF[section].slice('/settings/'.length);
}

export function sectionOfSlug(slug: string | undefined): ShellSection | null {
  return SECTIONS.find((section) => slugOf(section) === slug) ?? null;
}

export function settingsHref(
  viewer: Viewer,
  section: ShellSection | null,
  state?: string,
  from?: string,
): Href {
  const query = [
    state == null ? '' : `state=${state}`,
    viewer === 'owner' ? '' : `as=${viewer}`,
    from == null ? '' : `from=${from}`,
  ]
    .filter((part) => part !== '')
    .join('&');
  const path = section == null ? '/demo/settings' : `/demo/settings/${slugOf(section)}`;

  return `${path}${query === '' ? '' : `?${query}`}` as Href;
}

function withQuery(href: Href, kept: Record<string, string | undefined>): Href {
  const extra = Object.entries(kept)
    .filter((entry): entry is [string, string] => entry[1] != null && entry[1] !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  if (extra.length === 0) return href;
  const path = String(href);

  return `${path}${path.includes('?') ? '&' : '?'}${extra.join('&')}` as Href;
}

/** Settings in B, on sample data: the list, and each section's page under it; Data and control's pages are the demo's own (sc-560). */
export function SettingsRoute({
  section,
  data = null,
  sso = false,
  plan = false,
}: {
  section: ShellSection | null;
  data?: DataPage | null;
  sso?: boolean;
  plan?: boolean;
}) {
  const params = useLocalSearchParams<{
    as?: string;
    switcher?: string;
    scheme?: string;
    held?: string;
    from?: string;
  }>();
  const board = boardFrom(params.from);
  const fromNone = board !== undefined;
  const from = fromNone ? fromNoneOf(board) : undefined;
  const layout = layoutOf(useLayout().kind);
  const [told, setTold] = useState<string>();
  const tell = useCallback<Tell>((words) => setTold(words), []);
  const member = data != null && dataViewerOf(params.as) === 'ana';
  const viewer = member ? 'member' : fromNone ? 'noOrg' : viewerOf(params.as);
  const shown = section != null && sectionsFor(viewer).includes(section) ? section : null;
  const held = heldOf(params.held);
  const dataShown = data != null && managesOrganisation(viewer) ? data : null;
  // Plan is for billing.read, which the demo's owner holds and its member does not: without it Settings shows without the row.
  const planShown = plan && managesOrganisation(viewer) && held == null;
  const seed = schemeOf(params.scheme);
  const bold = useBoldTextSwitch();
  const saved = useSavedName();

  useCoverStatusBar('dark', false);

  useEffect(() => {
    if (seed != null) holdChoice(seed);
  }, [seed]);

  const openSection = useCallback(
    (next: ShellSection, state?: string) => {
      if (next === shown && state == null) return;
      const href = settingsHref(viewer, next, state, from);
      const to =
        held === 'paused'
          ? withQuery(href, { held, switcher: params.switcher, scheme: params.scheme })
          : href;
      // On its side the list stays put, so a row changes the page beside it rather than stacking one.
      if (layout === 'landscape') router.replace(to);
      else router.push(to);
    },
    [layout, shown, viewer, from, held, params.switcher, params.scheme],
  );
  // Paused is the session's state in the product, so Settings reached from a paused screen is the same paused session.
  const settingsHome = useMemo(
    () =>
      held === 'paused'
        ? withQuery(settingsHref(viewer, null, undefined, from), {
            held,
            switcher: params.switcher,
            scheme: params.scheme,
          })
        : settingsHref(viewer, null, undefined, from),
    [held, viewer, from, params.switcher, params.scheme],
  );
  const toSettings = useCallback(() => {
    if (layout === 'landscape') router.replace(settingsHome);
    else router.dismissTo(settingsHome);
  }, [layout, settingsHome]);
  const toNone = useCallback(() => router.dismissTo(noOrgHome(board ?? null) as Href), [board]);
  const onTab = useCallback(
    (tab: Tab) => {
      if (tab === 'Today') router.replace('/demo/today');
      else if (tab === 'Settings') {
        if (shown != null) toSettings();
      } else if (tab === 'Events') router.replace('/demo/events');
      else router.replace('/demo/calendar');
    },
    [shown, toSettings],
  );
  const handlers = useMemo(
    () => ({
      onSignOut: () => router.replace('/demo/welcome'),
      onDemo: () => router.dismissTo('/demo'),
    }),
    [],
  );
  const shell = useMemo<Shell>(
    () => ({
      layout,
      viewer,
      looking: withoutRoleWhile(held === 'paused', underSavedName(lookingAs(viewer), saved)),
      open: shown,
      openSection,
      toSettings,
      tell,
      onTab,
      listColumn: <SettingsColumn {...handlers} />,
    }),
    // Bold text: the list column is an element held here, so the switch has to make it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, viewer, shown, openSection, toSettings, tell, onTab, handlers, bold, saved],
  );
  const Page = planShown
    ? PlanSection
    : dataShown != null
      ? DATA_PAGES[dataShown]
      : shown == null
        ? null
        : sso && shown === 'signInRules'
          ? SingleSignOnSection
          : PAGES[shown];
  const home = <SettingsHome {...handlers} held={held} />;
  // An organisation's row opened while paused: the paused page stands in for it, under ‹ Settings back to the list, or beside the list on its side (sc-86077).
  const pausedOver = Page != null && pausedStandsIn(held, shown, dataShown != null) && (
    <SettingsHome
      {...handlers}
      held={held}
      over
      back={layout === 'landscape' ? undefined : toSettings}
    />
  );

  return (
    <ShellContext.Provider value={shell}>
      <WayBackToNone.Provider value={fromNone ? toNone : null}>
        <OrgSwitcherProvider state={switcherStateOf(params.switcher)} tell={tell}>
          <PausedHere.Provider value={held === 'paused'}>
            <View style={styles.fill}>
              <ReachProvider>
                <HeldRefreshProvider>
                  <PlanOpenContext.Provider value={planShown}>
                    <DataOpenContext.Provider value={dataShown}>
                      {pausedOver !== false ? (
                        pausedOver
                      ) : Page != null ? (
                        <Page />
                      ) : member ? (
                        <SeenBy looking={memberLooking(ANA)}>{home}</SeenBy>
                      ) : (
                        home
                      )}
                    </DataOpenContext.Provider>
                  </PlanOpenContext.Provider>
                </HeldRefreshProvider>
              </ReachProvider>
              {told != null && (
                <Told words={told} phone={layout === 'phone'} onClose={() => setTold(undefined)} />
              )}
            </View>
          </PausedHere.Provider>
        </OrgSwitcherProvider>
      </WayBackToNone.Provider>
    </ShellContext.Provider>
  );
}

/** A paused membership holds no role, so the person is named alone while it is paused (sc-86077). */
function withoutRoleWhile(paused: boolean, looking: Looking): Looking {
  return paused ? { ...looking, role: null } : looking;
}

function Told({ words, phone, onClose }: { words: string; phone: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const bottom =
    Math.max(insets.bottom, tokens.spaceLg) + (phone ? PHONE_TAB_BAR + tokens.spaceLg : 0);

  return (
    <View style={[styles.toast, { bottom }]}>
      <Toast key={words} words={words} onClose={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.colorCard },
  toast: { position: 'absolute', left: tokens.spaceXl, right: tokens.spaceXl },
});
