import { useRef } from 'react';
import { PixelRatio, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { TAB_BAR_BORDER, tabBarFit, tabWidth } from '../../components/bodyEdges.ts';
import { capsuleLabelMultiplier } from '../../components/CapsuleLabels.tsx';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { PortraitRow } from '../../components/ListTop.tsx';
import { type Shell, useShell } from '../../components/settingsShell.ts';
import { Text } from '../../components/Text.tsx';
import { useMeasuredAt } from '../../components/Title.tsx';
import { PHONE_TAB_BAR, SETTINGS_ID, TABS } from '../../components/TodayCover.tsx';
import { TAB_LABEL, tabLabelStart } from '../../layout/tabLabel.ts';
import { fitWidest, wordsIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { initialsOf } from '../messages/MessagesSample.ts';
import { useOrgOpener } from '../OrgSwitcher.tsx';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useTouchesGoOn } from '../phoneFoot.tsx';
import { Pressable } from '../pressedRow.tsx';
import { openSearch } from '../search/SearchHeader.tsx';

const AT = 'Calendar';
const UNREAD = 3;
/** As the app's own bars are capped, so the row keeps its height. */
const BAR_TEXT = 1.35;

function Round({
  glyph,
  label,
  dot = false,
  onPress,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  dot?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name={glyph} size={19} ink={tokens.colorInk} weight={2.1} />
      {dot && <View style={styles.unread} />}
    </Pressable>
  );
}

export function CalendarBell() {
  const { t } = useTranslation();
  const { tell } = useShell();

  return (
    <Round
      glyph="bell"
      label={t('notifications.bellUnread', { count: UNREAD })}
      dot
      onPress={() => tell('Notifications have their own design.')}
      testID="calendar.bell"
    />
  );
}

function Ends() {
  const { t } = useTranslation();
  const { looking } = useShell();

  return (
    <View style={styles.ends}>
      <Round
        glyph="search"
        label={t('todayScreen.search')}
        onPress={() => openSearch(looking.role)}
        testID="calendar.search"
      />
      <CalendarBell />
    </View>
  );
}

/** The organisation in use, over the page's grey. */
function Organisation({ alone = false }: { alone?: boolean }) {
  const ref = useRef<ViewInstance>(null);
  const { name, label, expanded, onPress } = useOrgOpener(ref);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.org, alone && styles.orgAlone, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      testID="org.switch"
    >
      <View style={styles.initials}>
        <Text size={11} weight="bold" allowFontScaling={false} style={styles.accent}>
          {initialsOf(name)}
        </Text>
      </View>
      {!alone && (
        <Words
          size={15}
          line={1.2}
          weight="semibold"
          numberOfLines={1}
          maxFontSizeMultiplier={BAR_TEXT}
          style={styles.shrink}
        >
          {name}
        </Words>
      )}
      <Glyph name="down" size={14} ink={tokens.colorInkSecondary} weight={2.4} />
    </Pressable>
  );
}

export function PhoneTop() {
  return (
    <View style={styles.phoneTop}>
      <View style={styles.orgRoom}>
        <Organisation />
      </View>
      <Ends />
    </View>
  );
}

