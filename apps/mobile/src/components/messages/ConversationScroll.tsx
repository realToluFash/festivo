import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { bottomScrollOffset } from '../../layout/scrollOffset.ts';
import { tokens } from '../../theme/tokens.ts';
import { afterMount } from '../afterMount.ts';

export const CONVERSATION_SIDE = tokens.spaceXxl;

export function ConversationScroll({
  whole,
  header,
  reply,
  children,
  testID,
}: {
  whole: boolean;
  header: ReactNode;
  reply: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const transcriptFoot = useRef<number | null>(null);
  const initialPositionKept = useRef(false);
  const cancelLanding = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelLanding.current?.(), []);

  const land = () => {
    if (initialPositionKept.current || cancelLanding.current != null || viewport.current === 0)
      return;
    if (whole && transcriptFoot.current == null) return;
    cancelLanding.current = afterMount(() => {
      cancelLanding.current = null;
      if (initialPositionKept.current || scroll.current == null) return;
      if (whole && transcriptFoot.current != null) {
        initialPositionKept.current = true;
        scroll.current.scrollTo({
          y: bottomScrollOffset(transcriptFoot.current, viewport.current),
          animated: false,
        });
      } else {
        scroll.current.scrollToEnd({ animated: false });
      }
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
        onContentSizeChange={land}
        onScrollBeginDrag={() => {
          initialPositionKept.current = true;
        }}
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
