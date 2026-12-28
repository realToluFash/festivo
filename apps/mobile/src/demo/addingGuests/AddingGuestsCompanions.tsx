import { MOST_COMPANIONS } from '@soirely/domain';
import { Fragment, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  type NeedChip,
  chipsOf,
  companionWords,
  mayAddCompanion,
} from '../addGuest/guestFormRules.ts';
import { removedLine } from '../addGuest/guestFormWords.ts';
import type { GuestForm } from '../addGuest/useGuestForm.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { AllergyChip, GroupChip } from '../guestList/GuestListParts.tsx';
import {
  Chevron,
  Hairline,
  Mark,
  PillWords,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';
import { FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const ADD = 'add';

/** The people the guest brings, each a row that opens their own sheet, with the last one removed under the card until something settles it. */
export function CompanionsCard({
  form,
  onFrom,
}: {
  form: GuestForm;
  onFrom: (from: ViewInstance | null) => void;
}) {
  const { t } = useSpeech();
  const { items, removed } = form.draft.companions;
  const parts = useRef(new Map<number | typeof ADD, ViewInstance>());
  const strip = useRef<TextHandle>(null);
  const stacked = useStacked();
  const keep = (key: number | typeof ADD, view: ViewInstance | null) => {
    if (view == null) parts.current.delete(key);
    else parts.current.set(key, view);
  };
  const heardNext = (next: () => ScreenReaderTarget | null | undefined) =>
    setTimeout(() => moveScreenReaderFocus(next() ?? null), SETTLED_MS);
  const open = (at: number | null, from: number | typeof ADD) => {
    onFrom(parts.current.get(from) ?? null);
    form.openCompanion(at);
  };

  return (
    <View>
      <PlainCard rows>
        <FormHeading glyph="users" title={t('guestList.companionsTitle')} />
        <View style={styles.rows}>
          {items.map((one, at) => {
            const words = companionWords(t, form.draft.fullName, items, at);

            return (
              <Fragment key={one.key}>
                <Companion
                  ref={(view) => keep(one.key, view)}
                  words={words}
                  chips={chipsOf(t, one.needs)}
                  onPress={() => open(at, one.key)}
                  onRemove={() => {
                    form.removeCompanion(at);
                    heardNext(() => strip.current);
                  }}
                  testID={`demo.addingGuests.form.companion.${at + 1}`}
                />
                <Hairline />
              </Fragment>
            );
          })}
          {mayAddCompanion(form.draft.companions) ? (
            <AddRow ref={(view) => keep(ADD, view)} onPress={() => open(null, ADD)} />
          ) : (
            <View style={styles.most} testID="demo.addingGuests.form.companions.most">
              <Wording size={15} line={1.4} ink={tokens.colorInkSecondary} accessible>
                {t('guestList.mostCompanions', { most: MOST_COMPANIONS })}
              </Wording>
            </View>
          )}
        </View>
      </PlainCard>
      {removed != null && (
        <View
          style={[styles.strip, stacked && styles.stripStacked]}
          testID="demo.addingGuests.form.companions.removed"
        >
          <Wording
            ref={strip}
            size={15}
            line={1.35}
            accessible
            style={stacked ? null : styles.grow}
          >
            {removedLine(t, removed.name)}
          </Wording>
          <Pressable
            onPress={() => {
              form.undo();
              heardNext(() => parts.current.get(removed.item.key));
            }}
            style={({ pressed }) => [styles.undo, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${t('toast.undo')}, ${removedLine(t, removed.name)}`}
            testID="demo.addingGuests.form.companions.undo"
          >
            <PillWords size={15} line={1.2} weight="semibold" ink={tokens.colorAccent}>
              {t('toast.undo')}
            </PillWords>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** One person's needs as the guest list draws them, wherever the form only shows them. */
export function NeedChips({ chips }: { chips: readonly NeedChip[] }) {
  if (chips.length === 0) return null;

  return (
    <View style={styles.chips}>
      {chips.map(({ allergy, words }) =>
        allergy ? (
          <AllergyChip key={`allergy.${words}`} word={words} />
        ) : (
          <GroupChip key={words} word={words} />
        ),
      )}
    </View>
  );
}

export function chipsSaid(name: string, chips: readonly NeedChip[]): string {
  return [name, ...chips.map(({ words }) => words)].join(', ');
}

function Companion({
  words,
  chips,
  onPress,
  onRemove,
  ref,
  testID,
}: {
  words: { shown: string; remove: string; named: boolean };
  chips: readonly NeedChip[];
  onPress: () => void;
  onRemove: () => void;
  ref: (view: ViewInstance | null) => void;
  testID: string;
}) {
  const remove = useMarkSize(22);
  const stacked = useStacked();

  return (
    <View style={[styles.row, stacked && styles.rowStacked]}>
      <Pressable
        ref={ref}
        onPress={onPress}
        style={({ pressed }) => [
          styles.person,
          chips.length > 0 && !stacked && styles.personNoted,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={chipsSaid(words.shown, chips)}
        testID={testID}
      >
        <View style={styles.name}>
          <Wording size={17} ink={words.named ? tokens.colorInk : tokens.colorInkSecondary}>
            {words.shown}
          </Wording>
          {!stacked && <NeedChips chips={chips} />}
        </View>
        <Chevron />
      </Pressable>
      <Pressable
        onPress={onRemove}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={words.remove}
        testID={`${testID}.remove`}
      >
        <KitMark name="minusRound" size={remove} ink={tokens.colorInkSecondary} weight={2} />
      </Pressable>
      {stacked && chips.length > 0 && (
        <Pressable accessible={false} onPress={onPress} style={styles.chipsUnder}>
          <NeedChips chips={chips} />
        </Pressable>
      )}
    </View>
  );
}

function AddRow({
  ref,
  onPress,
}: {
  ref: (view: ViewInstance | null) => void;
  onPress: () => void;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(20);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.add, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('guestList.addCompanion')}
      testID="demo.addingGuests.form.companions.add"
    >
      <Mark name="plus" size={mark} ink={tokens.colorAccent} weight={2.4} />
      <Wording size={17} weight="semibold" ink={tokens.colorAccent} style={styles.grow}>
        {t('guestList.addCompanion')}
      </Wording>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  rows: { paddingTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowStacked: { flexWrap: 'wrap' },
  chipsUnder: { width: '100%', paddingBottom: 10 },
  person: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  personNoted: { minHeight: 64 },
  name: { flex: 1, minWidth: 0, gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  remove: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
  add: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  most: { paddingVertical: 14 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
    paddingVertical: 2,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: BOARD.colorTrackStrip,
  },
  stripStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingTop: 10 },
  undo: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
});
