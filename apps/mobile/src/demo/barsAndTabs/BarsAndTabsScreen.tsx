import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import {
  Animated,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { TAB_BAR_BORDER, tabBarFit } from '../../components/bodyEdges.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { Text } from '../../components/Text.tsx';
import { PHONE_TAB_BAR, TABS, type Tab } from '../../components/TodayCover.tsx';
import type { EventPlace } from '../../kit/eventNav.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar, goBack } from '../DemoScreen.tsx';
import { Choices } from '../focusedHeader/FocusedHeaderScreen.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { tabFoot } from '../tabFoot.ts';
import {
  type BarsLanguage,
  type BarsState,
  CONTENT_BELOW_BAR,
  CUE,
  CUE_NAMES,
  HIGHLIGHT_INSET,
  LANGUAGES,
  STATES,
  type Strip,
  TAB_BAR_INSET,
  TAB_LABEL_PROPOSED,
  backdropShown,
  clearsHomeIndicator,
  cuesAt,
  highlightRadius,
  maxOffset,
  overflows,
  pageToward,
  partlyShown,
  phoneState,
  placesFor,
  restOffsets,
} from './barsAndTabsRules.ts';

const SCROLLED_TO = 180;
const SAMPLE_CARDS = 8;

export function BarsAndTabsScreen({
  start,
}: {
  start: { state: BarsState; language: BarsLanguage };
}) {
  const { i18n } = useTranslation();
  const [state, setState] = useState(start.state);
  const [language, setLanguage] = useState(start.language);
  const words = useMemo(
    () => i18n.cloneInstance({ lng: language, initAsync: false }),
    [i18n, language],
  );
  const controls = (
    <DemoOnly title="Stand in for where you are and the app’s language. Every bar here is drawn from sample words; pressing Today, Assistant or the bell says where it would go. Nothing is sent and no string is added.">
      <Choices
        heading="State"
        options={STATES}
        chosen={state}
        onChoose={setState}
        id="state"
        prefix="demo.bars"
      />
      <Choices
        heading="Language"
        options={LANGUAGES}
        chosen={language}
        onChoose={setLanguage}
        id="language"
        prefix="demo.bars"
      />
      <Pill
        label="Back to the demo list"
        kind="secondary"
        height={tokens.sizeHit}
        full={false}
        onPress={goBack}
        testID="demo.bars.leave"
      />
    </DemoOnly>
  );

  return (
    <I18nextProvider i18n={words}>
      {phoneState(state) ? (
        <PhoneStage key={state} state={state} controls={controls} />
      ) : (
        <TabletStage key={state} state={state} language={language} controls={controls} />
      )}
    </I18nextProvider>
  );
}

function PhoneStage({ state, controls }: { state: BarsState; controls: ReactNode }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const page = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  const [bar, setBar] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [at, setAt] = useState<Tab>('Today');
  const [opened, setOpened] = useState<string | null>(null);
  const [backdrop] = useState(() => new Animated.Value(0));
  const foot = tabFoot(insets.bottom);

  useEffect(() => {
    Animated.timing(backdrop, {
      toValue: scrolled ? 1 : 0,
      duration: reduced ? 0 : tokens.motionBase,
      useNativeDriver: true,
    }).start();
  }, [backdrop, reduced, scrolled]);

  return (
    <View style={styles.phone}>
      <ScrollView
        ref={page}
        scrollEventThrottle={16}
        onScroll={(event) => setScrolled(backdropShown(event.nativeEvent.contentOffset.y))}
        onContentSizeChange={() => {
          if (state !== 'scrolled' || placed.current) return;
          placed.current = true;
          page.current?.scrollTo({ y: SCROLLED_TO, animated: false });
        }}
        contentContainerStyle={[
          styles.phoneBody,
          {
            paddingTop: bar + CONTENT_BELOW_BAR,
            paddingBottom: foot + PHONE_TAB_BAR + tokens.space3xl,
          },
        ]}
        testID="demo.bars.page"
      >
        <Text size={tokens.typeTitlePage.size} weight="bold" accessibilityRole="header">
          {t('todayScreen.tab.today')}
        </Text>
        {Array.from({ length: SAMPLE_CARDS }, (_, index) => (
          <View key={index} style={styles.card} testID={`demo.bars.card.${index}`}>
            <Text size={tokens.typeBodyPhone.size} weight="semibold">
              {`Sample card ${index + 1}`}
            </Text>
            <Text size={tokens.typeSmall.size} style={styles.secondary}>
              Page content for the demo only, so the page has something to scroll under the bar.
            </Text>
            <Pill
              label="A control in the card"
              kind="secondary"
              height={tokens.sizeHit}
              full={false}
              onPress={() => setOpened(`Card ${index + 1}’s control`)}
            />
          </View>
        ))}
        <Text size={tokens.typeSmall.size} style={styles.secondary} testID="demo.bars.readout">
          {`Backdrop ${scrolled ? 'shown' : 'hidden'} · first card ${CONTENT_BELOW_BAR} below the bar · tab bar ${foot} above the foot, ${clearsHomeIndicator(foot) ? 'clear of' : 'over'} the home indicator · last pressed: ${opened ?? 'nothing'}`}
        </Text>
        {controls}
      </ScrollView>

      <View
        style={[styles.topBar, { paddingTop: insets.top + tokens.spaceXxs }]}
        onLayout={(event) => setBar(event.nativeEvent.layout.height)}
        testID="demo.bars.top"
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdrop }]}
          testID="demo.bars.backdrop"
        />
        <View style={styles.topRow}>
          <BarButton
            glyph="back"
            label={t('frame.backTo', { place: t('todayScreen.tab.today') })}
            words={t('todayScreen.tab.today')}
            onPress={() => setOpened('Today, as Back does today')}
            testID="demo.bars.today"
          />
          <View style={styles.grow} />
          <Pill
            label={t('assistant.title')}
            glyph="sparkle"
            kind="secondary"
            full={false}
            height={tokens.sizeHit}
            grows
            onPress={() => setOpened('Assistant, its sheet')}
            testID="demo.bars.assistant"
          />
          <BarButton
            glyph="bell"
            label={t('notifications.bell')}
            onPress={() => setOpened('Notifications')}
            testID="demo.bars.bell"
          />
        </View>
      </View>

      <ProposedTabBar at={at} onTab={setAt} width={width} foot={foot} />
    </View>
  );
}

