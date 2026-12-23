import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { tokens } from '../../theme/tokens.ts';
import { RevealContext, useReveal } from './SeatingReveal.tsx';

/** The side panel on Android, which the event's frame ends at the keys' top edge: it scrolls only as far as the focused field needs, its label with it (sc-202774), or a picked party's Access needs (sc-202198). */
export function SeatingKeysPanel({ children }: { children: ReactNode }) {
  const { scroller, offset, onScroll, reveal } = useReveal(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const sight = useFocusedFieldInSight(scroller, offset, origin);

  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  return (
    <RevealContext.Provider value={reveal}>
      <ScrollView
        ref={scroller}
        style={styles.panel}
        contentContainerStyle={styles.inside}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onLayout={sight.resized}
        onScroll={(event) => {
          onScroll(event);
          sight.scrolled();
        }}
        onTouchStart={() => sight.touched(true)}
        onTouchEnd={() => sight.touched(false)}
        onTouchCancel={() => sight.touched(false)}
        onScrollBeginDrag={() => sight.dragged(true)}
        onScrollEndDrag={() => sight.dragged(false)}
        onMomentumScrollBegin={() => sight.glided(true)}
        onMomentumScrollEnd={() => sight.glided(false)}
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
