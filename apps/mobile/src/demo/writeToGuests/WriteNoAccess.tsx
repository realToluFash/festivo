import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { FootScroll } from '../phoneFoot.tsx';
import { EventLine } from './WriteEvent.tsx';
import { useFoot, useGutter } from './WriteFrame.tsx';
import { useSpeech } from './WriteSpeech.tsx';

/** The app’s access refusal, in the event’s frame and with nothing of its messages. */
export function NoAccess() {
  const { t } = useSpeech();
  const gutter = useGutter();
  const side = useShellLayout() === 'landscape' ? 40 : gutter;
  const foot = useFoot();
  const title = t('forbidden.title');
  const body = t('forbidden.body');

  useEffect(() => readOut(`${title}. ${body}`, { interrupts: true }), [title, body]);

  return (
    <FootScroll foot={foot} style={styles.page} testID="demo.write.noAccess">
      <View style={[styles.inside, { paddingHorizontal: side }]}>
        <EventLine style={styles.event} />
        <View style={styles.disc}>
          <Glyph name="lock" size={20} ink={tokens.colorInkSecondary} weight={2} />
        </View>
        <Words
          size={24}
          line={1.2}
          weight="bold"
          tracking={-0.02}
          accessible
          accessibilityRole="header"
        >
          {title}
        </Words>
        <Words size={16} line={1.5} ink={tokens.colorInkSecondary} accessible style={styles.body}>
          {body}
        </Words>
      </View>
    </FootScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  inside: { gap: 10 },
  event: { paddingBottom: 6 },
  disc: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: LOOK.hair,
  },
  body: { maxWidth: 560 },
});
