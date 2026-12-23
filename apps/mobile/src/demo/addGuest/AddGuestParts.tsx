import { type ReactNode, type RefObject, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { Amber, AmberChoices, AmberLine } from '../../components/Amber.tsx';
import { NoteBox } from '../../components/EventEdits.tsx';
import { Field, FieldError, TextField, fieldStyles } from '../../components/Field.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { PasteButton } from '../../components/PasteReply.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { CheckAnswer, SaveCheck } from '../guests/AddCheck.ts';
import {
  ACCESS,
  DIETS,
  NOTE_MOST,
  NW,
  type Needs,
  type NeedsField,
  accessNames,
  allergyNames,
  dietNames,
  lengthOf,
  needsChips,
  toggled,
} from '../guests/GuestNeeds.ts';
import type { NeedsRefs } from '../guests/GuestNeedsParts.tsx';
import { W, say } from '../guests/GuestsWords.ts';
import { useOtherCursor } from '../guests/useOtherCursor.ts';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';
import type { ShownErrors } from '../requiredFields/formErrorRules.ts';
import {
  AW,
  type GuestDraft,
  allergensShown,
  counterShown,
  needsNoted,
  rowName,
  sentRows,
} from './addGuestRules.ts';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export function CardIcon({ name }: { name: GlyphName }) {
  return (
    <View style={styles.tile} {...hidden}>
      <Glyph name={name} size={16} ink={tokens.colorInkOnDark} weight={2.1} />
    </View>
  );
}

export function Card({
  icon,
  heading,
  aside,
  children,
}: {
  icon: GlyphName;
  heading: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <CardIcon name={icon} />
        <Text
          size={PROPOSED.typeCardHeading.size}
          weight={PROPOSED.typeCardHeading.weight}
          accessibilityRole="header"
          style={styles.grow}
        >
          {heading}
        </Text>
        {aside != null && (
          <Text
            size={tokens.typeSmall.size}
            weight="medium"
            style={styles.figures}
            testID="addGuest.noted"
          >
            {aside}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

/** A dropdown drawn as the text boxes are: the same box, edge and text size. */
export function PickBox({
  label,
  shown,
  empty,
  wrong = false,
  onOpen,
  boxRef,
  testID,
}: {
  label: string;
  shown: string;
  empty: boolean;
  wrong?: boolean;
  onOpen: () => void;
  boxRef?: RefObject<ViewInstance | null>;
  testID: string;
}) {
  return (
    <Pressable
      ref={boxRef}
      onPress={onOpen}
      style={({ pressed }) => [styles.pick, wrong && fieldStyles.wrong, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: shown }}
      aria-invalid={wrong}
      testID={testID}
    >
      <Text
        size={fieldStyles.input.fontSize}
        accessible={false}
        style={[styles.grow, empty && styles.secondary]}
      >
        {shown}
      </Text>
      <Glyph name="down" size={16} ink={tokens.colorInkSecondary} weight={2.4} />
    </Pressable>
  );
}

/** A whole field, label to error, which a refusal brings into view (sc-190501). */
export function Shown({
  refTo,
  children,
}: {
  refTo: (view: ViewInstance | null) => void;
  children: ReactNode;
}) {
  return (
    <View ref={refTo} collapsable={false} style={styles.shown}>
      {children}
    </View>
  );
}

export function Count({ count, most }: { count: number; most: number }) {
  if (!counterShown(count, most)) return null;

  return (
    <Text size={tokens.typeSmall.size} weight="medium" style={styles.figures}>
      {say.ofMax(count, most)}
    </Text>
  );
}

export function QuickWays({
  onFromContacts,
  onText,
  nothing,
}: {
  onFromContacts: () => void;
  onText: (text: string) => void;
  nothing: boolean;
}) {
  return (
    <View style={styles.card} testID="addGuest.ways">
      <Pressable
        onPress={onFromContacts}
        style={({ pressed }) => [styles.way, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={W.fromContacts}
        testID="addGuest.fromContacts"
      >
        <Glyph name="users" size={20} ink={tokens.colorAccentText} weight={2.1} />
        <Text size={17} accessible={false} style={styles.grow}>
          {W.fromContacts}
        </Text>
        <Glyph name="chevron" size={PROPOSED.sizeChevron} ink={tokens.colorInkSecondary} />
      </Pressable>
      <Text size={14} style={styles.secondary}>
        {W.fromContactsLine}
      </Text>
      <View style={styles.hairline} />
      <View style={styles.way}>
        <Glyph name="clipboard" size={20} ink={tokens.colorAccentText} weight={2.1} />
        <Text size={17} style={styles.grow}>
          {W.pasteList}
        </Text>
        <PasteButton inRow label={AW.paste} onText={onText} testID="addGuest.pasteList" />
      </View>
      {nothing && (
        <Text size={14} weight="medium" style={styles.secondary} testID="addGuest.pasteNothing">
          {W.nothingToPasteList}
        </Text>
      )}
    </View>
  );
}

export interface FieldKit {
  errors: ShownErrors;
  attempt: number;
  shown: (field: NeedsField) => (view: ViewInstance | null) => void;
  onLeave: (field: NeedsField) => void;
  refs: NeedsRefs;
  inputOf: (field: NeedsField) => RefObject<TextInputInstance | null>;
}

/** Allergies, Diet and Access as wrapping chips, each Other opening its own box under its group. */
export function NeedsChoices({
  needs,
  onChange,
  kit,
  testID,
}: {
  needs: Needs;
  onChange: (next: Needs, field?: NeedsField) => void;
  kit: FieldKit;
  testID: string;
}) {
  const [all, setAll] = useState(false);
  const folds = allergensShown(needs.allergies, false).length < allergensShown([], true).length;

  return (
    <View style={styles.groups}>
      <ChipGroup
        title={NW.allergies}
        hint={`${NW.allergiesHint} Allergies show first on every list.`}
        codes={allergensShown(needs.allergies, all)}
        nameOf={NW.allergen}
        ticked={needs.allergies}
        onTick={(code) => onChange({ ...needs, allergies: toggled(needs.allergies, code) })}
        allergy
        other={{
          field: 'otherAllergy',
          label: NW.whichAllergy,
          value: needs.otherAllergy,
          onChange: (otherAllergy) => onChange({ ...needs, otherAllergy }, 'otherAllergy'),
        }}
        more={
          folds || all
            ? {
                label: all ? AW.showFewer : AW.showAll,
                expanded: all,
                onPress: () => setAll(!all),
              }
            : null
        }
        kit={kit}
        testID={`${testID}.allergies`}
      />
      <ChipGroup
        title={NW.diet}
        hint={NW.dietHint}
        codes={DIETS}
        nameOf={NW.dietName}
        ticked={needs.diet}
        onTick={(code) => onChange({ ...needs, diet: toggled(needs.diet, code) })}
        other={{
          field: 'otherDiet',
          label: NW.whichDiet,
          value: needs.otherDiet,
          onChange: (otherDiet) => onChange({ ...needs, otherDiet }, 'otherDiet'),
        }}
        kit={kit}
        testID={`${testID}.diet`}
      />
      <ChipGroup
        title={NW.access}
        hint={NW.accessHint}
        codes={ACCESS}
        nameOf={NW.accessName}
        ticked={needs.access}
        onTick={(code) => onChange({ ...needs, access: toggled(needs.access, code) })}
        other={{
          field: 'otherAccess',
          label: NW.whatElse,
          value: needs.otherAccess,
          onChange: (otherAccess) => onChange({ ...needs, otherAccess }, 'otherAccess'),
        }}
        kit={kit}
        testID={`${testID}.access`}
      />
    </View>
  );
}

function ChipGroup<T extends string>({
  title,
  hint,
  codes,
  nameOf,
  ticked,
  onTick,
  allergy = false,
  other,
  more = null,
  kit,
  testID,
}: {
  title: string;
  hint: string;
  codes: readonly T[];
  nameOf: (code: T) => string;
  ticked: readonly T[];
  onTick: (code: T) => void;
  allergy?: boolean;
  other: {
    field: Exclude<NeedsField, 'note'>;
    label: string;
    value: string;
    onChange: (value: string) => void;
  };
  more?: { label: string; expanded: boolean; onPress: () => void } | null;
  kit: FieldKit;
  testID: string;
}) {
  const otherOn = ticked.includes('other' as T);
  const field: RefObject<TextInputInstance | null> = kit.refs[other.field];
  const tick = useOtherCursor(otherOn, field, onTick);
  const error = kit.errors[other.field]?.line ?? null;

  return (
    <View style={styles.group}>
      <Text size={15} weight="semibold" accessibilityRole="header">
        {title}
      </Text>
      <Text size={14} style={styles.secondary}>
        {hint}
      </Text>
      <View style={styles.chips}>
        {codes.map((code) => (
          <Chip
            key={code}
            label={nameOf(code)}
            group={title}
            on={ticked.includes(code)}
            allergy={allergy}
            onPress={() => tick(code)}
            testID={`${testID}.${code}`}
          />
        ))}
        {more != null && (
          <Pressable
            onPress={more.onPress}
            style={({ pressed }) => [styles.more, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ expanded: more.expanded }}
            accessibilityLabel={`${more.label}, ${title}`}
            testID={`${testID}.more`}
          >
            <Text size={15} weight="semibold" accessible={false} style={styles.accent}>
              {more.label}
            </Text>
          </Pressable>
        )}
      </View>
      {otherOn && (
        <View ref={kit.shown(other.field)} collapsable={false} style={styles.otherBox}>
          <Field label={other.label} error={error} errorAttempt={kit.attempt}>
            <TextField
              ref={field}
              value={other.value}
              wrong={error != null}
              onChangeText={other.onChange}
              onBlur={() => kit.onLeave(other.field)}
              accessibilityLabel={other.label}
              testID={`${testID}.otherText`}
            />
          </Field>
        </View>
      )}
    </View>
  );
}

function Chip({
  label,
  group,
  on,
  allergy,
  onPress,
  testID,
}: {
  label: string;
  group: string;
  on: boolean;
  allergy: boolean;
  onPress: () => void;
  testID: string;
}) {
  const ink = !on ? tokens.colorInk : allergy ? tokens.colorBrokenText : tokens.colorAccentText;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        on && (allergy ? styles.chipAllergy : styles.chipOn),
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${label}, ${group}`}
      testID={testID}
    >
      {on && <Glyph name="tick" size={15} ink={ink} weight={2.8} />}
      <Text
        size={15}
        weight={on ? 'semibold' : 'medium'}
        accessible={false}
        style={[styles.chipWords, { color: ink }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function PrivateNote({
  note,
  onChange,
  kit,
  testID,
}: {
  note: string;
  onChange: (note: string) => void;
  kit: FieldKit;
  testID: string;
}) {
  const { attempt, errors, inputOf, onLeave, shown } = kit;
  const error = errors.note?.line ?? null;
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);

  return (
    <Shown refTo={shown('note')}>
      <Card icon="lock" heading={NW.privateNote}>
        <Text size={14} style={styles.secondary}>
          {NW.noteHint}
        </Text>
        <View
          ref={box}
          {...watch}
          onBlur={() => {
            watch.onBlur();
            onLeave('note');
          }}
          style={styles.shown}
        >
          <NoteBox
            ref={inputOf('note')}
            value={note}
            wrong={error != null}
            onChangeText={onChange}
            accessibilityLabel={NW.privateNote}
            testID={testID}
          />
          {error != null && <FieldError message={error} attempt={attempt} />}
          <Count count={lengthOf(note)} most={NOTE_MOST} />
        </View>
      </Card>
    </Shown>
  );
}

/** A companion as one compact row: the name, then their own needs; the private note is never shown on it. */
export function CompanionSummary({ name, needs }: { name: string; needs: Needs }) {
  return (
    <View style={styles.person}>
      <Text size={17} accessible={false}>
        {name}
      </Text>
      <SavedChips needs={needs} />
    </View>
  );
}

export function SavedChips({ needs }: { needs: Needs }) {
  const chips = [
    ...allergyNames(needs).map((word) => ({ word, allergy: true })),
    ...[...dietNames(needs), ...accessNames(needs)].map((word) => ({ word, allergy: false })),
  ];
  if (chips.length === 0) return null;

  return (
    <View style={styles.saved}>
      {chips.map(({ word, allergy }) => (
        <View
          key={`${allergy}.${word}`}
          style={[styles.savedChip, allergy && styles.savedAllergy]}
          {...hidden}
        >
          {allergy && <Glyph name="alert" size={13} ink={tokens.colorBrokenText} weight={2.4} />}
          <Text
            size={13}
            weight="semibold"
            accessible={false}
            style={[styles.chipWords, allergy ? styles.broken : styles.secondary]}
          >
            {word}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function spokenNeeds(needs: Needs): string {
  return needsChips(needs)
    .filter((chip) => chip.kind !== 'note')
    .map((chip) => chip.word)
    .join(', ');
}

/** sc-190497's recovery on this form: where the one submission stands, only the ways that cannot add a second guest, and what was sent. */
export function HeldGuest({
  check,
  sent,
  phone,
  resends,
  onCheckAgain,
  onSendAgain,
  onAnswer,
}: {
  check: SaveCheck;
  sent: GuestDraft;
  phone: string | null;
  resends: boolean;
  onCheckAgain: () => void;
  onSendAgain: () => void;
  onAnswer: (answer: CheckAnswer) => void;
}) {
  const waiting = check === 'checking' || check === 'resending';
  const name = sent.name.trim();
  const busy = check === 'resending' ? say.sendingAgain(name) : say.checking(name);
  useReadOut(waiting ? busy : null);

  return (
    <>
      {waiting ? (
        <View style={styles.card} testID="addGuest.checking">
          <View
            style={styles.busy}
            accessible
            accessibilityRole="progressbar"
            accessibilityState={{ busy: true }}
            accessibilityLabel={busy}
          >
            <TurningMark side={18} />
            <Text size={16} weight="semibold" accessible={false} style={styles.grow}>
              {busy}
            </Text>
          </View>
          <Text size={14} style={styles.secondary}>
            {W.checkingLine}
          </Text>
        </View>
      ) : (
        <Amber title={say.unconfirmed(name)} testID="addGuest.unconfirmed">
          <AmberLine text={W.unconfirmedLine} />
          {resends && <AmberLine text={W.sendAgainLine} />}
          {resends ? (
            <AmberChoices
              primary
              first={{
                label: W.checkAgain,
                onPress: onCheckAgain,
                testID: 'addGuest.checkAgain',
              }}
              second={{ label: W.sendAgain, onPress: onSendAgain, testID: 'addGuest.sendAgain' }}
            />
          ) : (
            <View style={styles.one}>
              <Pill
                label={W.checkAgain}
                height={tokens.sizeHit}
                full={false}
                onPress={onCheckAgain}
                testID="addGuest.checkAgain"
              />
            </View>
          )}
        </Amber>
      )}
      <WhatYouSent sent={sent} phone={phone} />
      {waiting && (
        <DemoOnly title={W.checkDemoTitle}>
          {(
            [
              ['added', W.answerAdded],
              ['refused', W.answerRefused],
              ['unknown', W.answerUnknown],
            ] as const
          ).map(([answer, label]) => (
            <Pill
              key={answer}
              label={label}
              kind="secondary"
              height={tokens.sizeHit}
              onPress={() => onAnswer(answer)}
              testID={`addGuest.answer.${answer}`}
            />
          ))}
        </DemoOnly>
      )}
    </>
  );
}

function SentRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.pair} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text size={14} accessible={false} style={styles.secondary}>
        {label}
      </Text>
      <Text size={17} accessible={false}>
        {value}
      </Text>
    </View>
  );
}

function WhatYouSent({ sent, phone }: { sent: GuestDraft; phone: string | null }) {
  const note = sent.needs.note.trim();

  return (
    <Card icon="clipboard" heading={W.whatYouSent}>
      {sentRows(sent, phone).map(([label, value]) => (
        <SentRow key={label} label={label} value={value} />
      ))}
      {spokenNeeds(sent.needs) !== '' && (
        <View
          style={styles.person}
          accessible
          accessibilityLabel={`${NW.needs}, ${spokenNeeds(sent.needs)}`}
        >
          <Text size={14} accessible={false} style={styles.secondary}>
            {`${NW.needs} · ${needsNoted(sent.needs)}`}
          </Text>
          <SavedChips needs={sent.needs} />
        </View>
      )}
      {note !== '' && <SentRow label={NW.privateNote} value={note} />}
      {sent.companions.length > 0 && (
        <View style={styles.person}>
          <Text size={14} style={styles.secondary}>
            {W.companions}
          </Text>
          {sent.companions.map((one) => (
            <View key={one.key} style={styles.person}>
              <View
                accessible
                accessibilityLabel={[rowName(one.name, sent.name), spokenNeeds(one.needs)]
                  .filter((words) => words !== '')
                  .join(', ')}
              >
                <CompanionSummary name={rowName(one.name, sent.name)} needs={one.needs} />
              </View>
              {one.needs.note.trim() !== '' && (
                <SentRow label={NW.privateNote} value={one.needs.note.trim()} />
              )}
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  broken: { color: tokens.colorBrokenText },
  figures: { color: tokens.colorInkSecondary, fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  hairline: { height: 1, backgroundColor: tokens.colorBorder },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  tile: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: tokens.colorAccent,
  },
  pick: {
    ...fieldStyles.input,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  way: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  groups: { gap: tokens.spaceXxl },
  group: { gap: tokens.spaceXs },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceXs,
  },
  chip: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  chipAllergy: { borderColor: tokens.colorBroken, backgroundColor: tokens.colorBrokenTint },
  chipWords: { flexShrink: 1 },
  more: { minHeight: tokens.sizeHit, justifyContent: 'center', paddingHorizontal: tokens.spaceSm },
  shown: { gap: tokens.spaceSm },
  otherBox: { paddingTop: tokens.spaceSm },
  person: { gap: 6 },
  pair: { gap: 2 },
  saved: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  savedChip: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
  },
  savedAllergy: { backgroundColor: tokens.colorBrokenTint },
  busy: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center', gap: 10 },
  one: { flexDirection: 'row', marginTop: 4 },
});
