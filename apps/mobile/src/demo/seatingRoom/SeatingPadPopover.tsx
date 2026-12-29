import { type ReactNode, type Ref, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { SECTION_INK } from '../../components/seating/SeatingMarks.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import type { Size } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize, useTextScale } from '../overviewStages/StageMarks.tsx';
import { StayingBar } from '../writeToGuests/WriteLayer.tsx';
import type { SectionColour } from '@soirely/api-client';
import type { Beside } from './seatingPadBeside.ts';
import type { ChairHere } from './seatingPadSaid.ts';
import { PadFacts, PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { INK2, shared } from './SeatingRoomParts.tsx';
import { tied } from './seatingRoomWords.ts';
import { SeatMark } from './SeatingSpaceMark.tsx';

const WIDER_BY = 1.4;

/** A popover grows with its words before its rows have to break them. */
export function usePopoverWide(wide: number): number {
  return Math.round(wide * Math.min(WIDER_BY, Math.max(1, useTextScale())));
}

function PopBody({ onTall, children }: { onTall: (tall: number) => void; children: ReactNode }) {
  const [room, setRoom] = useState(0);
  const [content, setContent] = useState(0);
  const [down] = useState(() => new Animated.Value(0));
  const android = Platform.OS === 'android';

  return (
    <>
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={android}
        persistentScrollbar
        scrollEventThrottle={16}
        onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.height)}
        onScroll={({ nativeEvent }) => down.setValue(nativeEvent.contentOffset.y)}
        onContentSizeChange={(_wide, high) => {
          setContent(Math.ceil(high));
          onTall(Math.ceil(high));
        }}
      >
        {children}
      </ScrollView>
      {!android && <StayingBar at={{ top: 0, room, content }} blank={1} down={down} />}
    </>
  );
}

/** Measured first, so it stands clear of the bar and the edges however tall its words make it. */
export function Popover({
  wide,
  place,
  waits = false,
  page,
  onShut,
  children,
  testID,
}: {
  wide: number;
  /** Null while what it belongs to is out of sight. */
  place: (size: Size) => Beside | null;
  /** What it stands beside is moving under a finger. */
  waits?: boolean;
  /** Another page in the same popover starts at its top. */
  page?: string;
  onShut: () => void;
  children: ReactNode;
  testID: string;
}) {
  const [tall, setTall] = useState<number | null>(null);
  const at = place({ w: wide, h: tall ?? 0 });
  const away = waits || tall == null || at == null;

  return (
    <View
      style={[
        styles.popover,
        { width: wide },
        at != null && { left: at.left, top: at.top, maxHeight: at.most },
        away && styles.away,
      ]}
      pointerEvents={away ? 'none' : 'auto'}
      onAccessibilityEscape={onShut}
      testID={testID}
    >
      <PopBody key={page} onTall={(high) => setTall(high + 2 * BORDER)}>
        {children}
      </PopBody>
    </View>
  );
}

export function Hair() {
  return <View style={styles.hair} />;
}

export function PopLabel({ children }: { children: string }) {
  return (
    <Words
      size={13}
      line={1.2}
      weight="semibold"
      ink={INK2}
      accessible
      accessibilityRole="header"
      style={styles.label}
    >
      {children}
    </Words>
  );
}

export function PopHead({
  title,
  line,
  colour,
  chairs,
  titleRef,
}: {
  title: string;
  line: string | null;
  colour?: SectionColour | null;
  chairs?: readonly ChairHere[];
  titleRef?: Ref<TextHandle>;
}) {
  const grown = usePadGrown();

  return (
    <View style={styles.head}>
      <PadFacts
        ref={titleRef}
        size={16}
        line={1.25}
        weight="bold"
        accessible
        accessibilityRole="header"
      >
        {title}
      </PadFacts>
      {line != null && (
        <View style={[styles.headLine, grown && styles.fromTop]}>
          {colour != null && (
            <AtFirstLine on={grown} words={13} mark={10}>
              <Swatch colour={colour} side={10} />
            </AtFirstLine>
          )}
          <PadFacts
            size={13}
            line={1.3}
            ink={INK2}
            figures
            accessible
            style={grown ? shared.grow : shared.shrink}
          >
            {line}
          </PadFacts>
        </View>
      )}
      {chairs != null && <ChairsStrip chairs={chairs} side={18} />}
    </View>
  );
}

