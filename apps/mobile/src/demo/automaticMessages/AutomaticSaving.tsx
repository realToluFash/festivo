import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View, useWindowDimensions } from 'react-native';

import { TurningMark } from '../../components/Summary.tsx';
import { Words, useMarkSize, useTextScale } from '../overviewStages/StageMarks.tsx';
import { INK2 } from './AutomaticParts.tsx';
import { useWords } from './AutomaticSpeech.tsx';

const GAP = 12;
const SIZE = 13;
const LINE = 1.35;
/** What large words need over and under a line no taller than a switch. */
const SPILL = 24;
const UNMEASURED = { line: 0, content: 0, word: 0 };

/** A line that says Saving… over the room it leaves, so nothing on its row moves. Where the word has no room, its turning mark stands alone. */
export function SavingLine({
  saving,
  follows = false,
  children,
  testID,
}: {
  saving: boolean;
  /** Straight after what the line holds, with room of its own over and under, and not at the line's end. */
  follows?: boolean;
  children: ReactNode;
  testID: string;
}) {
  const { t } = useWords();
  const { fontScale } = useWindowDimensions();
  const side = useMarkSize(SIZE);
  const tall = SIZE * LINE * useTextScale();
  const [sized, setSized] = useState({ ...UNMEASURED, scale: fontScale });
  const { line, content, word } = sized.scale === fontScale ? sized : UNMEASURED;
  const measured = line > 0 && content > 0 && word > 0;
  const worded = content + GAP + word <= line;
  const widthOf =
    (part: keyof typeof UNMEASURED) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { width } = nativeEvent.layout;
      setSized((last) => ({
        ...(last.scale === fontScale ? last : UNMEASURED),
        scale: fontScale,
        [part]: width,
      }));
    };
  const saysSaving = (
    <Words size={SIZE} line={LINE} weight="semibold" ink={INK2} numberOfLines={1}>
      {t('eventEdit.saving')}
    </Words>
  );

  return (
    <View
      style={[styles.line, follows && [styles.roomy, { minHeight: tall }]]}
      onLayout={widthOf('line')}
    >
      <View style={styles.content} onLayout={widthOf('content')}>
        {children}
      </View>
      {saving && (
        <>
          <View style={[styles.over, styles.unseen]} onLayout={widthOf('word')}>
            <View style={{ width: side }} />
            {saysSaving}
          </View>
          {measured && (
            <View
              style={[styles.over, follows ? { left: content + GAP } : styles.atEnd]}
              testID={testID}
            >
              <TurningMark side={side} />
              {worded && saysSaving}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { alignSelf: 'stretch', flexDirection: 'row' },
  roomy: { alignItems: 'center' },
  content: { flexShrink: 1, minWidth: 0 },
  over: {
    position: 'absolute',
    top: -SPILL,
    bottom: -SPILL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  atEnd: { right: 0 },
  unseen: { opacity: 0 },
});