/** White on the uplift's tinted page, as the page pattern's own buttons are. */
function BarButton({
  glyph,
  label,
  words,
  onPress,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  words?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.barButton,
        words != null && styles.barWords,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name={glyph} size={19} ink={tokens.colorInk} />
      {words != null && (
        <Text size={tokens.typeBodyPhone.size} weight="semibold" numberOfLines={1}>
          {words}
        </Text>
      )}
    </Pressable>
  );
}

function ProposedTabBar({
  at,
  onTab,
  width,
  foot,
}: {
  at: Tab;
  onTab: (tab: Tab) => void;
  width: number;
  foot: number;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const radius = highlightRadius(PHONE_TAB_BAR, TAB_BAR_BORDER, HIGHLIGHT_INSET);

  return (
    <View
      style={[
        styles.tabBar,
        tabBarFit(width, insets),
        TAB_BAR_INSET,
        { bottom: foot, borderRadius: PHONE_TAB_BAR / 2 },
      ]}
      accessibilityRole="tablist"
      testID="demo.bars.tabBar"
    >
      {TABS.map(([label, glyph]) => {
        const on = label === at;
        const ink = on ? tokens.colorAccentText : tokens.colorInkSecondary;

        return (
          <Pressable
            key={label}
            onPress={() => onTab(label)}
            style={[styles.tab, { borderRadius: radius }, on && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(`todayScreen.tab.${glyph}`)}
            testID={`demo.bars.tab.${glyph}`}
          >
            <Glyph name={glyph} size={22} ink={ink} />
            <Text
              size={TAB_LABEL_PROPOSED}
              weight={on ? 'semibold' : 'medium'}
              numberOfLines={1}
              accessible={false}
              style={{ color: ink }}
            >
              {t(`todayScreen.tab.${glyph}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TabletStage({
  state,
  language,
  controls,
}: {
  state: BarsState;
  language: BarsLanguage;
  controls: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const places = placesFor(state);
  const [area, setArea] = useState<EventPlace>('overview');

  return (
    <ScrollView
      style={styles.tablet}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <NavBar />
      <View style={styles.header}>
        <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
          {`An event’s tab row on an iPad upright · ${places.length} areas`}
        </Text>
        <Text size={tokens.typeTitlePage.size} weight="bold" accessibilityRole="header">
          Sample event
        </Text>
        <EventTabRow
          places={places}
          at={area}
          onArea={setArea}
          startAtEnd={state === 'end'}
          cueNames={CUE_NAMES[language]}
        />
      </View>
      <View style={styles.tabletBody}>{controls}</View>
    </ScrollView>
  );
}

function EventTabRow({
  places,
  at,
  onArea,
  startAtEnd,
  cueNames,
}: {
  places: readonly EventPlace[];
  at: EventPlace;
  onArea: (place: EventPlace) => void;
  startAtEnd: boolean;
  cueNames: { start: string; end: string };
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const row = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  const [spans, setSpans] = useState<Record<number, readonly [number, number]>>({});
  const [shown, setShown] = useState(0);
  const [content, setContent] = useState(0);
  const [offset, setOffset] = useState(0);
  const [resting, setResting] = useState(true);
  const measured = shown > 0 && content > 0 && Object.keys(spans).length === places.length;
  const strip: Strip = {
    spans: places.map((_, index) => spans[index] ?? [0, 0]),
    shown,
    content,
  };
  const cues = measured ? cuesAt(strip, offset) : { start: false, end: false };
  const faded = measured && resting ? partlyShown(strip, offset) : [];
  const scrolls = measured && overflows(strip);

  useEffect(() => {
    if (!measured || placed.current) return;
    placed.current = true;
    if (startAtEnd) row.current?.scrollTo({ x: maxOffset(strip), animated: false });
  });

  const page = (toward: 'start' | 'end') => {
    setResting(true);
    row.current?.scrollTo({ x: pageToward(strip, offset, toward), animated: !reduced });
  };

  return (
    <View style={styles.rowWrap}>
      <ScrollView
        ref={row}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pillsBar}
        contentContainerStyle={styles.pillsInEvent}
        accessibilityRole="tablist"
        scrollEventThrottle={16}
        snapToOffsets={scrolls ? restOffsets(strip) : undefined}
        decelerationRate="fast"
        onLayout={(event) => setShown(event.nativeEvent.layout.width)}
        onContentSizeChange={(width) => setContent(width)}
        onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        onScrollBeginDrag={() => setResting(false)}
        onScrollEndDrag={() => setResting(true)}
        onMomentumScrollEnd={() => setResting(true)}
        testID="demo.bars.eventTabs"
      >
        {places.map((place, index) => {
          const on = place === at;
          const hidden = faded.includes(index);

          return (
            <Pressable
              key={place}
              onLayout={(event) => {
                const { x, width } = event.nativeEvent.layout;
                setSpans((was) => ({ ...was, [index]: [x, x + width] }));
              }}
              onPress={() => onArea(place)}
              style={[styles.pill, on && styles.pillOn, hidden && styles.faded]}
              accessibilityElementsHidden={hidden}
              importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              testID={`demo.bars.area.${place}`}
            >
              <Glyph
                name={AREA_GLYPH[place]}
                size={18}
                ink={on ? tokens.colorAccentText : tokens.colorInkSecondary}
              />
              <Text size={15} weight="semibold" style={on ? styles.accentInk : styles.secondary}>
                {t(`eventNav.${place}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {cues.start && <Cue side="start" onPress={() => page('start')} label={cueNames.start} />}
      {cues.end && <Cue side="end" onPress={() => page('end')} label={cueNames.end} />}
    </View>
  );
}

function Cue({
  side,
  onPress,
  label,
}: {
  side: 'start' | 'end';
  onPress: () => void;
  label: string;
}) {
  return (
    <View style={[styles.cueAt, side === 'start' ? styles.cueStart : styles.cueEnd]}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.cue, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={`demo.bars.cue.${side}`}
      >
        <Glyph name={side === 'start' ? 'back' : 'chevron'} size={18} ink={tokens.colorInk} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  phone: { flex: 1, backgroundColor: BOARD.colorPage },
  phoneBody: { gap: tokens.spaceXl, paddingHorizontal: tokens.spaceXxl },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceXl,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  secondary: { color: tokens.colorInkSecondary },
  accentInk: { color: tokens.colorAccentText },
  grow: { flex: 1 },
  topBar: { position: 'absolute', left: 0, right: 0, top: 0, paddingBottom: tokens.spaceSm },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: BOARD.colorPage,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tokens.colorBorder,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
  },
  barButton: {
    minWidth: tokens.sizeHit,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceXxs,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorCard,
  },
  barWords: { flexShrink: 1, paddingLeft: tokens.spaceMd, paddingRight: tokens.spaceXl },
  tabBar: {
    position: 'absolute',
    height: PHONE_TAB_BAR,
    flexDirection: 'row',
    backgroundColor: tokens.colorCard,
    borderWidth: TAB_BAR_BORDER,
    borderColor: tokens.colorBorder,
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabOn: { backgroundColor: tokens.colorAccentTint },
  tablet: { flex: 1, backgroundColor: tokens.colorPage },
  header: {
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.space5xl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.spaceXl,
    backgroundColor: tokens.colorCard,
  },
  tabletBody: { padding: tokens.space5xl },
  rowWrap: { justifyContent: 'center' },
  pillsBar: { flexGrow: 0, borderRadius: 26, backgroundColor: tokens.colorInset },
  pillsInEvent: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceHair,
    paddingHorizontal: tokens.spaceXxs,
  },
  pill: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: 14,
    paddingRight: tokens.spaceXl,
    borderRadius: tokens.sizeHit / 2,
  },
  pillOn: { backgroundColor: tokens.colorCard, ...tokens.elevationNative.raised.ios },
  faded: { opacity: 0, pointerEvents: 'none' },
  cueAt: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: CUE,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: tokens.colorInset,
  },
  cueStart: { left: 0, borderTopLeftRadius: 26, borderBottomLeftRadius: 26 },
  cueEnd: { right: 0, borderTopRightRadius: 26, borderBottomRightRadius: 26 },
  cue: {
    width: CUE,
    height: CUE,
    borderRadius: CUE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  pressed: { opacity: tokens.opacityPressed },
});
