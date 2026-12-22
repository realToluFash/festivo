import type { ReactNode, Ref } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { type EscapeAsBackHandle, EscapeAsBackView } from '../../modules/escape-as-back/index.ts';

/** `asks` tracks the open picker. Keep `onBack` attached so native can deliver Back after the picker closes. */
export type KeysBackAsk = {
  asks: boolean;
  onBack: () => void;
  onWindowBack?: (dismiss: () => void) => void;
};

/** Inside a Modal: on Android, Escape on a hardware keyboard reaches onRequestClose as Back does, instead of closing the window unheard (sc-112028). With `backBeneath`, a Back the window is given goes to the screen's BackHandler instead, natively; `leaving` also has the window take no focus or touches as it goes (sc-104924). */
export function EscapeAsBack({
  backBeneath = false,
  leaving = false,
  deferBackUntilDecorDetach,
  keysBack,
  viewRef,
  children,
}: {
  backBeneath?: boolean;
  leaving?: boolean;
  deferBackUntilDecorDetach?: boolean | undefined;
  keysBack?: KeysBackAsk | undefined;
  viewRef?: Ref<EscapeAsBackHandle>;
  /** Given with `keysBack`: the keys take Back ahead of the window, and only a view round their field hears it first (qa2 #194827). */
  children?: ReactNode;
}) {
  if (Platform.OS !== 'android' || EscapeAsBackView == null) return children ?? null;

  if (children != null) {
    return (
      <EscapeAsBackView
        style={StyleSheet.absoluteFill}
        collapsable={false}
        backBeneath={backBeneath}
        leaving={leaving}
        deferBackUntilDecorDetach={deferBackUntilDecorDetach}
        asksOnKeys={keysBack?.asks ?? false}
        onKeysBack={keysBack?.onBack}
        ref={viewRef}
      >
        {children}
      </EscapeAsBackView>
    );
  }

  return (
    <EscapeAsBackView
      style={styles.none}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      backBeneath={backBeneath}
      leaving={leaving}
      asksOnKeys={keysBack?.asks ?? false}
      onKeysBack={keysBack?.onBack}
    />
  );
}

const styles = StyleSheet.create({
  none: { position: 'absolute', width: 0, height: 0 },
});
