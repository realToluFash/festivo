import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { glide } from '../../motion.ts';
import { tokens } from '../../theme/tokens.ts';
import { JewelDisc, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useKeysAtFoot } from './WriteLayer.tsx';

const EDGE = 8;

/** What Cancel did, over the top of the box. At the accessibility sizes it would hide the bar there, so it stands at the foot, and goes as the keys come up. */
export function BackInTheBox({ words, onGone }: { words: string; onGone: () => void }) {
  const [shown] = useState(() => new Animated.Value(0));
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const typing = useKeysAtFoot() > 0;

  useReadOut(words);
  useEffect(() => {
    if (stacked && typing) onGone();
  }, [stacked, typing, onGone]);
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
      style={[styles.toast, stacked ? { bottom: bottom + EDGE } : styles.atTop, { opacity: shown }]}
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
  atTop: { top: 4 },
  words: { flex: 1, minWidth: 0 },
});
