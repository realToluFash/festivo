import { useEffect, useRef } from 'react';
import {
  type BlurEvent,
  type FocusEvent,
  Platform,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
  type ViewProps,
} from 'react-native';
import { ScreenStack, ScreenStackItem } from 'react-native-screens';

import { SETTLED_MS } from '../components/intoView.ts';
import { hiddenBehind } from './layerHooks.ts';

const NO_HEADER = { hidden: true } as const;

/** What a layer stands over. Android's keyboard focus takes no notice of what is hidden from a screen reader, and only a screen with another over it gives it up, so an empty one stands over this while it is covered. */
export function Behind({ covered, children, ...rest }: ViewProps & { covered: boolean }) {
  const watched = useFocusBack(covered);
  if (Platform.OS !== 'android') {
    return (
      <View {...rest} {...hiddenBehind(covered)}>
        {children}
      </View>
    );
  }

  return (
    <View {...rest} {...hiddenBehind(covered)}>
      <ScreenStack style={styles.fill}>
        <ScreenStackItem
          screenId="behind"
          activityState={2}
          headerConfig={NO_HEADER}
          style={StyleSheet.absoluteFill}
        >
          <View style={styles.fill} {...watched}>
            {children}
          </View>
        </ScreenStackItem>
        {covered && (
          <ScreenStackItem
            screenId="over"
            activityState={2}
            stackPresentation="transparentModal"
            stackAnimation="none"
            headerConfig={NO_HEADER}
            style={StyleSheet.absoluteFill}
          >
            {null}
          </ScreenStackItem>
        )}
      </ScreenStack>
    </View>
  );
}

/** React Native keeps `focus()` for fields. This is the one prop that asks Android to focus a view, each time it turns true. */
function focus(view: ViewInstance): void {
  if (!view.isConnected) return;
  view.setNativeProps({ hasTVPreferredFocus: true });
  requestAnimationFrame(() => view.setNativeProps({ hasTVPreferredFocus: false }));
}

/** Puts the keyboard's focus back on the control that opened a layer. A field is left alone, as focusing one brings up the keys. What a touch opened gives it to nothing: Android would scroll the page to a control reached before. */
function useFocusBack(covered: boolean) {
  const last = useRef<ViewInstance | null>(null);
  const was = useRef(covered);
  useEffect(() => {
    if (was.current === covered) return undefined;
    was.current = covered;
    const from = last.current;
    if (covered || from == null) return undefined;
    const wait = setTimeout(() => focus(from), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [covered]);

  return {
    onFocus: ({ target }: FocusEvent) => {
      if (!covered) {
        last.current =
          target === TextInput.State.currentlyFocusedInput() ? null : (target as ViewInstance);
      }
    },
    onBlur: ({ target }: BlurEvent) => {
      if (!covered && target === last.current) last.current = null;
    },
    onTouchStart: () => {
      last.current = null;
    },
  };
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
