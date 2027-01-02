import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useMeasuredAt } from '../../components/Title.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import { HELPER_SIZE, Helper, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Mark, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** Whether `words` take one line of a field's help at the default text size, whatever the device's is. Until they are measured, as the boards draw it in English, or `unmeasured`. */
export function useFitsHelper(
  words: string,
  unmeasured?: boolean,
): { fits: boolean; measure: ReactNode } {
  const portrait = useShellLayout() === 'portrait';
  const upright = unmeasured ?? portrait;
  const [room, setRoom] = useState(0);
  const {
    widths: [wide],
    measure,
  } = useMeasuredAt(HELPER_SIZE, [words], undefined, 'regular');

  return {
    fits: wide == null || room === 0 ? upright : wide <= room,
    measure: (
      <View
        style={styles.room}
        pointerEvents="none"
        onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      >
        {measure}
      </View>
    ),
  };
}

export interface Guidance {
  words: string;
  /** What its tip is called, by the field it helps with. */
  of: string;
  startsOpen?: boolean;
  /** Its mark ends a row 44 high or more, and not a label's line. */
  atRowEnd?: boolean;
  onOpen?: () => void;
  testID: string;
}

/** A field's guidance: a line of its own where it takes only one, and otherwise a tip, marked at the field's label. The tip pushes what follows down, so it hides neither the field nor what is typed in it. */
export function useGuidance(guidance: Guidance | null): {
  help: string | null;
  mark: ReactNode;
  tip: ReactNode;
} {
  const { t } = useSpeech();
  const words = guidance?.words ?? '';
  const [open, setOpen] = useState(guidance?.startsOpen === true);
  const { fits, measure } = useFitsHelper(words, false);
  const size = useMarkSize(18);
  useReadOut(open && !fits ? words : null, { interrupts: true });
  if (guidance == null) return { help: null, mark: null, tip: null };
  if (fits) return { help: words, mark: null, tip: measure };

  return {
    help: null,
    mark: (
      <Pressable
        onPress={() => {
          if (!open) guidance.onOpen?.();
          setOpen(!open);
        }}
        style={({ pressed }) => [
          styles.mark,
          !guidance.atRowEnd && styles.markAtLabel,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={formSays(t, 'helpWith', { field: guidance.of })}
        accessibilityState={{ expanded: open }}
        testID={guidance.testID}
      >
        <Mark
          name="info"
          size={size}
          ink={open ? tokens.colorAccent : tokens.colorInkSecondary}
          weight={2}
        />
      </Pressable>
    ),
    tip: (
      <>
        {open && (
          <View style={styles.tip} testID={`${guidance.testID}.words`}>
            <Wording size={15} line={1.45} accessible>
              {words}
            </Wording>
          </View>
        )}
        {measure}
      </>
    ),
  };
}

/** The line under Full name, 44 high from the box's lower edge, so that the mark's touch area is wholly under the box. At the accessibility sizes the tip stands under the line, where over the next field it would hide all of it. */
export function NameTip({ open, onOpen }: { open: boolean; onOpen: (open: boolean) => void }) {
  const { t } = useSpeech();
  const mark = useMarkSize(18);
  const stacked = useStacked();
  const tip = formSays(t, 'sendsNothing');
  useReadOut(open ? tip : null, { interrupts: true });

  return (
    <View style={!stacked && styles.close}>
      <View style={styles.line}>
        <View style={styles.words}>
          <Helper whole>{formSays(t, 'nameEnough')}</Helper>
        </View>
        <Pressable
          onPress={() => onOpen(!open)}
          style={({ pressed }) => [styles.mark, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={formSays(t, 'nameTip')}
          accessibilityState={{ expanded: open }}
          testID="demo.addingGuests.form.tip"
        >
          <Mark
            name="info"
            size={mark}
            ink={open ? tokens.colorAccent : tokens.colorInkSecondary}
            weight={2}
          />
        </Pressable>
      </View>
      {open && (
        // A press here is aimed at Greet as, which it covers: the field takes it, and that closes the tip.
        <View
          style={[styles.tip, stacked ? styles.tipUnder : styles.tipOver]}
          pointerEvents="none"
          testID="demo.addingGuests.form.tip.words"
        >
          <Wording size={15} line={1.45} accessible>
            {tip}
          </Wording>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  room: { position: 'absolute', left: 0, right: 0, top: 0, height: 0 },
  close: { marginTop: -6, marginBottom: -12 },
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, minWidth: 0 },
  mark: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -13,
  },
  /** 44 each way to touch, in the room over the label and against the box under it. */
  markAtLabel: { marginTop: -12, marginBottom: -6, marginRight: 0, marginLeft: -5 },
  tipOver: { position: 'absolute', right: -4, top: 38, width: 264, maxWidth: '100%' },
  tipUnder: { marginTop: 4 },
  tip: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 12px 32px rgba(13,13,18,0.18)',
  },
});
