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

/** On a turn the window's size changes before the frame and insets do: it then fits the frame better on its side. Bars make the size smaller than the frame, never swapped. */
function swapped(size: ScaledSize, frame: { width: number; height: number }): boolean {
  const gap = (width: number, height: number) =>
    Math.abs(size.width - width) + Math.abs(size.height - height);

  return gap(frame.width, frame.height) > gap(frame.height, frame.width);
}

/** Keeps a covered phone screen at the window it was last seen in, so a turn draws and lays out only the screen in front. It takes the new window in the commit that uncovers it, and the screen in front draws a turn once, when its margins arrive (sc-217280). */
export function ScreenWindow({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const size = useLiveWindow();
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const live = useMemo(() => ({ size, frame, insets }), [size, frame, insets]);
  const under = useNavigationState((state) => covered(state, routeKey));
  const holds = under && classifyLayout(frame) === 'phone';
  const [seen, setSeen] = useState(live);
  // Only while the frame is still the old one: a frame that arrives first is drawn at once, as the size can trail it by seconds (sc-99214).
  const early = size !== seen.size && frame === seen.frame && swapped(size, frame);
  const keeps = holds || early;
  if (!keeps && seen !== live) setSeen(live);
  const shown = keeps ? seen : live;
  const phone = classifyLayout(shown.frame) === 'phone';

  return (
    <WindowReader value={useScreenSize}>
      <ScreenSize value={shown.size}>
        <SafeAreaFrameContext value={shown.frame}>
          <SafeAreaInsetsContext value={shown.insets}>
            {/* Without the width, Android lays the whole page out on a turn with its old margins before React lays it out with the new. Without the height, it still reflows a covered page. Never a plain width and height: Yoga keeps that height once the page fills again, and its foot falls off a landscape screen (sc-217280). */}
            <View
              style={[styles.fill, phone && widthOf(shown.frame), holds && heightOf(shown.frame)]}
            >
              {children}
            </View>
          </SafeAreaInsetsContext>
        </SafeAreaFrameContext>
      </ScreenSize>
    </WindowReader>
  );
}

function widthOf({ width }: { width: number }) {
  return { minWidth: width, maxWidth: width };
}

function heightOf({ height }: { height: number }) {
  return { minHeight: height, maxHeight: height };
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
