import { type ReactNode, useRef, useState } from 'react';
import {
  type FocusEvent,
  type GestureResponderEvent,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardTopAhead } from '../../components/keyboardWatch.ts';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { outFrom } from '../../components/viewsOut.ts';
import { SIDEBAR_WIDTH } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { type Band, bandOf } from '../phoneFoot.tsx';

const LAYOUT_HAIR = 0.01;
const CLEAR = 8;

const holders = new WeakSet<object>();
const holds = (view: ViewInstance | null) => {
  if (view != null) holders.add(view);
};

/** Each view straight inside it is a row of the sidebar: the product's rows lend no ref, and its foot draws two of them. */
export function SidebarRows({ gap = 0, children }: { gap?: number; children: ReactNode }) {
  return (
    <View ref={holds} collapsable={false} style={{ gap }}>
      {children}
    </View>
  );
}

function rowOf(target: FocusEvent['target'] | GestureResponderEvent['target']): Band | null {
  const row = [...outFrom(target as ViewInstance)].find(
    ({ parentElement }) => parentElement != null && holders.has(parentElement),
  );

  return bandOf(row ?? null);
}

/** SidebarColumn's scroll, with a keyboard up beside it: a whole row answers the first press, and one the keys cut takes none until it shows whole. A screen reader presses the middle of what it is on, wherever that is. */
export function SidebarOverKeys({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const keysTop = useKeyboardTopAhead();
  const reader = useScreenReaderOn();
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const [page, setPage] = useState<Band | null>(null);
  const covered = keysTop == null || page == null ? 0 : Math.max(0, page.bottom - keysTop);

  const isCut = ({ target }: GestureResponderEvent) => {
    const row = keysTop == null || reader ? null : rowOf(target);

    return row != null && keysTop != null && row.bottom > keysTop + LAYOUT_HAIR;
  };
  const bring = ({ target }: FocusEvent) => {
    const row = rowOf(target);
    if (covered === 0 || row == null || page == null) return;
    const by = Math.min(row.bottom + CLEAR - (page.bottom - covered), row.top - page.top);
    if (by > 0) scroll.current?.scrollTo({ y: offset.current + by, animated: false });
  };

  return (
    <ScrollView
      ref={scroll}
      // As SidebarColumn's, outside the scroll view (sc-218995).
      style={[styles.column, { marginBottom: Platform.OS === 'android' ? insets.bottom : 0 }]}
      contentContainerStyle={[styles.fills, { paddingBottom: covered }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      onLayout={() => setPage(bandOf(scroll.current as unknown as ViewInstance | null))}
      onScroll={({ nativeEvent }) => {
        offset.current = nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
      testID="event.side"
    >
      <View
        // Its height without the keys, or the foot would rise into the room they leave.
        style={[styles.side, page != null && { minHeight: page.bottom - page.top }]}
        onStartShouldSetResponderCapture={isCut}
        onFocus={bring}
      >
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  column: { width: SIDEBAR_WIDTH, flexGrow: 0 },
  fills: { flexGrow: 1 },
  side: {
    flexGrow: 1,
    width: SIDEBAR_WIDTH,
    paddingTop: 22,
    paddingHorizontal: tokens.spacePillEnd,
    paddingBottom: tokens.spacePillEnd,
    gap: tokens.spacePillEnd,
  },
});
