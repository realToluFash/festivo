import { type ReactNode, type Ref, useImperativeHandle, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bringIntoView } from '../../components/intoView.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, usePullToClose, useRise } from '../layerHooks.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';
import { Handle, StayingBar, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { CloseButton, DOUBLED } from './CalendarParts.tsx';
import type { Speech } from './calendarSpeech.ts';

const SHEET_CLEAR = 10;
const DIALOG_CLEAR = 40;
/** What a press of More below leaves in sight of what was there. */
const KEPT_IN_SIGHT = 72;
const HAIR = 1;

export interface LayerHandle {
  toTop: () => void;
  /** Scrolls to what a press has just put in it, where that is out of sight. */
  show: (node: ViewInstance | null) => void;
}

/** The dialog holds more than its room: its foot fades and says so, until its end is reached. */
function MoreBelow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.cue} pointerEvents="box-none">
      <View style={styles.cueFade} pointerEvents="none" />
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="calendar.moreBelow"
      >
        <KitMark name="down" size={18} ink={tokens.colorAccent} weight={2.4} />
        <Words
          size={15}
          line={1.2}
          weight="semibold"
          ink={tokens.colorAccent}
          maxFontSizeMultiplier={DOUBLED}
        >
          {label}
        </Words>
      </Pressable>
    </View>
  );
}

