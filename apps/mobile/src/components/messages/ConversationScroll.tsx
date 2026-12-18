import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { bottomScrollOffset } from '../../layout/scrollOffset.ts';
import { tokens } from '../../theme/tokens.ts';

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
  const landed = useRef(false);
  const pending = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (pending.current != null) cancelAnimationFrame(pending.current);
    },
    [],
  );

  const land = () => {
    if (landed.current || pending.current != null) return;
    if (whole && (viewport.current === 0 || transcriptFoot.current == null)) return;
    pending.current = requestAnimationFrame(() => {
      pending.current = null;
      if (landed.current || scroll.current == null) return;
      landed.current = true;
      if (whole && transcriptFoot.current != null) {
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
        style={styles.fill}
        contentContainerStyle={whole ? styles.whole : styles.pinned}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={whole ? 'interactive' : 'none'}
        onLayout={(event) => {
          viewport.current = event.nativeEvent.layout.height;
          if (whole) land();
        }}
        onContentSizeChange={land}
        onScrollBeginDrag={() => {
          landed.current = true;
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
  whole: { flexGrow: 1, gap: 14, paddingBottom: tokens.spaceMd },
  transcript: { gap: 14 },
});