function PlacePills({ onTab, labelSize }: Pick<Shell, 'onTab'> & { labelSize: number }) {
  const { t } = useTranslation();

  return (
    <View style={styles.pills} accessibilityRole="tablist">
      {TABS.map(([tab, glyph]) => {
        const on = tab === AT;
        const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;
        const label = t(`todayScreen.tab.${glyph}`);

        return (
          <Pressable
            key={tab}
            onPress={() => onTab(tab)}
            style={[styles.pill, on && styles.pillOn]}
            accessible
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label}
            testID={SETTINGS_ID[tab] ?? `tab-${tab.toLowerCase()}`}
          >
            <Glyph name={glyph} size={18} ink={ink} />
            <Text
              size={15}
              weight="semibold"
              numberOfLines={1}
              maxFontSizeMultiplier={capsuleLabelMultiplier(labelSize)}
              accessible={false}
              style={{ color: ink }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** An upright iPad's row: the organisation, the four places, Search and the bell. */
export function UprightTop() {
  const { t } = useTranslation();
  const { onTab } = useShell();
  const insets = useSafeAreaInsets();
  const big = useStacked();

  return (
    <View style={[styles.upright, { paddingTop: insets.top + tokens.spaceSm }]}>
      <PortraitRow
        renderPill={(room, givesWay) => (
          <Organisation alone={givesWay || big || (room != null && room < NAMED_FROM)} />
        )}
        bell={<Ends />}
        tabLabels={TABS.map(([, glyph]) => t(`todayScreen.tab.${glyph}`))}
        renderTabs={(labelSize) => <PlacePills onTab={onTab} labelSize={labelSize} />}
        tabsCentred
      />
    </View>
  );
}

/** Under this the name would be cut to nothing worth reading. */
const NAMED_FROM = 104;

const TAB_WORDS = new Map<string, number>();

/** The phone's places. On a page that runs on under it, a touch between the tabs goes on to the page. */
export function CalendarTabs({ bottom }: { bottom: number }) {
  const { t } = useTranslation();
  const { onTab } = useShell();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const goesOn = useTouchesGoOn();
  const start = tabLabelStart(fontScale);
  const labels = TABS.map(([, glyph]) => t(`todayScreen.tab.${glyph}`));
  const { widths, measure } = useMeasuredAt(start, wordsIn(labels), TAB_WORDS);
  const measured = widths.every((word) => word != null);
  const widest = measured ? Math.max(...widths.map(Number)) : 0;
  const slot = tabWidth(width, insets, TABS.length, PixelRatio.get());

  return (
    <View
      style={[styles.tabs, tabBarFit(width, insets), { bottom }]}
      pointerEvents={goesOn ? 'box-none' : 'auto'}
      accessibilityRole="tablist"
      testID="calendar.tabs"
    >
      {measure}
      {TABS.map(([tab, glyph], index) => {
        const on = tab === AT;
        const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;

        return (
          <Pressable
            key={tab}
            onPress={() => onTab(tab)}
            style={[styles.tab, on && styles.tabOn]}
            accessible
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={labels[index]}
            testID={SETTINGS_ID[tab] ?? `tab-${tab.toLowerCase()}`}
          >
            <Glyph name={glyph} size={22} ink={ink} />
            <Text
              size={fitWidest(TAB_LABEL, start, widest, slot)}
              weight={on ? 'semibold' : 'medium'}
              allowFontScaling={false}
              accessible={false}
              style={[styles.tabLabel, !measured && styles.waiting, { color: ink }]}
            >
              {labels[index]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  shrink: { flexShrink: 1, minWidth: 0 },
  accent: { color: tokens.colorAccent },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  unread: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: tokens.colorBroken,
    boxShadow: `0 0 0 2px ${tokens.colorCard}`,
  },
  ends: { flexDirection: 'row', gap: tokens.spaceSm },
  org: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spaceSm,
    paddingRight: tokens.spacePillEnd,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  orgAlone: { alignSelf: 'flex-start', gap: tokens.spaceXs, paddingRight: tokens.spaceMd },
  orgRoom: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  initials: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  phoneTop: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
  },
  upright: {
    paddingHorizontal: tokens.space5xl,
    paddingBottom: tokens.spaceXxl,
    backgroundColor: BOARD.colorPage,
  },
  pills: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceHair,
    padding: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: BOARD.colorTrackStrip,
  },
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: tokens.spaceXl,
    borderRadius: 22,
  },
  pillOn: { backgroundColor: tokens.colorCard, boxShadow: BOARD.shadowChosen },
  tabs: {
    position: 'absolute',
    height: PHONE_TAB_BAR,
    flexDirection: 'row',
    borderWidth: TAB_BAR_BORDER,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.space5xl,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  tab: {
    flex: 1,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 27,
  },
  tabOn: { backgroundColor: tokens.colorAccentTint },
  tabLabel: { textAlign: 'center' },
  waiting: { opacity: 0 },
});