/** Over the Calendar: a sheet on a phone, a dialog on an iPad either way up. Its title and Close stay while what it holds scrolls. */
export function CalendarLayer({
  title,
  said = title,
  width = 560,
  speech,
  onClose,
  children,
  ref,
  testID,
}: {
  title: string;
  /** Its name aloud, where a sheet has no room for all of it. */
  said?: string;
  width?: number;
  speech: Speech;
  onClose: () => void;
  children: ReactNode;
  ref?: Ref<LayerHandle>;
  testID: string;
}) {
  const phone = useShellLayout() === 'phone';
  const big = useStacked();
  const insets = useSafeAreaInsets();
  const whole = useWholeWindow();
  const heading = useArrival(false);
  const rise = useRise(phone ? whole.height / 2 : tokens.motionRise);
  const pull = usePullToClose(rise, phone, onClose);
  const scroll = useRef<ScrollViewInstance>(null);
  const [down] = useState(() => new Animated.Value(0));
  const offset = useRef(0);
  const sizes = useRef({ content: 0, room: 0 });
  const origin = useRef(0);
  const reduced = useReducedMotion();
  const [seen, setSeen] = useState({ top: 0, room: 0, content: 0 });
  const [atEnd, setAtEnd] = useState(false);
  const over = seen.room > 0 && seen.content - seen.room > HAIR;
  const cued = over && !atEnd && !phone;
  const look = (change: Partial<{ content: number; room: number }>) => {
    sizes.current = { ...sizes.current, ...change };
    setAtEnd(sizes.current.content - sizes.current.room - offset.current <= HAIR);
  };

  useSystemBack(true, onClose);
  useImperativeHandle(ref, () => ({
    toTop: () => scroll.current?.scrollTo({ y: 0, animated: false }),
    show: (node) => bringIntoView({ ref: scroll, offset, origin }, node, !reduced),
  }));

  return (
    <Behind covered={false} style={[StyleSheet.absoluteFill, styles.veil]} testID={testID}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        focusable={false}
        testID={`${testID}.outside`}
      />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          phone ? styles.docked : styles.centred,
          { transform: [{ translateY: rise }] },
        ]}
        pointerEvents="box-none"
      >
        <View
          style={[
            styles.page,
            phone
              ? [styles.sheet, { maxHeight: whole.height - insets.top - SHEET_CLEAR }]
              : [
                  styles.dialog,
                  { width, maxHeight: whole.height - 2 * Math.max(DIALOG_CLEAR, insets.top) },
                ],
          ]}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
        >
          <View {...pull}>
            <Handle />
            <View
              style={[
                styles.head,
                phone ? styles.headPhone : styles.headWide,
                big && [styles.headBig, phone && styles.headPhoneBig],
              ]}
            >
              <Wording
                ref={heading}
                size={phone ? 17 : 20}
                line={phone ? 1.2 : 1.25}
                weight="bold"
                accessible
                heading
                label={said}
                style={[styles.title, !phone && !big && styles.titleWide]}
              >
                {title}
              </Wording>
              <CloseButton label={speech.t('calendar.close')} onPress={onClose} />
            </View>
            <Animated.View
              style={[
                styles.rule,
                {
                  opacity: down.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 1],
                    extrapolate: 'clamp',
                  }),
                },
              ]}
            />
          </View>
          <ScrollView
            ref={scroll}
            style={styles.held}
            contentContainerStyle={
              phone
                ? {
                    paddingHorizontal: tokens.spaceXxl,
                    paddingBottom: insets.bottom + tokens.spaceSm,
                  }
                : styles.wide
            }
            showsVerticalScrollIndicator={over && Platform.OS === 'android'}
            persistentScrollbar={over}
            scrollEventThrottle={16}
            bounces={over}
            scrollsToTop={false}
            onLayout={({ nativeEvent: { layout } }) => {
              setSeen((was) => ({ ...was, top: layout.y, room: layout.height }));
              look({ room: layout.height });
            }}
            onContentSizeChange={(_, content) => {
              setSeen((was) => ({ ...was, content }));
              look({ content });
            }}
            onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
              offset.current = contentOffset.y;
              down.setValue(contentOffset.y);
              look({ content: contentSize.height, room: layoutMeasurement.height });
            }}
            testID={`${testID}.scroll`}
          >
            {children}
          </ScrollView>
          {over && Platform.OS !== 'android' && <StayingBar at={seen} blank={HAIR} down={down} />}
          {cued && (
            <MoreBelow
              label={speech.story('moreBelow')}
              onPress={() =>
                scroll.current?.scrollTo({
                  y: Math.min(
                    seen.content - seen.room,
                    offset.current + Math.max(KEPT_IN_SIGHT, seen.room - KEPT_IN_SIGHT),
                  ),
                  animated: true,
                })
              }
            />
          )}
        </View>
      </Animated.View>
    </Behind>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  veil: { backgroundColor: 'rgba(21,23,28,0.35)' },
  docked: { justifyContent: 'flex-end' },
  centred: { alignItems: 'center', justifyContent: 'center' },
  page: { overflow: 'hidden', backgroundColor: LOOK.page },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  dialog: { borderRadius: 26, boxShadow: LOOK.layer },
  head: { flexDirection: 'row', gap: tokens.spaceLg },
  headPhone: { minHeight: 56, alignItems: 'center', paddingHorizontal: tokens.spaceXxl },
  headWide: {
    alignItems: 'flex-start',
    paddingTop: tokens.spaceXxl,
    paddingHorizontal: tokens.space3xl,
    paddingBottom: tokens.spaceMd,
  },
  headBig: { alignItems: 'flex-start' },
  headPhoneBig: { minHeight: 0, paddingTop: tokens.spaceMd, paddingBottom: tokens.spaceSm },
  rule: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 1,
    backgroundColor: BOARD.colorHairline,
  },
  title: { flex: 1, minWidth: 0 },
  titleWide: { paddingTop: 5 },
  held: { flexGrow: 0, flexShrink: 1 },
  wide: { paddingHorizontal: tokens.space3xl, paddingBottom: tokens.spaceXxl },
  cue: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 104, alignItems: 'center' },
  cueFade: {
    ...StyleSheet.absoluteFill,
    backgroundImage: 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 68px)',
  },
  more: {
    position: 'absolute',
    bottom: tokens.spaceXl,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: 18,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
    boxShadow: '0 1px 2px rgba(20,22,28,0.06), 0 6px 16px rgba(20,22,28,0.12)',
  },
});
