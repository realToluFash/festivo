import { type ReactNode, type Ref, useContext, useRef, useState } from 'react';
import { findNodeHandle, StyleSheet, type ViewInstance } from 'react-native';

import {
  RetryFocusView,
  screenReaderFocusModule,
} from '../../modules/screen-reader-focus/index.ts';
import { OfflineBandMeasure } from './OfflineScrollHold.tsx';
import { useUnderTabs } from './underTabs.ts';

function holdKeys(retry: ViewInstance | null): Promise<void> | null {
  if (RetryFocusView == null || retry == null || !retry.isConnected) return null;
  const tag = findNodeHandle(retry);

  return tag == null ? null : (screenReaderFocusModule?.holdRetryFocus?.(tag) ?? null);
}

export function useRetryFocus(onRetry: () => void): {
  asked: number;
  retry: () => void;
  retryRef: Ref<ViewInstance>;
} {
  const retryRef = useRef<ViewInstance>(null);
  const [asked, setAsked] = useState(0);
  const ask = () => {
    setAsked((n) => n + 1);
    onRetry();
  };

  return {
    asked,
    retryRef,
    // The keys leave Try again before the retry removes it: Android would send them to the top of the page.
    retry: () => {
      const held = holdKeys(retryRef.current);
      if (held == null) ask();
      else void held.then(ask, ask);
    },
  };
}

/** Keeps an Android keyboard's focus here while a pressed Try again loads, then puts it on the Try again that returns, the card's first row that opens something, or the next control after the card (sc-223664). Keys moved on meanwhile stay, and the page scrolls no further than shows them clear of the offline band and the tab bar (sc-225158). */
export function RetryFocus({
  children,
  ...answer
}: {
  asked: number;
  pending: boolean;
  retryId: string;
  cardId: string;
  rowPrefix: string;
  children: ReactNode;
}) {
  const topInset = useContext(OfflineBandMeasure)?.inset ?? 0;
  const bottomInset = useUnderTabs();
  if (RetryFocusView == null) return children;

  return (
    <RetryFocusView
      {...answer}
      topInset={topInset}
      bottomInset={bottomInset}
      style={answer.asked > 0 && styles.kept}
    >
      {children}
    </RetryFocusView>
  );
}

const styles = StyleSheet.create({
  // Android takes focus from a view that shrinks to nothing.
  kept: { minHeight: 1 },
});
