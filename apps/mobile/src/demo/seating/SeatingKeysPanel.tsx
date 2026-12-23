import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet } from 'react-native';

import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { tokens } from '../../theme/tokens.ts';

/** The side panel on Android: with the keys up it ends at their top edge and scrolls only as far as the focused field needs, its label with it (sc-202774). */
export function SeatingKeysPanel({ cover, children }: { cover: number; children: ReactNode }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const sight = useFocusedFieldInSight(scroll, offset, origin);

  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  return (
    <ScrollView
      ref={scroll}
      style={[styles.panel, { marginBottom: cover }]}
      contentContainerStyle={styles.inside}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onLayout={sight.resized}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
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
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minWidth: 0 },
  inside: { padding: tokens.spaceXl, paddingBottom: tokens.space6xl * 2 },
});
