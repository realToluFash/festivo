import { primaryEmailAddress } from '@soirely/api-client';
import { initials, roleName } from '@soirely/domain';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { type ReactNode, useContext, useRef } from 'react';
import {
  type LayoutRectangle,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  DATA_AND_CONTROL,
  DATA_HREF,
  DESTINATION_HREF,
  listedFor,
  PLAN,
  PLAN_HREF,
  SECTION_HREF,
  type SettingsOpen,
  settingsListRows,
} from '../kit/appNav.ts';
import { OPENED_IN_PLACE_OF_SETTINGS, sectionTakesBack } from '../kit/systemBack.ts';
import { demoHere } from '../demo/DemoEntry.tsx';
import { SettingsDemoRow } from '../demo/settings/SettingsDemoRow.tsx';
import {
  type LayoutKind,
  SETTINGS_LIST_WIDTH,
  settingsListBeside,
  useLayout,
  useSideListWidth,
} from '../layout/useLayout.ts';
import { signOutHere, useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { FrameTop } from './AppFrame.tsx';
import { DataTile } from './DataParts.tsx';
import { LegalLinks } from './LegalLinks.tsx';
import { OfflineBandMeasure } from './OfflineScrollHold.tsx';
import { PlanTile } from './PlanParts.tsx';
import { SETTINGS_COLUMN } from './listFrame.ts';
import { Caps } from './SettingsParts.tsx';
import {
  PersonCard,
  type SettingsPerson,
  type SettingsRow,
  SettingsGroup,
  SettingsSignOut,
  rowSide,
  settingsHomeStyles,
  useSectionRows,
} from './SettingsHome.tsx';

/** The section keeps its place in the tree on every layout, so a rotation keeps what was typed. */
export function SettingsSplit({
  open,
  givesWay = false,
  children,
}: {
  open: SettingsOpen | null;
  /** The section's own list takes the Settings list's place. */
  givesWay?: boolean;
  children: ReactNode;
}) {
  const { kind } = useLayout();
  const beside = settingsListBeside(kind);

  return (
    <View style={[styles.fill, beside && styles.row]}>
      {beside && !givesWay && <SettingsList kind={kind} open={open} />}
      <View style={styles.fill}>{children}</View>
    </View>
  );
}

export function SettingsList({ kind, open }: { kind: LayoutKind; open: SettingsOpen | null }) {
  const { t } = useTranslation();
  const { account, organisation: inUse, pausedIn } = useSignedIn();
  // A paused membership holds no role: its group lists what needs no permission, and the person names neither role nor organisation (sc-86077).
  const member = pausedIn == null ? inUse : null;
  const organisation = listedFor(inUse, pausedIn);
  const width = useSideListWidth(SETTINGS_LIST_WIDTH);
  const alone = !settingsListBeside(kind);
  const size = kind === 'phone' ? 'phone' : alone ? 'portrait' : 'column';
  const rowOf = useSectionRows(organisation?.name ?? null);
  const pathname = usePathname();
  const person: SettingsPerson = {
    name: account?.name ?? '',
    initials: initials(account?.name ?? ''),
    email: account == null ? '' : (primaryEmailAddress(account) ?? ''),
    role: member == null ? null : roleName(t, member.role),
    organisation: member?.name ?? null,
  };
  const go = (section: SettingsOpen) => {
    const href =
      section === DATA_AND_CONTROL
        ? DATA_HREF.hub
        : section === PLAN
          ? PLAN_HREF
          : SECTION_HREF[section];
    // Data and control stays lit one level down, where its row goes back up to the hub.
    if (open === section && (section !== DATA_AND_CONTROL || pathname === href)) return;
    if (alone) router.push(href);
    else router.replace({ pathname: href, params: { from: OPENED_IN_PLACE_OF_SETTINGS } });
  };
  const side = rowSide(size === 'column');
  const dataRow: SettingsRow = {
    key: DATA_AND_CONTROL,
    title: t('settings.dataAndControl'),
    line: t('settings.dataAndControlLine'),
    tile: <DataTile side={side} />,
  };
  const planRow: SettingsRow = {
    key: PLAN,
    title: t('settings.plan'),
    line: t('settings.planLine'),
    tile: <PlanTile side={side} />,
  };
  const groups = settingsListRows(organisation).map(({ heading, rows }) => ({
    heading: t(`settings.${heading}`),
    rows: rows.map((key) =>
      key === PLAN ? planRow : key === DATA_AND_CONTROL ? dataRow : rowOf(key, side),
    ),
  }));

  return (
    <SettingsListBody
      size={size}
      groups={groups}
      open={open}
      onOpen={(key) => go(key as SettingsOpen)}
      renderCard={(cardSize) => (
        <PersonCard
          person={person}
          size={cardSize}
          open={open === 'account'}
          onPress={() => go('account')}
        />
      )}
      renderFoot={(height, beside) => (
        <>
          {demoHere() && (
            <SettingsDemoRow dense={size === 'column'} onDemo={() => router.push('/demo')} />
          )}
          <SettingsSignOut
            height={height}
            onSignOut={signOutHere}
            under={beside ? undefined : <LegalLinks style={styles.legal} />}
          />
        </>
      )}
      under={<LegalLinks style={styles.legalUnder} />}
      top={<FrameTop rowStyle={styles.columnTop} />}
      columnStyle={[styles.tabletList, { width }]}
    />
  );
}

export interface SettingsListGroup {
  heading: string;
  rows: readonly SettingsRow[];
}

/** The Settings list under its title, one copy for the app and its demo: your card, the groups and the foot; upright your account's group beside the organisation's, on its side a column that scrolls on its own. */
export function SettingsListBody({
  size,
  groups,
  open,
  onOpen,
  renderCard,
  renderFoot,
  under,
  top,
  columnStyle,
}: {
  size: 'phone' | 'portrait' | 'column';
  groups: readonly SettingsListGroup[];
  open: string | null;
  onOpen: (key: string) => void;
  renderCard: (size: 'phone' | 'portrait' | 'column') => ReactNode;
  /** Upright with two columns, `beside` is true: what goes under the foot alone goes under both instead. */
  renderFoot: (height: number, beside: boolean) => ReactNode;
  /** Under both columns upright, as the demo's Terms · Privacy. */
  under?: ReactNode;
  /** The column's title row on its side. */
  top?: ReactNode;
  columnStyle?: StyleProp<ViewStyle>;
}) {
  const dense = size === 'column';
  const inset = useContext(OfflineBandMeasure)?.inset;
  const scroll = useRef<ScrollViewInstance>(null);
  // Each section mounts the list afresh at its top, so the open row is brought into view once.
  const seen = useRef<{ viewport?: number; row?: LayoutRectangle; revealed?: boolean }>({});
  const reveal = (next: { viewport?: number; row?: LayoutRectangle }) => {
    seen.current = { ...seen.current, ...next };
    const { viewport, row, revealed } = seen.current;
    if (viewport == null || row == null || revealed === true) return;
    seen.current.revealed = true;
    if (row.y + row.height > viewport) {
      scroll.current?.scrollTo({
        y: row.y + row.height - viewport + tokens.spaceXl,
        animated: false,
      });
    }
  };
  const group = ({ heading, rows }: SettingsListGroup, headingTop: number) =>
    rows.length === 0 ? null : (
      <View
        key={heading}
        onLayout={
          dense && rows.some((row) => row.key === open)
            ? (event) => reveal({ row: event.nativeEvent.layout })
            : undefined
        }
      >
        <Caps text={heading} top={headingTop} />
        <SettingsGroup rows={rows} dense={dense} open={open} onOpen={onOpen} />
      </View>
    );

  if (size === 'phone')
    return (
      <View>
        {renderCard('phone')}
        {groups.map((each) => group(each, 26))}
        <View style={settingsHomeStyles.footPhone}>
          {renderFoot(tokens.sizeHitPhoneHero, false)}
        </View>
      </View>
    );

  if (size === 'portrait') {
    const [yours, theirs] = groups;
    const beside = theirs != null;
    const left = (
      <>
        {yours != null && group(yours, tokens.space4xl)}
        <View style={settingsHomeStyles.footPhone}>
          {renderFoot(tokens.sizeHitPhoneHero, beside)}
        </View>
      </>
    );

    return (
      <View>
        {renderCard('portrait')}
        {theirs == null ? (
          <View style={settingsHomeStyles.single}>{left}</View>
        ) : (
          <>
            <View style={settingsHomeStyles.columns}>
              <View style={styles.fill}>{left}</View>
              <View style={styles.fill}>{group(theirs, tokens.space4xl)}</View>
            </View>
            {under}
          </>
        )}
      </View>
    );
  }

  // The column sizes the frame and the list fills it, so a list taller than the card scrolls down to Terms · Privacy (sc-29938).
  return (
    <View style={[styles.columnFrame, columnStyle, inset != null && { marginTop: inset }]}>
      <ScrollView
        ref={scroll}
        style={styles.columnScroll}
        contentContainerStyle={settingsHomeStyles.column}
        onLayout={(event) => reveal({ viewport: event.nativeEvent.layout.height })}
        showsVerticalScrollIndicator={false}
      >
        {top}
        {renderCard('column')}
        {groups.map((each, index) => group(each, index === 0 ? tokens.spaceXxl : tokens.spaceXl))}
        <View style={settingsHomeStyles.footColumn}>{renderFoot(tokens.sizeHit, false)}</View>
      </ScrollView>
    </View>
  );
}

// A tablet on its side opens a section in place of the last, so a window shrunk to a phone or turned upright may have no Settings under it, for the header's back or Android's (sc-19104).
export function useBackToSettings() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const systemBack = sectionTakesBack(from);

  return (label: string) => ({
    label,
    onPress: () => router.dismissTo(DESTINATION_HREF.settings),
    systemBack,
    pill: true,
  });
}

const styles = StyleSheet.create({
  legal: { marginTop: tokens.spaceXs },
  legalUnder: { marginTop: tokens.spaceXl },
  fill: { flex: 1, minWidth: 0 },
  columnFrame: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  columnScroll: { flex: 1, minHeight: 0 },
  row: { flexDirection: 'row' },
  columnTop: { minHeight: tokens.sizeHit, marginBottom: tokens.spaceLg },
  tabletList: {
    flexGrow: 0,
    flexShrink: 0,
    ...SETTINGS_COLUMN,
  },
});
