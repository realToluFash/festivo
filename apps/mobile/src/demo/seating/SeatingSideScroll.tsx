import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { RevealContext, useReveal } from '../../components/seating/SeatingReveal.tsx';

/** The side panel on an iPad on its side, spaced as the app's SeatingSidePanel, which cannot reveal: a picked party's Access needs scroll into view here (sc-202198, #203769). */
export function SeatingSideScroll({ children }: { children: ReactNode }) {
  const { scroller, onScroll, reveal } = useReveal(0);
  return (
    <RevealContext.Provider value={reveal}>
      <ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={styles.panel}
        contentContainerStyle={styles.inside}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        testID="seating.sidePanel"
      >
        {children}
      </ScrollView>
    </RevealContext.Provider>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minWidth: 0 },
  inside: { padding: tokens.spaceXl, paddingBottom: tokens.space6xl * 2 },
});
