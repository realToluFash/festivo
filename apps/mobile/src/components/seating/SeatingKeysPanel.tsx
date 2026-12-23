import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet } from 'react-native';

import { tokens } from '../../theme/tokens.ts';

import { useFocusedFieldInSight } from '../focusedFieldInSight.ts';
import { useWindowOrigin } from '../Screen.tsx';

export function SeatingKeysPanel({ children }: { children: ReactNode }) {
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
      style={styles.panel}
      contentContainerStyle={styles.inside}
      keyboardShouldPersistTaps="handled"
      removeClippedSubviews={false}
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
