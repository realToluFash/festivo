import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { afterMount } from '../../components/afterMount.ts';
import { CONVERSATION_SIDE } from '../../components/messages/ConversationScroll.tsx';
import { bottomScrollOffset } from '../../layout/scrollOffset.ts';
import { tokens } from '../../theme/tokens.ts';
import { composerInView } from './conversationTextSizeRules.ts';

/** ConversationScroll with what sc-193359 adds to the one scroll: while Write your answer has the keys up, the keys coming up and every change to the composer's height bring its foot back to the foot of the area above the keys, so the line being typed and Send stay in view. Scrolling away leaves it where the host put it until the next change to that height: a re-render or the composer moving down the content does not pull it back. `viewport` hears the scroll's visible height, which the screen uses to cap the field. */
export function TypingScroll({
  whole,
  typing,
  header,
  reply,
  children,
  viewport: heardViewport,
  testID,
}: {
  whole: boolean;
  typing: boolean;
  header: ReactNode;
  reply: ReactNode;
  children: ReactNode;
  viewport: (height: number) => void;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const shown = useRef(0);
  const transcriptFoot = useRef<number | null>(null);
  const composer = useRef<{ y: number; height: number } | null>(null);
  const initialPositionKept = useRef(false);
  const cancelLanding = useRef<(() => void) | null>(null);
  const cancelKeep = useRef<(() => void) | null>(null);
  const typingNow = useRef(typing);

  useEffect(
    () => () => {
      cancelLanding.current?.();
      cancelKeep.current?.();
    },
    [],
  );

  const keep = useCallback(() => {
    if (!whole || !typingNow.current || composer.current == null || viewport.current === 0) return;
    cancelKeep.current?.();
    cancelKeep.current = afterMount(() => {
      cancelKeep.current = null;
      const box = composer.current;
      if (box == null || scroll.current == null) return;
      const y = composerInView(box, viewport.current, shown.current);
      if (y != null) scroll.current.scrollTo({ y, animated: false });
    });
  }, [whole]);

  useEffect(() => {
    typingNow.current = typing;
    keep();
  }, [typing, keep]);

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
          heardViewport(viewport.current);
          land();
          keep();
        }}
        onContentSizeChange={land}
        onScroll={(event) => {
          shown.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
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
        {whole && (
          <View
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              const resized = composer.current?.height !== height;
              composer.current = { y, height };
              if (resized) keep();
            }}
          >
            {reply}
          </View>
        )}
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
