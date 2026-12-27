import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { glide } from '../../motion.ts';
import { tokens } from '../../theme/tokens.ts';
import { JewelDisc, Words } from '../overviewStages/StageMarks.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';

/** What Cancel did, over the top of the box: with the keys up a toast at the foot would be under them. */
export function BackInTheBox({ words, onGone }: { words: string; onGone: () => void }) {
  const [shown] = useState(() => new Animated.Value(0));

  useReadOut(words);
  useEffect(() => {
    const run = glide(shown, 1, tokens.motionBase);
    run.start();

    return () => run.stop();
  }, [shown]);
  useEffect(() => {
    const wait = setTimeout(onGone, tokens.toastLifetime);

    return () => clearTimeout(wait);
  }, [onGone]);

  return (
    <Animated.View
      style={[styles.toast, { opacity: shown }]}
      onTouchEnd={onGone}
      testID="demo.write.cancelled"
    >
      <JewelDisc jewel="violet" glyph="tick" size={18} glyphSize={11} weight={3.4} />
      <View style={styles.words}>
        <Words size={15} line={1.35} weight="semibold" ink={tokens.colorInkOnDark} accessible>
          {words}
        </Words>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    top: 4,
    left: 16,
    right: 16,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: tokens.colorInk,
    boxShadow: '0 10px 30px rgba(13,13,18,0.18)',
  },
  words: { flex: 1, minWidth: 0 },
});
