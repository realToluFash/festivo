import { Platform, StyleSheet } from 'react-native';

import { EscapeAsBackView } from '../../modules/escape-as-back/index.ts';

/** Inside a Modal: on Android, Escape on a hardware keyboard reaches onRequestClose as Back does, instead of closing the window unheard (sc-112028). */
export function EscapeAsBack() {
  if (Platform.OS !== 'android' || EscapeAsBackView == null) return null;

  return (
    <EscapeAsBackView
      style={styles.none}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

const styles = StyleSheet.create({
  none: { position: 'absolute', width: 0, height: 0 },
});
