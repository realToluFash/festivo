import type { RefObject } from 'react';
import { View } from 'react-native';

import { PANE_TITLE_ROW } from './listFrame.ts';
import { RefreshingTitle, type TitleRefresh } from './Refreshing.tsx';
import { useFocusOnAnswer } from './Screen.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { useTitleCap } from './Title.tsx';
import { PANE_TITLE, paneTitle } from './topTitle.ts';

export function SettingsPaneTitle({
  children,
  ref,
  refresh,
  answer,
}: {
  children: string;
  ref: RefObject<TextHandle | null>;
  refresh?: TitleRefresh | undefined;
  answer?: unknown;
}) {
  const { read } = useFocusOnAnswer<TextHandle>(answer, ref);
  const { cap, onDrawn } = useTitleCap(children, PANE_TITLE);

  if (refresh != null)
    return (
      <RefreshingTitle
        ref={read}
        size={PANE_TITLE}
        style={paneTitle}
        rowStyle={PANE_TITLE_ROW}
        accessibilityRole="header"
        onDrawn={onDrawn}
        cap={cap}
        refresh={refresh}
      >
        {children}
      </RefreshingTitle>
    );

  return (
    <View style={PANE_TITLE_ROW}>
      <Text ref={read} size={PANE_TITLE} weight="bold" style={paneTitle} accessibilityRole="header">
        {children}
      </Text>
    </View>
  );
}
