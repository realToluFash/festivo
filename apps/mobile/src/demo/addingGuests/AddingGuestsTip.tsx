import { Pressable, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import { Helper, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** The line under Full name, 44 high from the box's lower edge, so that the mark's touch area is wholly under the box. */
export function NameTip({ open, onOpen }: { open: boolean; onOpen: (open: boolean) => void }) {
  const { t } = useSpeech();
  const mark = useMarkSize(18);
  const tip = formSays(t, 'sendsNothing');
  useReadOut(open ? tip : null, { interrupts: true });

  return (
    <View style={styles.line}>
      <View style={styles.words}>
        <Helper>{formSays(t, 'nameEnough')}</Helper>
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
      {open && (
        // A press here is aimed at Greet as, which it covers: the field takes it, and that closes the tip.
        <View style={styles.tip} pointerEvents="none" testID="demo.addingGuests.form.tip.words">
          <Words size={15} line={1.45} accessible>
            {tip}
          </Words>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  line: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: -6,
    marginBottom: -12,
  },
  words: { flex: 1, minWidth: 0 },
  mark: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -13,
  },
  tip: {
    position: 'absolute',
    right: -4,
    top: 38,
    width: 264,
    maxWidth: '100%',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 12px 32px rgba(13,13,18,0.18)',
  },
});
