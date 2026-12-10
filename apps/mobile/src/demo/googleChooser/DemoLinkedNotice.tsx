import { useState } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { QuietButton } from '../../components/Buttons.tsx';
import { Notice } from '../../components/Notice.tsx';
import { tokens } from '../../theme/tokens.ts';

/** The app's LinkedNotice on sample words: said once, where the first sign-in that linked Google lands. */
export function DemoLinkedNotice({
  provider,
  style,
}: {
  provider: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const [shown, setShown] = useState(provider);

  if (shown == null) return null;

  return (
    <View style={[styles.linked, style]}>
      <Notice
        tone="done"
        mark={tokens.marks.done.glyph}
        body={`${shown} is now linked to your account. You can sign in with either.`}
      />
      <QuietButton label="Dismiss" onPress={() => setShown(null)} testID="demo.linkedDismiss" />
    </View>
  );
}

const styles = StyleSheet.create({
  linked: { gap: tokens.spaceXs },
});
