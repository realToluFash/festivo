import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { NameText } from '../../components/SummaryRows.tsx';
import { addressRuns } from '../../kit/addressBreaks.ts';
import { CONTROL_TEXT_SIZE } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { fieldLabel } from '../addGuest/guestFormRules.ts';
import { PICKED_TEXT_SIZE } from '../addingGuests/AddingGuestsFormParts.tsx';
import { useSpeech } from '../addingGuests/AddingGuestsSpeech.tsx';
import type { Say } from '../addingGuests/addingGuestsWords.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { PillWords, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { type Compared, type Side, chosenOf, valueLines } from './editGuestRules.ts';
import { editSays } from './editGuestWords.ts';
import type { EditForm } from './useEditGuest.ts';

const LABELS: Partial<Record<Compared, string>> = {
  group: 'guestGroups.group',
  language: 'language.label',
  allergies: 'guestNeeds.allergies',
  diet: 'guestNeeds.diet',
  access: 'guestNeeds.access',
  companions: 'guestList.companionsTitle',
};

const PICKED: ReadonlySet<Compared> = new Set(['group', 'language', 'companions']);

export function comparedLabel(t: Say, field: Compared): string {
  const key = LABELS[field];

  return key == null ? fieldLabel(t, field) : t(key);
}

/** Under a field both hosts changed: their saved value with a way to take it or keep what is typed, and then what was chosen. */
export function Compare({ form, field }: { form: EditForm; field: Compared }) {
  const { t } = useSpeech();
  const mark = useMarkSize(16);
  const stacked = useStacked();
  const words = useRef<ViewInstance>(null);
  const pressed = useRef(false);
  const conflict = form.conflicts.find((one) => one.field === field);
  const side = conflict == null ? null : chosenOf(conflict, form.draft);
  useEffect(() => {
    if (!pressed.current) return undefined;
    pressed.current = false;
    const settled = setTimeout(() => moveScreenReaderFocus(words.current), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [side]);
  if (conflict == null) return null;

  const label = comparedLabel(t, field);
  const said = (from: typeof form.draft) =>
    valueLines(t, from, field).join('; ') || editSays(t, 'empty');
  const theirs = valueLines(t, conflict.theirs, field);
  const size = PICKED.has(field) ? PICKED_TEXT_SIZE : CONTROL_TEXT_SIZE;
  const testID = `demo.editGuest.${field}`;
  const choose = (next: Side | null) => () => {
    pressed.current = true;
    if (next == null) form.askAgain(field);
    else form.choose(field, next);
  };

  if (side != null) {
    const choice = editSays(t, side === 'theirs' ? 'usingTheirs' : 'keepingMine');

    return (
      <View
        style={[styles.box, stacked ? styles.stacked : styles.settled]}
        testID={`${testID}.chosen`}
      >
        <View
          ref={words}
          accessible
          accessibilityLabel={editSays(t, 'chosenSaid', {
            field: label,
            choice,
            value: said(form.draft),
          })}
          style={styles.choice}
        >
          <KitMark name="tick" size={mark} ink={tokens.colorAccent} weight={2.8} />
          <Wording size={15} line={1.35} weight="semibold" style={styles.shrink}>
            {choice}
          </Wording>
        </View>
        <Way
          label={editSays(t, 'change')}
          spoken={editSays(t, 'changeSaid', { field: label })}
          onPress={choose(null)}
          testID={`${testID}.change`}
        />
      </View>
    );
  }

  return (
    <View style={styles.box} testID={testID}>
      <View
        ref={words}
        accessible
        accessibilityLabel={editSays(t, 'compared', {
          field: label,
          mine: said(form.draft),
          theirs: said(conflict.theirs),
        })}
        style={styles.value}
      >
        <Wording size={13} line={1.3} weight="semibold" ink={tokens.colorInkSecondary}>
          {editSays(t, 'theirs')}
        </Wording>
        {theirs.length === 0 ? (
          <Wording size={size} line={1.35} ink={tokens.colorInkSecondary}>
            {editSays(t, 'empty')}
          </Wording>
        ) : (
          theirs.map((line, at) => (
            <Saved key={at} size={size}>
              {line}
            </Saved>
          ))
        )}
      </View>
      <View style={styles.ways}>
        <Way
          label={editSays(t, 'useThis')}
          spoken={editSays(t, 'useSaid', { field: label, value: said(conflict.theirs) })}
          onPress={choose('theirs')}
          testID={`${testID}.use`}
        />
        <Way
          label={t('guestList.keepMine')}
          spoken={editSays(t, 'keepSaid', { field: label, value: said(form.draft) })}
          onPress={choose('mine')}
          testID={`${testID}.keep`}
        />
      </View>
    </View>
  );
}

/** At the size of the field above it, so the two compare; an address wraps rather than step down. */
function Saved({ size, children }: { size: number; children: string }) {
  if (addressRuns(children) == null)
    return (
      <Wording size={size} line={1.35}>
        {children}
      </Wording>
    );

  return (
    <NameText
      name={children}
      size={size}
      wholeLines={1.35}
      accessible={false}
      style={{ color: tokens.colorInk }}
    />
  );
}

function Way({
  label,
  spoken,
  onPress,
  testID,
}: {
  label: string;
  spoken: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.way, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      testID={testID}
    >
      <View style={styles.pill}>
        <PillWords size={14} line={1.2} weight="semibold" ink={tokens.colorAccent}>
          {label}
        </PillWords>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  shrink: { flexShrink: 1 },
  box: {
    marginTop: 4,
    paddingTop: 8,
    paddingBottom: 4,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: 12,
    backgroundColor: tokens.colorRowSelected,
    boxShadow: `inset 3px 0 0 ${tokens.colorAccent}`,
  },
  settled: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    paddingTop: 4,
  },
  stacked: { alignItems: 'flex-start' },
  choice: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  value: { gap: 1 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  way: { minHeight: 44, maxWidth: '100%', justifyContent: 'center' },
  pill: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
});
