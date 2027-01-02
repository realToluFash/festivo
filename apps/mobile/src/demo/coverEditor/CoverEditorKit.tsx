import {
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  type ScrollViewInstance,
  StyleSheet,
  Switch,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { SETTLED_MS } from '../../components/intoView.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { DoorGlyph } from '../../components/ReplyMark.tsx';
import { useFocusOnAnswer } from '../../components/Screen.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { Text, type TextHandle, type TextProps } from '../../components/Text.tsx';
import { useWholeWords, WholeWords } from '../../components/Title.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  Mark,
  Words,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { JEWELS, type Jewel } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { DrawnField } from '../DrawnField.tsx';

export const LOOK = {
  page: '#F4F4F7',
  soft: '#E9E9EF',
  hair: '#EFEFF4',
  foot: 'linear-gradient(180deg, rgba(244,244,247,0) 0%, #F4F4F7 100%)',
  veil: 'rgba(13,13,18,0.62)',
  thirds: 'rgba(255,255,255,0.55)',
  raised: '0 1px 2px rgba(20,22,28,0.04), 0 8px 24px rgba(20,22,28,0.05)',
  layer: '0 24px 64px rgba(13,13,18,0.28)',
  radiusCard: 18,
  radiusLayer: 24,
} as const;

export const FADE = 24;
const NOTICE_TEXT = 15;
const NOTICE_LINE = 1.4;
export const NOTICE_ROW = NOTICE_TEXT * NOTICE_LINE;
export const NOTICE_PAD = 14;
const LEAD_LINE = 1.2;

const DRAWN = {
  bin: [
    'M3 6h18',
    'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',
    'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
    'M10 11v6',
    'M14 11v6',
  ],
  fit: [
    'M4 9V5a1 1 0 0 1 1-1h4',
    'M15 4h4a1 1 0 0 1 1 1v4',
    'M20 15v4a1 1 0 0 1-1 1h-4',
    'M9 20H5a1 1 0 0 1-1-1v-4',
  ],
  out: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
  calendar: [
    'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    'M16 2v4',
    'M8 2v4',
    'M3 10h18',
  ],
  grip: ['M4 9h16', 'M4 15h16'],
  minusRound: ['M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z', 'M8 12h8'],
  plane: ['m22 2-7 20-4-9-9-4Z', 'M22 2 11 13'],
  again: ['m15 14 5-5-5-5', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'],
} as const;

export type KitGlyph = GlyphName | keyof typeof DRAWN | 'door' | 'missed';

export function KitMark({
  name,
  size,
  ink,
  weight = 2.2,
}: {
  name: KitGlyph;
  size: number;
  ink: string;
  weight?: number;
}) {
  if (name === 'door') return <DoorGlyph side={size} ink={ink} />;
  if (name === 'missed') return <Mark {...{ name, size, ink, weight }} />;
  if (!(name in DRAWN))
    return <Glyph name={name as GlyphName} size={size} ink={ink} weight={weight} />;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={ink}
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {DRAWN[name as keyof typeof DRAWN].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

function rgba(hex: string, alpha: number): string {
  const part = (at: number) => parseInt(hex.slice(at, at + 2), 16);

  return `rgba(${part(1)},${part(3)},${part(5)},${alpha})`;
}

/** A part filled with a jewel colour: deep to bright, a light from its top left, a glow of its own colour under it. */
export function jewelled(jewel: Jewel, glow: number, light = 0.24): ViewStyle {
  const [deep, bright] = JEWELS[jewel];

  return {
    backgroundColor: deep,
    backgroundImage: `radial-gradient(ellipse 80% 130% at 0% 0%, rgba(255,255,255,${light}) 0%, rgba(255,255,255,0) 60%), linear-gradient(120deg, ${deep} 0%, ${bright} 100%)`,
    boxShadow: `0 ${Math.floor(glow / 2)}px ${glow}px -${Math.floor(glow / 2)}px ${rgba(deep, 0.6)}`,
  };
}

export function PillButton({
  label,
  says = label,
  kind = 'secondary',
  glyph,
  tight = false,
  off = false,
  wide = false,
  tall = false,
  most = Number.POSITIVE_INFINITY,
  onPress,
  ref,
  testID,
}: {
  label: string;
  /** Heard in place of the label, where many on a page share it. */
  says?: string;
  kind?: 'primary' | 'secondary';
  glyph?: KitGlyph;
  tight?: boolean;
  off?: boolean;
  wide?: boolean;
  /** As tall as the main button it sits under. */
  tall?: boolean;
  /** How far its words grow, beside a title that stops growing there. */
  most?: number;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const primary = kind === 'primary';
  const ink = primary ? tokens.colorInkOnDark : tokens.colorAccent;
  const size = primary ? 16 : 15;
  const scale = useTextScale();
  const stacked = useStacked();
  const placed = [styles.pillWords, glyph == null && styles.centred];

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.pill,
        primary ? [styles.pillPrimary, jewelled('violet', 18)] : styles.pillSecondary,
        tight && styles.pillTight,
        wide && styles.pillWide,
        tall && styles.pillPrimary,
        (pressed || off) && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityState={off ? { disabled: true } : undefined}
      testID={testID}
    >
      {glyph != null && <KitMark name={glyph} size={18} ink={ink} weight={primary ? 2.4 : 2.2} />}
      {stacked ? (
        <WholeWords
          size={size}
          start={size * Math.min(scale, most)}
          line={1.2}
          weight="semibold"
          accessible={false}
          style={[{ color: ink }, placed]}
        >
          {label}
        </WholeWords>
      ) : (
        <Words {...{ size, ink }} line={1.2} weight="semibold" style={placed}>
          {label}
        </Words>
      )}
    </Pressable>
  );
}

export interface Sizes {
  box: number;
  content: number;
}

/** A column taller than its room shows its scroll bar for a moment as it opens, and each time it grows. */
export function useBarFlash(
  scroll: RefObject<ScrollViewInstance | null> | undefined,
  sizesRef: RefObject<Sizes>,
) {
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = useCallback(() => {
    clearTimeout(waiting.current);
    if (scroll == null) return;
    waiting.current = setTimeout(() => {
      const { box, content } = sizesRef.current;
      if (content > box) scroll.current?.flashScrollIndicators();
    }, SETTLED_MS);
  }, [scroll, sizesRef]);
  const measured = useCallback(
    (part: Partial<Sizes>) => {
      const before = sizesRef.current;
      sizesRef.current = { ...before, ...part };
      if (sizesRef.current.content > before.content) flash();
    },
    [flash, sizesRef],
  );

  useEffect(() => () => clearTimeout(waiting.current), []);

  return { flash, measured };
}

const NOTICE = {
  fail: { jewel: 'ruby', glyph: 'x' },
  heed: { jewel: 'topaz', glyph: 'warn' },
  done: { jewel: 'emerald', glyph: 'tick' },
} as const;

export type NoticeKind = keyof typeof NOTICE;

/** A notice's words with its mark standing in their first line. They step down together rather than break inside one. */
function LeadWords({
  words,
  says = words,
  mark,
  wordsRef,
  readRef,
  onLines,
}: {
  words: string;
  says?: string | undefined;
  mark: ReactNode;
  wordsRef?: Ref<ViewInstance> | undefined;
  readRef: Ref<TextHandle>;
  onLines?: TextProps['onTextLayout'];
}) {
  const scale = useTextScale();
  const [room, setRoom] = useState(0);
  const whole = useWholeWords(NOTICE_TEXT, NOTICE_TEXT * scale, [words], {
    weight: 'semibold',
    line: LEAD_LINE,
    room,
  });
  const { lineHeight, ...draw } = whole.draw;

  return (
    <View
      ref={wordsRef}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      style={styles.noticeWords}
    >
      {whole.measure}
      <Text
        // A new size mounts a new Text, so iOS never draws one size in the box laid out for another.
        key={whole.drawn}
        ref={readRef}
        {...draw}
        lineAsDrawn
        weight="semibold"
        accessible
        accessibilityLabel={says}
        onTextLayout={(event) => {
          onLines?.(event);
          whole.lines(event.nativeEvent.lines);
        }}
        style={[styles.leadWords, { lineHeight }, whole.pending && styles.unfitted]}
      >
        <View style={styles.leadRoom} />
        {words}
      </Text>
      <View style={[styles.leadMark, { height: whole.drawn * LEAD_LINE }]}>{mark}</View>
    </View>
  );
}

/** A notice filled with its jewel: its mark, the sentence under a title where it has one, and its own ways out. */
export function Notice({
  kind,
  words,
  says,
  title,
  further,
  actions,
  wordsRef,
  answer,
  refusal,
  quiet = false,
  whole = false,
  leads = false,
  readRef,
  onLines,
  testID,
}: {
  kind: NoticeKind;
  words: string;
  /** Heard in place of the words, where they are drawn with their breaks held. */
  says?: string;
  title?: string;
  /** A second paragraph, about the second way out. */
  further?: string | undefined;
  /** The first leads in white; one that is `second` stands back from it. */
  actions?: readonly {
    label: string;
    /** Heard in place of the label, where the label needs the words above it. */
    says?: string;
    onPress: () => void;
    ref?: RefObject<ViewInstance | null>;
    testID: string;
    second?: boolean;
  }[];
  wordsRef?: Ref<ViewInstance> | undefined;
  /** What a press set for this notice to answer: a screen reader's focus goes to the words, which focus reads, in place of reading them out. */
  answer?: unknown;
  /** The refused press it is read out for: a new one reads it out again, even in the same words. */
  refusal?: unknown;
  /** Already heard, and only drawn again: it is not read out and takes no focus. */
  quiet?: boolean;
  /** At the largest text its words step down rather than break inside one. */
  whole?: boolean;
  /** Its mark stands in the first line and the words run the notice's whole width under it. */
  leads?: boolean;
  /** Holds the words, for a window that gives them a screen reader's focus as it opens. */
  readRef?: RefObject<TextHandle | null> | undefined;
  /** The lines the words are laid out in, where its mark leads. */
  onLines?: TextProps['onTextLayout'];
  testID: string;
}) {
  const { jewel, glyph } = NOTICE[kind];
  const Line = whole ? WholeLine : Words;
  const fills = useStacked() && whole;
  const labelled = (second = false) => {
    const ink = second ? tokens.colorInkOnDark : deep;

    return { size: 14, line: 1.2, weight: 'semibold', ink } as const;
  };
  const [deep] = JEWELS[jewel];
  const heard = says ?? words;
  const said = [title == null ? heard : `${title}. ${heard}`, further]
    .filter((part) => part != null)
    .join(' ');
  useReadOut(answer === undefined && !quiet ? said : null, {
    interrupts: kind === 'fail',
    answer: refusal,
  });
  const { shown, read } = useFocusOnAnswer<TextHandle>(quiet ? undefined : answer, readRef);

  const mark = (
    <View style={styles.noticeMark}>
      <KitMark name={glyph} size={20} ink={tokens.colorInkOnDark} weight={2.4} />
    </View>
  );

  if (leads)
    return (
      <View
        ref={shown}
        style={[styles.notice, jewelled(jewel, 24, 0.22), styles.noticeGlow(deep)]}
        testID={testID}
      >
        <LeadWords
          words={words}
          says={says}
          mark={mark}
          wordsRef={wordsRef}
          readRef={read}
          onLines={onLines}
        />
      </View>
    );

  return (
    <View
      ref={shown}
      style={[styles.notice, jewelled(jewel, 24, 0.22), styles.noticeGlow(deep)]}
      accessibilityRole={kind === 'fail' ? 'alert' : undefined}
      testID={testID}
    >
      {mark}
      <View ref={wordsRef} style={styles.noticeWords}>
        {title != null && (
          <Line size={15} line={1.35} weight="bold" ink={tokens.colorInkOnDark} accessible>
            {title}
          </Line>
        )}
        <Line
          ref={read}
          size={NOTICE_TEXT}
          line={NOTICE_LINE}
          weight={title == null ? 'semibold' : 'medium'}
          ink={tokens.colorInkOnDark}
          accessible
          {...(whole ? { label: heard } : { accessibilityLabel: says })}
          style={title != null && styles.underTitle}
        >
          {words}
        </Line>
        {further != null && (
          <Line
            size={NOTICE_TEXT}
            line={NOTICE_LINE}
            weight="medium"
            ink={tokens.colorInkOnDark}
            accessible
            style={styles.further}
          >
            {further}
          </Line>
        )}
        {actions != null && (
          <View style={styles.noticeActions}>
            {actions.map((action) => (
              <Pressable
                key={action.label}
                ref={action.ref}
                onPress={action.onPress}
                style={({ pressed }) => [
                  styles.noticeAction,
                  fills && styles.noticeFills,
                  action.second && styles.noticeSecond,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={action.says ?? action.label}
                testID={action.testID}
              >
                {fills ? (
                  <WholeLine centred accessible={false} {...labelled(action.second)}>
                    {action.label}
                  </WholeLine>
                ) : (
                  <Words {...labelled(action.second)}>{action.label}</Words>
                )}
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** The one line the editor carries: over the photo's head, filled so it reads over any photo, or `wide` across the column under it. */
export function StageLine({
  kind,
  words,
  most,
  wide = false,
  testID = 'demo.coverEditor.editor.line',
}: {
  kind: NoticeKind | 'busy';
  words: string;
  most?: number;
  wide?: boolean;
  testID?: string;
}) {
  if (kind === 'busy')
    return (
      <View style={styles.busyLine} accessible accessibilityLabel={words} testID={testID}>
        <TurningMark side={14} />
        <Words size={13} line={1.2} weight="semibold" style={styles.hug}>
          {words}
        </Words>
      </View>
    );
  const { jewel, glyph } = NOTICE[kind];

  return (
    <View
      style={[
        styles.stageLine,
        jewelled(jewel, 24, 0.22),
        wide ? styles.pillWide : { maxWidth: most },
      ]}
      accessible
      accessibilityRole={kind === 'fail' ? 'alert' : undefined}
      accessibilityLabel={words}
      testID={testID}
    >
      <AtFirstLine on words={13} line={1.35} mark={16}>
        <KitMark name={glyph} size={16} ink={tokens.colorInkOnDark} weight={2.6} />
      </AtFirstLine>
      <Words size={13} line={1.35} weight="semibold" ink={tokens.colorInkOnDark} style={styles.hug}>
        {words}
      </Words>
    </View>
  );
}

/** Over a scroller's lower edge while more follows. */
export function FootFade({ testID }: { testID?: string }) {
  return <View style={styles.footFade} pointerEvents="none" testID={testID} />;
}

export function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={styles.card} testID={testID}>
      {children}
    </View>
  );
}

export function Hair() {
  return <View style={styles.hair} />;
}

export const HELPER_SIZE = 13;

export function Helper({ whole = false, children }: { whole?: boolean; children: string }) {
  const Line = whole ? Wording : Words;

  return (
    <Line size={HELPER_SIZE} line={1.4} ink={tokens.colorInkSecondary} accessible>
      {children}
    </Line>
  );
}

/** Under a frame that holds something not yet saved. */
export function UnsavedMark({
  preview,
  unsaved,
  previewRef,
  markRef,
}: {
  preview: string;
  unsaved: string;
  previewRef?: Ref<ViewInstance>;
  markRef?: Ref<ViewInstance>;
}) {
  return (
    <View
      style={styles.unsaved}
      accessible
      accessibilityLabel={`${preview}. ${unsaved}.`}
      testID="demo.coverEditor.part.unsaved"
    >
      <View ref={previewRef}>
        <Words size={13} line={1.2} weight="semibold" ink={tokens.colorInkSecondary}>
          {preview}
        </Words>
      </View>
      <View ref={markRef} style={[styles.unsavedPill, jewelled('topaz', 4)]}>
        <Words size={12} line={1.2} weight="bold" ink={tokens.colorInkOnDark}>
          {unsaved}
        </Words>
      </View>
    </View>
  );
}

/** A field's label and its box, kept above the keys while it is typed in. What is written under the box stays out of it, or the largest text would bring that into sight in the box's place. */
export function FieldBox({ children }: { children: ReactNode }) {
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);

  return (
    <View ref={box} {...watch} style={styles.fieldBox}>
      {children}
    </View>
  );
}

/** The shared field as the boards draw it: its label, a box that grows with its lines, its help and its count. */
export function DescribeField({
  label,
  value,
  help,
  counter,
  off = false,
  onChange,
  fieldRef,
  testID,
}: {
  label: string;
  value: string;
  help: string;
  counter: string;
  off?: boolean;
  onChange: (typed: string) => void;
  fieldRef?: RefObject<TextInputInstance | null>;
  testID: string;
}) {
  const stacked = useStacked();

  return (
    <View style={styles.field}>
      <FieldBox>
        <Wording size={15} line={1.3} weight="semibold">
          {label}
        </Wording>
        <DrawnField
          across={12}
          up={12}
          ref={fieldRef}
          value={value}
          onChangeText={onChange}
          submitting={off}
          multiline
          scrollEnabled={false}
          accessibilityLabel={label}
          accessibilityHint={help}
          style={styles.box}
          testID={testID}
        />
      </FieldBox>
      <View style={[styles.fieldFoot, stacked && styles.fieldFootStacked]}>
        <View style={!stacked && styles.shrink}>
          <Helper whole>{help}</Helper>
        </View>
        <Words size={13} line={1.4} ink={tokens.colorInkSecondary} figures accessible>
          {counter}
        </Words>
      </View>
    </View>
  );
}

export function SwitchRow({
  label,
  help,
  on,
  off = false,
  onChange,
  testID,
}: {
  label: string;
  help: string;
  on: boolean;
  off?: boolean;
  onChange: (on: boolean) => void;
  testID: string;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchWords}>
        <Wording size={17} line={1.3}>
          {label}
        </Wording>
        <Helper whole>{help}</Helper>
      </View>
      <Switch
        value={on}
        disabled={off}
        onValueChange={onChange}
        trackColor={{ true: tokens.colorAccent, false: tokens.colorBorder }}
        accessibilityLabel={label}
        accessibilityHint={help}
        testID={testID}
      />
    </View>
  );
}

const styles = {
  ...StyleSheet.create({
    pressed: { opacity: 0.6 },
    shrink: { flex: 1, minWidth: 0 },
    hug: { flexShrink: 1, minWidth: 0 },
    pill: {
      minHeight: 44,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 20,
      borderRadius: 22,
    },
    pillWords: { flexShrink: 1, minWidth: 0 },
    centred: { textAlign: 'center' },
    pillPrimary: { minHeight: 48, borderRadius: 24 },
    pillSecondary: { backgroundColor: tokens.colorAccentTint },
    pillTight: { paddingHorizontal: 16 },
    pillWide: { alignSelf: 'stretch' },
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      paddingVertical: NOTICE_PAD,
      paddingHorizontal: 16,
      borderRadius: 18,
    },
    leadRoom: { width: 48, height: 1 },
    /** A height of whole pixels can be rounded to one fewer, and iOS then drops the last line; this one is always rounded up. */
    leadWords: { paddingBottom: 0.1, color: tokens.colorInkOnDark },
    unfitted: { opacity: 0 },
    leadMark: { position: 'absolute', left: 0, top: 0, justifyContent: 'center' },
    noticeMark: {
      width: 36,
      height: 36,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    noticeWords: { flex: 1, minWidth: 0, minHeight: 36, justifyContent: 'center' },
    underTitle: { marginTop: 2 },
    noticeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    noticeAction: {
      minHeight: 44,
      maxWidth: '100%',
      justifyContent: 'center',
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 22,
      backgroundColor: tokens.colorCard,
    },
    noticeFills: { width: '100%' },
    noticeSecond: { backgroundColor: 'rgba(13,13,18,0.24)' },
    further: { marginTop: 8 },
    busyLine: {
      minHeight: 36,
      maxWidth: '100%',
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 8,
      paddingLeft: 12,
      paddingRight: 14,
      borderRadius: 18,
      backgroundColor: tokens.colorCard,
    },
    stageLine: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 14,
    },
    card: {
      paddingTop: 8,
      paddingHorizontal: 16,
      paddingBottom: 6,
      borderWidth: 1,
      borderColor: LOOK.hair,
      borderRadius: LOOK.radiusCard,
      backgroundColor: tokens.colorCard,
      boxShadow: LOOK.raised,
    },
    hair: { height: 1, backgroundColor: LOOK.hair },
    footFade: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: FADE,
      backgroundImage: LOOK.foot,
    },
    unsaved: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
    },
    unsavedPill: {
      minHeight: 24,
      maxWidth: '100%',
      justifyContent: 'center',
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    field: { gap: 6, paddingTop: 8, paddingBottom: 12 },
    fieldBox: { gap: 6 },
    box: { lineHeight: 22 },
    fieldFoot: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    fieldFootStacked: { flexDirection: 'column', gap: 6 },
    switchRow: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
    },
    switchWords: { flex: 1, minWidth: 0, gap: 2 },
  }),
  noticeGlow: (deep: string): ViewStyle => ({
    boxShadow: `0 10px 24px -10px ${rgba(deep, 0.6)}`,
  }),
};
