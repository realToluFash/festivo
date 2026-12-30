import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Wording } from '../WholeLine.tsx';
import { FilledButton } from './GuestListParts.tsx';
import { useListWords } from './GuestListSpeech.tsx';

export const STOPS_HERE = 'Check-in is not part of this demo.';

/** The door has no demo yet, so the button says before a press that it leads nowhere (sc-190518, GL-11). */
export function CheckInButton({ full, onElse }: { full: boolean; onElse: (what: string) => void }) {
  const { WORDS } = useListWords();

  return (
    <View style={full ? styles.under : styles.beside}>
      <FilledButton
        label={WORDS.checkIn}
        said={`${WORDS.checkIn}. ${STOPS_HERE}`}
        glyph="tick"
        full={full}
        onPress={() => onElse(WORDS.checkIn)}
        testID="demo.guestList.checkIn"
      />
      <View
        style={styles.line}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="demo.guestList.checkInStops"
      >
        <Wording size={14} line={1.35} ink={tokens.colorInkSecondary}>
          {STOPS_HERE}
        </Wording>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  under: { gap: tokens.spaceXs },
  beside: {
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXs,
  },
  line: { flexShrink: 1, minWidth: 0, maxWidth: '100%' },
});
