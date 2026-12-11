import { Platform, StyleSheet } from 'react-native';

import { EscapeAsBackView } from '../../modules/escape-as-back/index.ts';

/** Inside a Modal: on Android, Escape on a hardware keyboard reaches onRequestClose as Back does, instead of closing the window unheard (sc-112028). With `backBeneath`, a Back the window is given goes to the screen's BackHandler instead, natively; `leaving` also has the window take no focus or touches as it goes (sc-104924). */
export function EscapeAsBack({
  backBeneath = false,
  leaving = false,
}: {
  backBeneath?: boolean;
  leaving?: boolean;
}) {
  if (Platform.OS !== 'android' || EscapeAsBackView == null) return null;

  return (
    <EscapeAsBackView
      style={styles.none}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      backBeneath={backBeneath}
      leaving={leaving}
    />
  );
}

const styles = StyleSheet.create({
  none: { position: 'absolute', width: 0, height: 0 },
});
