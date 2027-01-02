import type { ServiceGuestRead } from '@soirely/domain';
import { type ReactNode, type Ref, createContext, useContext } from 'react';
import { type StyleProp, StyleSheet, View, type ViewInstance, type ViewStyle } from 'react-native';

import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { Initials } from '../../components/Initials.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PillButton, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { AllergyChip } from '../guestList/GuestListParts.tsx';
import {
  AtFirstLine,
  Mark,
  PillWords,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, JEWELS, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { usePress } from './PressZone.tsx';
import { flagsOf, seatOf } from './nextWords.ts';

export const INK2 = tokens.colorInkSecondary;
export const VIOLET = JEWELS.violet[0];
/** The boards' blue for the kitchen; the shared marks have no such one. */
export const KITCHEN_BLUE = '#1B3FB5';
export const SIDE = 16;

type Lands = (node: ScreenReaderTarget | null) => void;

/** Which control a screen reader or the keys go to once a press has taken theirs away. */
export const Landing = createContext<(key: string) => Lands>(() => () => undefined);
export const useLanding = (key: string) => useContext(Landing)(key);

export function Card({
  style,
  children,
  testID,
  ref,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  testID?: string;
  ref?: Ref<ViewInstance>;
}) {
  return (
    <View ref={ref} collapsable={false} style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

/** A mark beside words: as its row has it, and at larger text at the middle of the words' first line. */
export function Beside(props: {
  words: number;
  line?: number;
  mark: number;
  inset?: number;
  children: ReactNode;
}) {
  const stacked = useStacked();

  return (
    <View style={stacked && styles.beside}>
      <AtFirstLine on={stacked} {...props} />
    </View>
  );
}

export function CardHead({
  glyph,
  colour = VIOLET,
  title,
  end,
  ref,
}: {
  glyph: StageGlyph;
  colour?: string;
  title: string;
  end?: ReactNode;
  ref?: Ref<TextHandle>;
}) {
  const side = useMarkSize(28);
  const mark = useMarkSize(15);
  const under = useStacked() && end != null && end !== false;

  const line = (
    <View style={[styles.head, under && styles.headOver]}>
      <Beside words={17} mark={side}>
        <View style={[styles.tile, { width: side, height: side }, tileFill(colour)]}>
          <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
        </View>
      </Beside>
      <Words
        ref={ref}
        size={17}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={styles.grow}
      >
        {title}
      </Words>
      {!under && end}
    </View>
  );

  return under ? (
    <View style={styles.headStacked}>
      {line}
      <View style={styles.headUnder}>{end}</View>
    </View>
  ) : (
    line
  );
}

export function Hair({ inset = 0 }: { inset?: number }) {
  return <View style={[styles.hair, { marginLeft: inset }]} />;
}

export function Flags({ guest }: { guest: Pick<ServiceGuestRead, 'flags'> }) {
  const speech = useSpeech();
  const flags = flagsOf(speech, guest);
  if (flags.length === 0) return null;

  return (
    <View style={styles.flags}>
      {flags.map((flag) => (
        <AllergyChip key={flag} word={flag} />
      ))}
    </View>
  );
}

export function NameSeat({
  guest,
  size = 16,
}: {
  guest: Pick<ServiceGuestRead, 'seat' | 'name'>;
  size?: number;
}) {
  const speech = useSpeech();

  return (
    <View style={styles.nameSeat}>
      <Wording size={size} weight="semibold" style={styles.shrink}>
        {guest.name ?? seatOf(speech, guest)}
      </Wording>
      {guest.name != null && (
        <Words size={14} ink={INK2}>
          {seatOf(speech, guest)}
        </Words>
      )}
    </View>
  );
}

export function SeatDisc({ seat }: { seat: number | string }) {
  const side = useMarkSize(36);

  return (
    <Beside words={16} mark={side}>
      <View style={[styles.disc, { width: side, height: side, borderRadius: side / 2 }]}>
        <Words size={15} line={1} weight="bold" figures maxFontSizeMultiplier={1.4}>
          {String(seat)}
        </Words>
      </View>
    </Beside>
  );
}

export function CookLine({ name, line }: { name: string; line: string }) {
  const side = useMarkSize(28);

  return (
    <View style={styles.cook}>
      <Beside words={14} line={1.35} mark={side}>
        <View
          style={[styles.disc, { width: side, height: side, borderRadius: side / 2 }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Initials name={name} size={12} weight="bold" />
        </View>
      </Beside>
      <Words size={14} line={1.35} ink={INK2} accessible style={styles.grow}>
        {line}
      </Words>
    </View>
  );
}

export function FactTile({
  glyph,
  label,
  across = false,
  children,
}: {
  glyph: StageGlyph;
  label: string;
  across?: boolean;
  children: ReactNode;
}) {
  const mark = useMarkSize(13);
  const stacked = useStacked();
  const beside = across && !stacked;

  return (
    <View
      style={[
        styles.fact,
        stacked && styles.factStacked,
        across && styles.factWhole,
        beside && styles.factAcross,
      ]}
    >
      <View style={[styles.factLabel, beside && styles.factLabelLow]}>
        <Mark name={glyph} size={mark} ink={INK2} weight={2.4} />
        <Words size={12} weight="semibold" ink={INK2} style={styles.shrink}>
          {label}
        </Words>
      </View>
      <View style={beside && styles.grow}>{children}</View>
    </View>
  );
}

export function FactTiles({ children }: { children: ReactNode }) {
  return <View style={[styles.facts, useStacked() && styles.factsStacked]}>{children}</View>;
}

/** A stage's own mark: on its colour, or plain where nothing is under way. */
export function StageDisc({
  glyph,
  colour,
  size = 20,
  words,
}: {
  glyph: StageGlyph;
  colour: string | null;
  size?: number;
  /** The size of the words it stands at the first line of. */
  words?: number | undefined;
}) {
  const side = useMarkSize(size);
  const small = size < 30;
  const mark = useMarkSize(size * (small ? 0.6 : 0.5));
  const disc = (
    <View
      style={[
        styles.stageDisc,
        { width: side, height: side, borderRadius: side / 2 },
        colour != null && tileFill(colour),
      ]}
    >
      <Mark
        name={glyph}
        size={mark}
        ink={colour == null ? INK2 : tokens.colorInkOnDark}
        weight={colour == null ? 2.4 : small ? 3 : 2.2}
      />
    </View>
  );
  if (words == null) return disc;

  return (
    <Beside words={words} mark={side}>
      {disc}
    </Beside>
  );
}

export function StageWord({ served, word }: { served: boolean; word: string }) {
  return (
    <View style={styles.stage}>
      <StageDisc
        glyph={served ? 'tick' : 'inbox'}
        colour={served ? BOARD.colorReady : KITCHEN_BLUE}
        words={14}
      />
      <Words size={14} weight="semibold" style={[styles.grow, styles.stageWord]}>
        {word}
      </Words>
    </View>
  );
}

export const GreenTick = () => <StageDisc glyph="tick" colour={BOARD.colorReady} />;

export function Tag({
  word,
  glyph,
  look = 'quiet',
  wraps = false,
}: {
  word: string;
  glyph?: StageGlyph;
  look?: 'quiet' | 'ruby' | 'topaz' | 'tint' | 'card';
  wraps?: boolean;
}) {
  const mark = useMarkSize(13);
  const ink =
    look === 'quiet'
      ? tokens.colorInk
      : look === 'tint' || look === 'card'
        ? tokens.colorAccent
        : tokens.colorInkOnDark;
  const words = { size: 13, weight: look === 'topaz' ? 'bold' : 'semibold', ink } as const;

  return (
    <View style={[styles.tag, TAGS[look]]}>
      {glyph != null && (
        <Beside words={13} mark={mark}>
          <Mark name={glyph} size={mark} ink={ink} weight={2.4} />
        </Beside>
      )}
      {wraps ? (
        <Words {...words} style={styles.shrink}>
          {word}
        </Words>
      ) : (
        <PillWords {...words}>{word}</PillWords>
      )}
    </View>
  );
}

export function Strip({
  look,
  glyph,
  words,
  testID,
  ref,
}: {
  look: 'topaz' | 'ruby' | 'sapphire';
  glyph: StageGlyph;
  words: string;
  testID?: string;
  ref?: Ref<ViewInstance>;
}) {
  const mark = useMarkSize(16);

  return (
    <View
      ref={ref}
      style={[styles.strip, look === 'sapphire' ? SAPPHIRE : jewelled(look, 12)]}
      accessible
      accessibilityLabel={words}
      testID={testID}
    >
      <AtFirstLine on words={13} line={1.35} mark={mark}>
        <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.6} />
      </AtFirstLine>
      <Words
        size={13}
        line={1.35}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        style={styles.grow}
      >
        {words}
      </Words>
    </View>
  );
}

export function WaitsToSend() {
  const { t } = useSpeech();

  return <Tag word={t('service.waitingToSend')} glyph="clock" />;
}

/** The app's buttons, which do nothing for the rest of a tap that took away what was under it. */
export function Press({
  onPress,
  lands,
  ...rest
}: Omit<Parameters<typeof PillButton>[0], 'ref' | 'onPress'> & {
  onPress: () => void;
  lands?: string;
}) {
  const press = usePress();
  const ref = useLanding(lands ?? '');

  return <PillButton {...rest} ref={ref} onPress={() => press(onPress)} />;
}

export function TextPress({
  glyph,
  label,
  says = label,
  lands,
  inset = 0,
  centred = false,
  onPress,
  testID,
}: {
  glyph?: StageGlyph;
  label: string;
  says?: string;
  lands?: string;
  inset?: number;
  centred?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();
  const mark = useMarkSize(18);
  const ref = useLanding(lands ?? '');

  return (
    <Pressable
      ref={ref}
      onPress={() => press(onPress)}
      style={({ pressed }) => [
        styles.textPress,
        centred ? styles.centred : { marginLeft: inset },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={says}
      testID={testID}
    >
      {glyph != null && <Mark name={glyph} size={mark} ink={tokens.colorAccent} weight={2.2} />}
      <Words size={15} line={1.2} weight="semibold" ink={tokens.colorAccent} style={styles.shrink}>
        {label}
      </Words>
    </Pressable>
  );
}

export function Choice({
  label,
  says,
  chosen,
  onPress,
  testID,
}: {
  label: string;
  says: string;
  chosen: boolean;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={() => press(onPress)}
      style={({ pressed }) => [
        styles.choice,
        chosen && [styles.choiceOn, jewelled('violet', 24)],
        pressed && styles.pressed,
      ]}
      accessibilityRole="radio"
      accessibilityLabel={says}
      accessibilityState={{ checked: chosen }}
      testID={testID}
    >
      {chosen && <Mark name="tick" size={mark} ink={tokens.colorInkOnDark} weight={2.8} />}
      <Words
        size={15}
        line={1.2}
        weight={chosen ? 'bold' : 'semibold'}
        ink={chosen ? tokens.colorInkOnDark : tokens.colorInk}
        style={styles.shrink}
      >
        {label}
      </Words>
    </Pressable>
  );
}

/** Lines heard as one where nothing in them is pressed. */
export function Heard({
  said,
  style,
  place,
  children,
}: {
  said: string;
  style?: StyleProp<ViewStyle>;
  place?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <HeardAsOne said={said} style={style} place={place}>
      {children}
    </HeardAsOne>
  );
}

const SAPPHIRE = {
  backgroundColor: KITCHEN_BLUE,
  backgroundImage: `radial-gradient(ellipse 80% 130% at 0% 0%, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 60%), linear-gradient(120deg, ${KITCHEN_BLUE} 0%, #2A62E8 100%)`,
  boxShadow: '0 5px 12px -5px rgba(27,63,181,0.3)',
};

const TAGS = {
  quiet: { backgroundColor: tokens.colorNeutralFill },
  tint: { backgroundColor: tokens.colorAccentTint },
  card: { backgroundColor: tokens.colorCard },
  ruby: tileFill(JEWELS.ruby[0]),
  topaz: tileFill(JEWELS.topaz[0]),
} as const;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  card: {
    borderRadius: 20,
    paddingTop: 14,
    paddingHorizontal: SIDE,
    paddingBottom: 6,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  head: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  headStacked: { gap: 6, marginBottom: 6 },
  headOver: { marginBottom: 0 },
  headUnder: { flexDirection: 'row' },
  tile: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  hair: { height: 1, backgroundColor: BOARD.colorHairline },
  flags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  nameSeat: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  disc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  cook: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6 },
  facts: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  factsStacked: { flexDirection: 'column' },
  factStacked: { flexBasis: 'auto' },
  fact: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 3,
    paddingTop: 8,
    paddingHorizontal: 12,
    paddingBottom: 9,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  factWhole: { flexGrow: 0, flexBasis: 'auto' },
  factAcross: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  factLabelLow: { paddingTop: 3 },
  factLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  stage: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  stageDisc: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  stageWord: { paddingTop: 1 },
  tag: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 13,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  beside: { alignSelf: 'flex-start' },
  centred: { alignSelf: 'center' },
  textPress: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  choice: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
  },
  choiceOn: { borderColor: 'transparent' },
  pressed: { opacity: 0.6 },
});
