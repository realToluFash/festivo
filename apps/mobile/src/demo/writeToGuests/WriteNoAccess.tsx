import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { useSpeech } from './WriteSpeech.tsx';

/** The app's access refusal, over the whole page: nothing of the event or of a message kept on the device. */
export function NoAccess() {
  const { t } = useSpeech();
  const title = t('forbidden.title');
  const body = t('forbidden.body');

  useEffect(() => readOut(`${title}. ${body}`, { interrupts: true }), [title, body]);

  return (
    <View style={styles.page} testID="demo.write.noAccess">
      <Words
        size={22}
        line={1.25}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={styles.words}
      >
        {title}
      </Words>
      <Words
        size={15}
        line={1.45}
        ink={tokens.colorInkSecondary}
        accessible
        style={[styles.words, styles.body]}
      >
        {body}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: LOOK.page,
  },
  words: { maxWidth: 420, textAlign: 'center' },
  body: { marginTop: 8 },
});
