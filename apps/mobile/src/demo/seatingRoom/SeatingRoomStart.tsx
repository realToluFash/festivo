import { ROOM_MAXIMUM_CM, ROOM_MINIMUM_CM, type RoomSideReading } from '@soirely/domain';
import { type Ref, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { useDrawnSize } from '../../components/Field.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { putKeysAway, putKeysDownThen } from '../../components/keyboardWatch.ts';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import {
  type Anchor,
  AnchoredMenu,
  anchorUnder,
  useAnchorFollowsTurn,
} from '../../components/SummaryOverlays.tsx';
import { tokens } from '../../theme/tokens.ts';
import { FieldBox, Helper, KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { HintedField } from '../HintedField.tsx';
import { PillWords, Words, useMarkSize, useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { ErrorLine } from '../writeToGuests/WriteParts.tsx';
import type { Act, Floor, Sheet as SheetOf, Side } from './seatingRoomFlow.ts';
import { INK2, OfflineLine, RoomHeading, Rule, VerbPill, shared } from './SeatingRoomParts.tsx';
import { PRESETS, type Preset, type RoomDraft, readRoom } from './seatingRoomRules.ts';
import { Sheet, useSheetAcross } from './SeatingRoomSheet.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import type { Start } from './seatingRoomStates.ts';
import { type Sizes, presetSize, story, tied } from './seatingRoomWords.ts';

const BOARD_HEIGHT = 600;
const MENU_WIDE = 320;
const LETTER_WIDE = 8;
const PILL_LETTER_WIDE = 7;
const PILL_SIDES = 24;
const FORM_SIDES = 76;
const FIELD_SIDES = 26;
/** For the line under feet and inches, or the presets open over the fields they fill. */
const FEET_TALLER = 36;
const PILLS_TALLER = 26;
const UPRIGHT_FOOT = 36;
/** Side by side, the two labels and their marks still have room at this size of text. */
const BESIDE_UP_TO = 1.2;
const TYPED = 17;
const HINTED = { width: 2400, length: 1800 } as const;
const SIDES: readonly Side[] = ['width', 'length'];

export function useProblem(sizes: Sizes): (side: Side, read: RoomSideReading) => string | null {
  const { t } = useSpeech();

  return (side, read) => {
    switch (read.kind) {
      case 'cm':
        return null;
      case 'blank':
        return t(side === 'width' ? 'seating.enterWidth' : 'seating.enterLength');
      case 'unreadable':
        return story(t, sizes.system === 'metric' ? 'metresHint' : 'feetHint');
      case 'outOfRange':
        return t('seating.roomRange', {
          min: sizes.limit(ROOM_MINIMUM_CM),
          max: sizes.limit(ROOM_MAXIMUM_CM),
        });
    }
  };
}

export function StartSheet({
  start,
  floor,
  sheet,
  sizes,
  act,
}: {
  start: Start;
  floor: Floor;
  sheet: Extract<SheetOf, { kind: 'start' }>;
  sizes: Sizes;
  act: (act: Act) => void;
}) {
  const { t, language } = useSpeech();
  const { draft, checked, failed } = sheet;
  const busy = floor.sending != null;
  const read = readRoom(draft, floor.system, language);
  const problemOf = useProblem(sizes);
  const problems = {
    width: checked.width ? problemOf('width', read.width) : null,
    length: checked.length ? problemOf('length', read.length) : null,
  };
  const { pillsUnder } = useRoomColumns(sizes);
  const fields: Record<Side, RefObject<TextInputInstance | null>> = {
    width: useRef<TextInputInstance>(null),
    length: useRef<TextInputInstance>(null),
  };
  const { typing } = start;
  const upright = useShellLayout() === 'portrait';
  const typingField = typing == null || typing === 'search' ? null : fields[typing];

  useEffect(() => {
    if (typingField == null) return undefined;
    const wait = setTimeout(() => typingField.current?.focus(), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [typingField]);

  const submit = () => {
    act({ act: 'start', locale: language });
    const wrong = SIDES.find((side) => read[side].kind !== 'cm');
    if (wrong == null) putKeysAway();
    else fields[wrong].current?.focus();
  };

  return (
    <Sheet
      title={t('seating.startPlan')}
      back={t('seating.cancel')}
      height={
        BOARD_HEIGHT + (sizes.system === 'us' ? FEET_TALLER : 0) + (pillsUnder ? PILLS_TALLER : 0)
      }
      room={upright ? UPRIGHT_FOOT : 0}
      onClose={() => act({ act: 'close' })}
      end={
        <VerbPill
          label={story(t, 'start')}
          said={t('seating.startPlan')}
          off={!floor.online}
          busy={busy}
          onPress={submit}
          testID="demo.seatingRoom.start.go"
        />
      }
      testID="demo.seatingRoom.start"
    >
      {!floor.online && <OfflineLine />}
      {failed != null && !busy && (
        <Notice
          kind="fail"
          words={t('seating.layouts.notStarted')}
          answer={failed}
          testID="demo.seatingRoom.start.failed"
        />
      )}
      <RoomForm
        draft={draft}
        problems={problems}
        fields={fields}
        held={busy}
        sizes={sizes}
        presetsOpen={start.presetsOpen}
        onDraft={(typed) => act({ act: 'draft', draft: typed })}
        onPreset={(preset) => act({ act: 'preset', preset, written: sizes.written })}
      />
    </Sheet>
  );
}

/** Whether the two sides stand beside each other, and whether their pills go under their names. */
function useRoomColumns(sizes: Sizes): { beside: boolean; pillsUnder: boolean } {
  const { t } = useSpeech();
  const scale = useTextScale();
  const across = useSheetAcross();
  const longest = sizes.written(ROOM_MAXIMUM_CM).length * LETTER_WIDE * scale;
  const column = (across - FORM_SIDES) / 2;
  const beside = scale <= BESIDE_UP_TO && longest <= column - FIELD_SIDES;
  const names = { width: t('seating.width'), length: t('seating.length') };
  const required = t('sso.requiredWord').length * PILL_LETTER_WIDE + PILL_SIDES;
  const pillsUnder =
    beside && SIDES.some((side) => (names[side].length * LETTER_WIDE + required) * scale > column);

  return { beside, pillsUnder };
}

/** The same card starts a plan and changes its room. */
export function RoomForm({
  draft,
  problems,
  refused = null,
  fields,
  held,
  sizes,
  presetsOpen,
  onDraft,
  onPreset,
}: {
  draft: RoomDraft;
  problems: Record<Side, string | null>;
  /** What stands outside a size that was typed: both sides are at fault, so it is said once under them. */
  refused?: string | null;
  fields: Record<Side, RefObject<TextInputInstance | null>>;
  held: boolean;
  sizes: Sizes;
  presetsOpen: boolean;
  onDraft: (typed: Partial<RoomDraft>) => void;
  onPreset: (preset: Preset) => void;
}) {
  const { t } = useSpeech();
  const { beside, pillsUnder } = useRoomColumns(sizes);

  return (
    <View style={[shared.card, styles.form]}>
      <RoomHeading words={t('seating.room')} />
      <Labelled label={t('seating.roomName')}>
        <SizeField
          label={t('seating.roomName')}
          value={draft.name}
          held={held}
          onChange={(name) => onDraft({ name })}
          testID="demo.seatingRoom.start.name"
        />
      </Labelled>
      <View style={beside ? styles.sides : styles.under}>
        {SIDES.map((side) => {
          const label = t(side === 'width' ? 'seating.width' : 'seating.length');
          const problem = problems[side];

          return (
            <View key={side} style={beside && shared.grow}>
              <Labelled label={label} required under={pillsUnder}>
                <SizeField
                  ref={fields[side]}
                  label={label}
                  hint={t('sso.requiredWord')}
                  value={draft[side]}
                  placeholder={sizes.written(HINTED[side])}
                  unit={sizes.unit}
                  wrong={problem != null || refused != null}
                  held={held}
                  onChange={(typed) => onDraft({ [side]: typed })}
                  testID={`demo.seatingRoom.start.${side}`}
                />
              </Labelled>
              {problem != null && (
                <View style={styles.problem}>
                  <ErrorLine
                    words={tied(problem)}
                    testID={`demo.seatingRoom.start.${side}.error`}
                  />
                </View>
              )}
            </View>
          );
        })}
      </View>
      {refused != null && (
        <ErrorLine words={tied(refused)} testID="demo.seatingRoom.start.refused" />
      )}
      {sizes.system === 'us' && <Helper>{story(t, 'feetHint')}</Helper>}
      <Presets opens={presetsOpen} sizes={sizes} onChoose={onPreset} />
    </View>
  );
}

export function Labelled({
  label,
  required = false,
  under = false,
  children,
}: {
  label: string;
  required?: boolean;
  /** The pill goes under both sides' names when either has no room, so the fields stay level. */
  under?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useSpeech();

  return (
    <FieldBox>
      <View style={[styles.label, under && styles.labelUnder]}>
        <Words size={15} weight="semibold" style={shared.shrink}>
          {label}
        </Words>
        {required && (
          <View style={styles.required}>
            <PillWords size={12} line={1.2} weight="semibold" ink={INK2}>
              {t('sso.requiredWord')}
            </PillWords>
          </View>
        )}
      </View>
      {children}
    </FieldBox>
  );
}

export function SizeField({
  label,
  hint,
  numeric = hint != null,
  value,
  placeholder = '',
  unit = null,
  wrong = false,
  held,
  onChange,
  ref,
  testID,
}: {
  label: string;
  hint?: string;
  numeric?: boolean;
  value: string;
  placeholder?: string;
  unit?: string | null;
  wrong?: boolean;
  held: boolean;
  onChange: (typed: string) => void;
  ref?: Ref<TextInputInstance>;
  testID: string;
}) {
  const [focused, setFocused] = useState(false);
  const { scale } = useDrawnSize(styles.input, undefined);

  return (
    <View style={[styles.box, focused && styles.boxFocused, wrong && styles.boxWrong]}>
      <HintedField
        ref={ref}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        submitting={held}
        wrong={wrong}
        hint={placeholder}
        size={TYPED * scale}
        ink={INK2}
        figures
        autoCorrect={false}
        keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
        returnKeyType="done"
        accessibilityLabel={label}
        {...(hint != null && { accessibilityHint: hint })}
        style={styles.input}
        testID={testID}
      />
      {unit != null && (
        <Words size={15} ink={INK2}>
          {unit}
        </Words>
      )}
    </View>
  );
}

/** Three sizes with nothing ticked: a preset fills the two fields and is not itself kept. */
function Presets({
  opens,
  sizes,
  onChoose,
}: {
  opens: boolean;
  sizes: Sizes;
  onChoose: (preset: Preset) => void;
}) {
  const { t } = useSpeech();
  const opener = useRef<ViewInstance>(null);
  const first = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  const mark = useMarkSize(18);
  const width = useSheetAcross();
  const open = useCallback(() => anchorUnder(opener, setAt), []);

  useAnchorFollowsTurn(opener, at != null, setAt);
  useEffect(() => {
    if (!opens) return undefined;
    const wait = setTimeout(open, SETTLED_MS);

    return () => clearTimeout(wait);
  }, [opens, open]);

  return (
    <>
      <Pressable
        ref={opener}
        onPress={() => putKeysDownThen(open, SETTLED_MS)}
        style={({ pressed }) => [
          styles.presets,
          at != null && styles.presetsOpen,
          pressed && shared.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={story(t, 'presets')}
        accessibilityState={{ expanded: at != null }}
        testID="demo.seatingRoom.start.presets"
      >
        <KitMark name="fit" size={mark} ink={tokens.colorAccent} weight={2.1} />
        <PillWords size={15} line={1.25} weight="semibold" style={shared.shrink}>
          {story(t, 'presets')}
        </PillWords>
        <KitMark name="down" size={mark} ink={INK2} />
      </Pressable>
      <AnchoredMenu
        at={at}
        opener={opener as RefObject<ScreenReaderTarget | null>}
        first={first as RefObject<ScreenReaderTarget | null>}
        onClose={() => setAt(null)}
        width={Math.min(MENU_WIDE, width - FORM_SIDES)}
        align="start"
        below={8}
        testID="demo.seatingRoom.presets"
      >
        {PRESETS.map((preset, index) => {
          const name = story(t, preset.key);
          const size = presetSize(sizes, preset);

          return (
            <View key={preset.key}>
              {index > 0 && <Rule />}
              <Pressable
                ref={index === 0 ? first : undefined}
                onPress={() => {
                  setAt(null);
                  onChoose(preset);
                }}
                style={({ pressed }) => [styles.preset, pressed && shared.pressed]}
                accessibilityRole="menuitem"
                accessibilityLabel={`${name}, ${size}`}
                testID={`demo.seatingRoom.preset.${preset.key}`}
              >
                <Words size={17}>{name}</Words>
                <Words size={15} ink={INK2} figures>
                  {size}
                </Words>
              </Pressable>
            </View>
          );
        })}
      </AnchoredMenu>
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  sides: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  under: { gap: 14 },
  label: {
    minHeight: 22,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    rowGap: 4,
  },
  labelUnder: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start' },
  required: {
    minHeight: 22,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
  },
  problem: { marginTop: 6 },
  box: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 8,
    backgroundColor: tokens.colorCard,
  },
  boxFocused: { borderWidth: 2, borderColor: tokens.colorAccent, paddingHorizontal: 11 },
  boxWrong: { borderWidth: 1.5, borderColor: tokens.colorBroken, paddingHorizontal: 11.5 },
  input: {
    minHeight: 44,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    fontSize: TYPED,
    fontVariant: ['tabular-nums'],
    color: tokens.colorInk,
  },
  presets: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 12,
    borderWidth: 1,
    borderColor: BOARD.colorLine,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  presetsOpen: { backgroundColor: tokens.colorAccentTint },
  preset: {
    minHeight: 56,
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 5,
    paddingLeft: 40,
    paddingRight: 16,
  },
});
