import { type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { scrollAsked } from '../../kit/focusBack.ts';
import { SETTLED_MS } from '../../kit/keyboard.ts';
import { bottomScrollOffset } from '../../layout/scrollOffset.ts';
import { tokens } from '../../theme/tokens.ts';
import { afterMount } from '../afterMount.ts';
import { composerInView } from './conversationScrollRules.ts';
import { PushFinished } from './pushFinished.ts';
import { traceConversationLanding } from './traceConversationLanding.ts';

export const CONVERSATION_SIDE = tokens.spaceXxl;

/** In the one scroll, while `typing`, the keys coming up and every change to the reply's height bring its foot back above the keys; scrolling away leaves it until that height next changes (sc-193359). */
export function ConversationScroll({
  whole,
  openAtReply = false,
  typing = false,
  header,
  reply,
  replyLines,
  children,
  viewport: heardViewport,
  onReplyVisible,
  testID,
}: {
  whole: boolean;
  openAtReply?: boolean;
  typing?: boolean;
  header: ReactNode;
  reply: ReactNode;
  replyLines?: ReactNode;
  children: ReactNode;
  /** Hears the scroll's visible height, which caps Write your answer while typing. */
  viewport?: (height: number) => void;
  onReplyVisible?: (() => void) | undefined;
  testID?: string;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const contentHeight = useRef(0);
  const shown = useRef(0);
  const transcriptFoot = useRef<number | null>(null);
  const composer = useRef<{ y: number; height: number } | null>(null);
  const landingOffset = useRef<number | null>(null);
  const landed = useRef(false);
  const initialPositionKept = useRef(false);
  const cancelLanding = useRef<(() => void) | null>(null);
  const cancelLandingRetry = useRef<(() => void) | null>(null);
  const openingCheck = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelKeep = useRef<(() => void) | null>(null);
  const typingNow = useRef(typing);
  const pushFinished = useContext(PushFinished);

  useEffect(
    () => () => {
      cancelLanding.current?.();
      cancelLandingRetry.current?.();
      if (openingCheck.current != null) clearTimeout(openingCheck.current);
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

  const keepPosition = (event: 'onTouchStart' | 'onScrollBeginDrag' | 'onScroll') => {
    if (whole && openAtReply) {
      traceConversationLanding(event, {
        pushFinished,
        keptPosition: true,
        cancelledPendingLanding:
          cancelLanding.current != null ||
          cancelLandingRetry.current != null ||
          openingCheck.current != null,
        previousTarget: landingOffset.current,
        reportedY: shown.current,
      });
    }
    initialPositionKept.current = true;
    landingOffset.current = null;
    cancelLanding.current?.();
    cancelLanding.current = null;
    cancelLandingRetry.current?.();
    cancelLandingRetry.current = null;
    if (openingCheck.current != null) clearTimeout(openingCheck.current);
    openingCheck.current = null;
  };

  const wholeReply = whole && openAtReply;
  const waitForComposer = wholeReply && reply != null;
  const conversationEnd = useCallback(() => {
    // The composer can report its new bottom before the scroll content reports its new height.
    const box = composer.current;
    return Math.max(contentHeight.current, wholeReply && box != null ? box.y + box.height : 0);
  }, [wholeReply]);
  const land = useCallback(() => {
    if (
      initialPositionKept.current ||
      cancelLanding.current != null ||
      viewport.current === 0 ||
      (waitForComposer && (composer.current?.height ?? 0) === 0)
    ) {
      if (wholeReply) {
        traceConversationLanding('land.skip', {
          positionKept: initialPositionKept.current,
          pending: cancelLanding.current != null,
          viewport: viewport.current,
          composerHeight: composer.current?.height ?? 0,
        });
      }
      return;
    }
    const landAtEnd = !whole || openAtReply;
    if (landAtEnd ? conversationEnd() === 0 : transcriptFoot.current == null) return;
    cancelLandingRetry.current?.();
    cancelLandingRetry.current = null;
    if (wholeReply)
      traceConversationLanding('land.schedule', { pushFinished, end: conversationEnd() });
    cancelLanding.current = afterMount(() => {
      cancelLanding.current = null;
      if (initialPositionKept.current || scroll.current == null) return;

      const y = landAtEnd
        ? Math.max(0, conversationEnd() - viewport.current)
        : bottomScrollOffset(transcriptFoot.current ?? 0, viewport.current);
      if (whole) {
        if (landingOffset.current !== y) landed.current = false;
        landingOffset.current = y;
      }
      if (wholeReply) {
        traceConversationLanding('scrollTo.land', {
          requestedY: y,
          reportedY: shown.current,
          pushFinished,
        });
      }
      scroll.current.scrollTo({ y, animated: false });
      if (!wholeReply) return;
      if (pushFinished && y > 0 && openingCheck.current == null) {
        openingCheck.current = setTimeout(() => {
          openingCheck.current = null;
          const target = landingOffset.current;
          // The native view can reset after its last reported offset.
          if (target != null) {
            traceConversationLanding('scrollTo.openingCheck', {
              requestedY: target,
              reportedY: shown.current,
            });
            scroll.current?.scrollTo({ y: target, animated: false });
          }
        }, SETTLED_MS);
      }
      if (y === 0 && scrollAsked(y, shown.current)) {
        if (pushFinished) onReplyVisible?.();
        return;
      }
      const atReply = () => landed.current && scrollAsked(y, shown.current);
      // An offset reported during the push can still be reset before the page settles.
      cancelLandingRetry.current = afterMount(() => {
        cancelLandingRetry.current = null;
        if (atReply()) {
          if (pushFinished) onReplyVisible?.();
          return;
        }
        traceConversationLanding('scrollTo.retry', {
          requestedY: y,
          reportedY: shown.current,
          pushFinished,
        });
        scroll.current?.scrollTo({ y, animated: false });
        if (!pushFinished) return;
        cancelLandingRetry.current = afterMount(() => {
          cancelLandingRetry.current = null;
          if (atReply()) onReplyVisible?.();
        });
      });
    });
  }, [
    conversationEnd,
    onReplyVisible,
    openAtReply,
    pushFinished,
    waitForComposer,
    whole,
    wholeReply,
  ]);

  useLayoutEffect(() => {
    if (!wholeReply || !pushFinished) return;
    cancelLanding.current?.();
    cancelLanding.current = null;
    land();
  }, [land, pushFinished, wholeReply]);

  const linesInTranscript = replyLines != null;
  useLayoutEffect(() => {
    if (!linesInTranscript) return;
    initialPositionKept.current = false;
    land();
  }, [linesInTranscript, land]);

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
          if (wholeReply) traceConversationLanding('viewport.layout', { height: viewport.current });
          heardViewport?.(viewport.current);
          land();
          keep();
        }}
        onContentSizeChange={(_, height) => {
          contentHeight.current = height;
          if (wholeReply) traceConversationLanding('content.layout', { height });
          land();
        }}
        onTouchStart={
          whole
            ? () => {
                if (
                  !wholeReply ||
                  (pushFinished && landed.current && cancelLandingRetry.current == null)
                ) {
                  keepPosition('onTouchStart');
                } else {
                  traceConversationLanding('onTouchStart', {
                    pushFinished,
                    landed: landed.current,
                    retryPending: cancelLandingRetry.current != null,
                    keptPosition: false,
                    cancelledPendingLanding: false,
                    reportedY: shown.current,
                  });
                }
              }
            : undefined
        }
        onScrollBeginDrag={() => keepPosition('onScrollBeginDrag')}
        onScroll={
          whole
            ? ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
                shown.current = contentOffset.y;
                if (wholeReply) {
                  traceConversationLanding('scroll.report', {
                    reportedY: contentOffset.y,
                    nativeContentHeight: contentSize.height,
                    nativeViewportHeight: layoutMeasurement.height,
                    target: landingOffset.current,
                    pending: cancelLanding.current != null,
                  });
                }
                if (landingOffset.current == null) return;
                if (
                  openAtReply &&
                  (cancelLanding.current != null ||
                    contentSize.height < conversationEnd() - 1 ||
                    !scrollAsked(viewport.current, layoutMeasurement.height))
                )
                  return;
                const maxOffset = Math.max(0, contentSize.height - layoutMeasurement.height);
                const target = Math.min(landingOffset.current, maxOffset);
                if (scrollAsked(target, contentOffset.y)) {
                  landed.current = true;
                  if (openAtReply && pushFinished && cancelLandingRetry.current == null) {
                    onReplyVisible?.();
                  }
                } else if (
                  openAtReply &&
                  openingCheck.current != null &&
                  scrollAsked(0, contentOffset.y)
                ) {
                  landed.current = false;
                } else if (
                  !openAtReply ||
                  (pushFinished && landed.current && cancelLandingRetry.current == null)
                ) {
                  keepPosition('onScroll');
                } else landed.current = false;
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
        {replyLines}
        {whole && (
          <View
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              const resized = composer.current?.height !== height;
              composer.current = { y, height };
              if (wholeReply) traceConversationLanding('composer.layout', { y, height });
              if (openAtReply && !typingNow.current) land();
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
