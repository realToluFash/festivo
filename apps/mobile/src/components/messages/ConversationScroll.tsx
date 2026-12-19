import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { scrollAsked } from '../../kit/focusBack.ts';
import { bottomScrollOffset } from '../../layout/scrollOffset.ts';
import { tokens } from '../../theme/tokens.ts';
import { afterMount } from '../afterMount.ts';

export const CONVERSATION_SIDE = tokens.spaceXxl;

export function ConversationScroll({
  whole,
  openAtReply = false,
  header,
  reply,
  children,
  testID,
}: {
  whole: boolean;
  openAtReply?: boolean;
  header: ReactNode;
  reply: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const contentHeight = useRef(0);
  const transcriptFoot = useRef<number | null>(null);
  const landingOffset = useRef<number | null>(null);
  const landed = useRef(false);
  const initialPositionKept = useRef(false);
  const cancelLanding = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelLanding.current?.(), []);

  const keepPosition = () => {
    initialPositionKept.current = true;
    landingOffset.current = null;
    cancelLanding.current?.();
    cancelLanding.current = null;
  };

  const land = () => {
    if (initialPositionKept.current || cancelLanding.current != null || viewport.current === 0)
      return;
    if (whole && (openAtReply ? contentHeight.current === 0 : transcriptFoot.current == null))
      return;
    cancelLanding.current = afterMount(() => {
      cancelLanding.current = null;
      if (initialPositionKept.current || scroll.current == null) return;
      if (!whole) {
        scroll.current.scrollToEnd({ animated: false });
        return;
      }

      const y = openAtReply
        ? Math.max(0, contentHeight.current - viewport.current)
        : bottomScrollOffset(transcriptFoot.current ?? 0, viewport.current);
      if (landingOffset.current !== y) landed.current = false;
      landingOffset.current = y;
      scroll.current.scrollTo({ y, animated: false });
    });
  };

  return (
    <>
      {!whole && header}
      <ScrollView
        ref={scroll}
        style={[styles.fill, whole && styles.reach]}
        contentContainerStyle={whole ? styles.whole : styles.pinned}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={whole ? 'interactive' : 'none'}
        onLayout={(event) => {
          viewport.current = event.nativeEvent.layout.height;
          land();
        }}
        onContentSizeChange={(_, height) => {
          contentHeight.current = height;
          land();
        }}
        onTouchStart={whole ? keepPosition : undefined}
        onScrollBeginDrag={keepPosition}
        onScroll={
          whole
            ? ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
                if (landingOffset.current == null) return;
                if (
                  openAtReply &&
                  (!scrollAsked(contentHeight.current, contentSize.height) ||
                    !scrollAsked(viewport.current, layoutMeasurement.height))
                )
                  return;
                const maxOffset = Math.max(0, contentSize.height - layoutMeasurement.height);
                const target = Math.min(landingOffset.current, maxOffset);
                if (scrollAsked(target, contentOffset.y)) landed.current = true;
                else if (!openAtReply || landed.current) keepPosition();
              }
            : undefined
        }
        scrollEventThrottle={whole ? 16 : undefined}
        testID={testID}
      >
        {whole && header}
        {whole ? (
          <View
            style={styles.transcript}
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              transcriptFoot.current = y + height;
              land();
            }}
          >
            {children}
          </View>
        ) : (
          children
        )}
        {whole && reply}
      </ScrollView>
      {!whole && reply}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  pinned: { flexGrow: 1, justifyContent: 'flex-end', gap: 14, paddingVertical: tokens.spaceMd },
  reach: { marginHorizontal: -CONVERSATION_SIDE },
  whole: {
    flexGrow: 1,
    gap: 14,
    paddingHorizontal: CONVERSATION_SIDE,
    paddingBottom: tokens.spaceMd,
  },
  transcript: { gap: 14 },
});
