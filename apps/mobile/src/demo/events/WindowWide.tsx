import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sidePadding } from '../../components/bodyEdges.ts';
import { useShell } from '../../components/settingsShell.ts';

const NO_INSETS = { left: 0, right: 0 };

/** What a page `side` in from its frame draws out to the window's edges, as the offline band, which insets its own words past the camera (sc-217675). */
export function WindowWide({ side, children }: { side: number; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { layout } = useShell();
  const { paddingLeft, paddingRight } = sidePadding(side, layout === 'phone' ? insets : NO_INSETS);

  return <View style={{ marginLeft: -paddingLeft, marginRight: -paddingRight }}>{children}</View>;
}
