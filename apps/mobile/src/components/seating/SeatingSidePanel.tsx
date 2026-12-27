import { type ReactNode, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { RevealContext, useReveal } from './SeatingReveal.tsx';

export function SeatingSidePanel({
  children,
  dock,
  testID,
}: {
  children: ReactNode;
  dock?: { colourField: ReactNode; buttons: ReactNode; keyboardCover: number } | undefined;
  testID?: string;
}) {
  const { scroller: sideScroll, onScroll, reveal } = useReveal(0);
  const [nameHeight, setNameHeight] = useState(0);
  const [nameContentHeight, setNameContentHeight] = useState(0);
  const docked = dock != null && dock.keyboardCover > 0;
  const nameOverflow = Math.max(0, nameContentHeight - nameHeight);

  useEffect(() => {
    if (docked) sideScroll.current?.scrollTo({ y: nameOverflow, animated: false });
  }, [docked, nameOverflow, sideScroll]);

  return (
    <RevealContext.Provider value={reveal}>
      <ScrollView
        ref={sideScroll}
        style={docked ? styles.pinned : styles.grow}
        contentContainerStyle={docked ? styles.pinnedInside : styles.panelInside}
        scrollEnabled={!docked || nameOverflow > 1}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={dock == null}
        onLayout={(event) => setNameHeight(event.nativeEvent.layout.height)}
        onContentSizeChange={(_, height) => setNameContentHeight(height)}
        testID={testID}
      >
        {children}
      </ScrollView>
      {docked && (
        <>
          <ScrollView
            style={styles.colourScroll}
            contentContainerStyle={styles.colourInside}
            keyboardShouldPersistTaps="handled"
            testID="seating.section.colourScroll"
          >
            {dock.colourField}
          </ScrollView>
          <View
            style={[styles.dock, { marginBottom: dock.keyboardCover }]}
            testID="seating.section.dock"
          >
            {dock.buttons}
          </View>
        </>
      )}
    </RevealContext.Provider>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  panelInside: { padding: tokens.spaceXl, paddingBottom: tokens.space6xl * 2 },
  pinned: { flexGrow: 0, flexShrink: 1 },
  pinnedInside: { padding: tokens.spaceXl, paddingBottom: 14 },
  colourScroll: { flex: 1, minHeight: tokens.sizeHit * 2 },
  colourInside: { gap: 14, paddingHorizontal: tokens.spaceXl, paddingBottom: tokens.spaceXl },
  dock: {
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
});
