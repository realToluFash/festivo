import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { tokens } from '../../theme/tokens.ts';

import { useFocusedFieldInSight } from '../focusedFieldInSight.ts';
import { scrollLaidOut } from '../keyboardWatch.ts';
import { useWindowOrigin } from '../Screen.tsx';
import { RevealContext, useReveal } from './SeatingReveal.tsx';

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
        removeClippedSubviews={false}
        scrollEventThrottle={16}
        onLayout={(event) => {
          if (scroller.current != null) {
            scrollLaidOut(scroller.current, event.nativeEvent.layout.height);
          }
          sight.resized();
        }}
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
