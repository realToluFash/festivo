import { useEffect, useLayoutEffect, useRef } from 'react';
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
import { moveKeys } from '../components/screenReaderFocus.ts';
import { hiddenBehind } from './layerHooks.ts';

const NO_HEADER = { hidden: true } as const;

interface InBrowser {
  ownerDocument: { activeElement: InBrowser | null };
  contains: (one: InBrowser | null) => boolean;
  focus: (how: { preventScroll: boolean }) => void;
  toggleAttribute: (name: 'inert', on: boolean) => void;
}

/** What a layer stands over. A keyboard's focus takes no notice of what is hidden from a screen reader. Android's gives up only a screen with another over it, so an empty one stands over this while it is covered; a browser's gives up what is inert. */
export function Behind({ covered, children, ...rest }: ViewProps & { covered: boolean }) {
  const watched = useFocusBack(covered);
  const own = useRef<ViewInstance>(null);
  const opener = useRef<InBrowser | null>(null);
  useLayoutEffect(() => {
    const page = own.current as unknown as InBrowser | null;
    if (Platform.OS !== 'web' || page == null) return;
    const { activeElement } = page.ownerDocument;
    if (covered) opener.current = page.contains(activeElement) ? activeElement : null;
    page.toggleAttribute('inert', covered);
    if (!covered) opener.current?.focus({ preventScroll: true });
  }, [covered]);
  if (Platform.OS !== 'android') {
    return (
      <View ref={own} {...rest} {...hiddenBehind(covered)}>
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

/** Puts the keyboard's focus back on the control that opened a layer. A field is left alone, as focusing one brings up the keys. What a touch opened gives it to nothing: Android would scroll the page to a control reached before. A phone's sheet does this too, unlike `moveKeysBack`: only a control a keyboard had reached is left focusable in touch mode. */
function useFocusBack(covered: boolean) {
  const last = useRef<ViewInstance | null>(null);
  const was = useRef(covered);
  useEffect(() => {
    if (was.current === covered) return undefined;
    was.current = covered;
    const from = last.current;
    if (covered || from == null) return undefined;
    const wait = setTimeout(() => moveKeys(from), SETTLED_MS);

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