/** Every chair in seat order: the picture's own marks, so a table reads the same wherever it is named. */
export function ChairsStrip({ chairs, side }: { chairs: readonly ChairHere[]; side: number }) {
  return (
    <View
      style={styles.chairs}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {chairs.map(({ seat, state, space }) => (
        <SeatMark key={seat} state={state} space={space} side={side} />
      ))}
    </View>
  );
}

export function Swatch({ colour, side = 14 }: { colour: SectionColour | null; side?: number }) {
  return (
    <View
      style={[
        { width: side, height: side, borderRadius: Math.round(side / 3) },
        colour == null ? styles.swatchNone : { backgroundColor: SECTION_INK[colour] },
      ]}
    />
  );
}

export interface ActProps {
  label: string;
  said?: string;
  glyph?: KitGlyph;
  lead?: ReactNode;
  sub?: string | null;
  value?: string;
  off?: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}

/** One action. What it would do to people already seated is said under it. */
export function ActRow({
  label,
  said,
  glyph,
  lead,
  sub = null,
  value,
  off = false,
  onPress,
  ref,
  testID,
}: ActProps) {
  const grown = usePadGrown();
  const mark = useMarkSize(18);
  const amount = value != null && (
    <Words size={15} line={1.3} ink={INK2} figures style={styles.value}>
      {tied(value)}
    </Words>
  );
  const heard = [said ?? label, value, sub].filter((part) => part != null).join(', ');

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.act,
        grown && styles.fromTop,
        pressed && shared.pressed,
        off && styles.off,
      ]}
      accessibilityRole="menuitem"
      accessibilityLabel={heard}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <AtFirstLine on={grown} words={16} mark={mark}>
        <View style={[styles.lead, { width: mark }, grown && { height: mark }]}>
          {lead ?? (glyph != null && <KitMark name={glyph} size={mark} ink={INK2} weight={2.1} />)}
        </View>
      </AtFirstLine>
      <View style={styles.actWords}>
        {grown ? (
          <View style={styles.actLine}>
            <Words size={16} line={1.3}>
              {label}
            </Words>
            {amount}
          </View>
        ) : (
          <Words size={16} line={1.3}>
            {label}
          </Words>
        )}
        {sub != null && (
          <PadFacts size={13} line={1.35} ink={INK2} figures>
            {sub}
          </PadFacts>
        )}
      </View>
      {!grown && amount}
    </Pressable>
  );
}

/** One of several. The tick stands first, so the words and their counts keep their columns. */
export function PickRow({
  label,
  count,
  on,
  lead,
  off = false,
  onPress,
  testID,
}: {
  label: string;
  count?: string;
  on: boolean;
  lead?: ReactNode;
  off?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const grown = usePadGrown();
  const mark = useMarkSize(18);

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.pick,
        grown && styles.fromTop,
        pressed && shared.pressed,
        off && styles.off,
      ]}
      accessibilityRole="radio"
      accessibilityLabel={count == null ? label : `${label}, ${count}`}
      accessibilityState={{ checked: on, disabled: off }}
      testID={testID}
    >
      <AtFirstLine on={grown} words={16} mark={mark}>
        <View style={{ width: mark }}>
          {on && <KitMark name="tick" size={mark} ink={tokens.colorAccent} weight={2.6} />}
        </View>
      </AtFirstLine>
      {grown && lead != null ? (
        <AtFirstLine on words={16} mark={mark}>
          <View style={[styles.lead, { height: mark }]}>{lead}</View>
        </AtFirstLine>
      ) : (
        lead
      )}
      <PadWords size={16} line={1.3} weight={on ? 'semibold' : 'regular'} style={shared.grow}>
        {label}
      </PadWords>
      {count != null && (
        <Words size={15} line={1.3} ink={INK2} figures>
          {count}
        </Words>
      )}
    </Pressable>
  );
}

const BORDER = 1;

const styles = StyleSheet.create({
  popover: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: BORDER,
    borderColor: LOOK.hair,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  away: { opacity: 0 },
  hair: { height: 1, backgroundColor: LOOK.hair },
  label: { paddingTop: 10, paddingBottom: 2, paddingHorizontal: 14 },
  head: { gap: 3, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 14 },
  headLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chairs: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  swatchNone: { borderWidth: 1.5, borderColor: tokens.colorInkTertiary },
  act: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  fromTop: { alignItems: 'flex-start' },
  lead: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  actLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  actWords: { flex: 1, minWidth: 0, gap: 1 },
  value: { flexShrink: 1, textAlign: 'right' },
  pick: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
    paddingLeft: 12,
    paddingRight: 14,
  },
  off: { opacity: 0.45 },
});
