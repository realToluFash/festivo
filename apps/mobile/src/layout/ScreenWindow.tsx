import { useNavigationState } from 'expo-router/react-navigation';
import { type ReactNode, createContext, use, useMemo, useState } from 'react';
import {
  type ScaledSize,
  StyleSheet,
  View,
  useWindowDimensions as useLiveWindow,
} from 'react-native';
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { classifyLayout } from './classify.ts';
import { covered } from './covered.ts';
import { WindowReader } from './useWindowDimensions.ts';

const ScreenSize = createContext<ScaledSize | null>(null);

function useScreenSize(): ScaledSize {
  const size = use(ScreenSize);
  if (size == null) throw new Error('No ScreenWindow above this screen.');

  return size;
}

/** Keeps a covered phone screen at the window it was last seen in, so a turn draws and lays out only the screen in front. It takes the new window in the commit that uncovers it (sc-217280). */
export function ScreenWindow({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const size = useLiveWindow();
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const live = useMemo(() => ({ size, frame, insets }), [size, frame, insets]);
  const under = useNavigationState((state) => covered(state, routeKey));
  const holds = under && classifyLayout(frame) === 'phone';
  const [seen, setSeen] = useState(live);
  if (!holds && seen !== live) setSeen(live);
  const shown = holds ? seen : live;

  return (
    <WindowReader value={useScreenSize}>
      <ScreenSize value={shown.size}>
        <SafeAreaFrameContext value={shown.frame}>
          <SafeAreaInsetsContext value={shown.insets}>
            {/* Bounded, or the native layout still reflows the covered page. Never a plain width and height: Yoga keeps that height once the page fills again, and its foot falls off a landscape screen (sc-217280). */}
            <View style={[styles.fill, holds && bounds(shown.frame)]}>{children}</View>
          </SafeAreaInsetsContext>
        </SafeAreaFrameContext>
      </ScreenSize>
    </WindowReader>
  );
}

function bounds({ width, height }: { width: number; height: number }) {
  return { minWidth: width, maxWidth: width, minHeight: height, maxHeight: height };
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
