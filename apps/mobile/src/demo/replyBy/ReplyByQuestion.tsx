import { useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, useRise } from '../layerHooks.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { LayerBody, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import type { CloseQuestion } from './replyByLines.ts';

const WIDTH = 313;
const WIDTH_LARGE = 360;
const SIDE = 40;
const SIDE_LARGE = 16;
const EDGE = 16;
const FOOT = 16;

/** A question over the sheet: the way that changes nothing leads, and is what Back and Escape do. */
export function ReplyByQuestion({
  title,
  line,
  reopen,
  keep,
  confirm,
  onKeep,
  onConfirm,
  testID,
}: Omit<CloseQuestion, 'reopen'> & {
  reopen?: CloseQuestion['reopen'];
  onKeep: () => void;
  onConfirm: () => void;
  testID: string;
}) {
  const stacked = useStacked();
  const { width, height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const heading = useArrival(false);
  const rise = useRise(tokens.motionRise);
  const [more, setMore] = useState(false);
  const wide = stacked
    ? Math.min(WIDTH_LARGE, width - 2 * SIDE_LARGE)
    : Math.min(WIDTH, width - 2 * SIDE);

  return (
    <View style={styles.scrim} testID={testID}>
      <Animated.View
        style={[
          styles.box,
          {
            width: wide,
            maxHeight: height - top - bottom - 2 * EDGE,
            transform: [{ translateY: rise }],
          },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onKeep}
        role="alertdialog"
      >
        <LayerBody hugs foot={FOOT} onMore={setMore} testID={`${testID}.body`}>
          <View style={styles.inside}>
            <Wording
              ref={heading}
              size={20}
              line={1.25}
              weight="bold"
              tracking={-0.01}
              accessible
              heading
            >
              {title}
            </Wording>
            <Wording size={15} line={1.45} ink={tokens.colorInkSecondary} figures accessible>
              {line}
            </Wording>
            {reopen != null && (
              <Words size={15} line={1.45} ink={tokens.colorInkSecondary} figures accessible>
                {reopen[0]}
                <Words size={15} line={1.45} weight="bold">
                  {reopen[1]}
                </Words>
                {reopen[2]}
              </Words>
            )}
            <View style={styles.answers}>
              <WideButton label={keep} kind="main" onPress={onKeep} testID={`${testID}.keep`} />
              <WideButton
                label={confirm}
                kind="tint"
                onPress={onConfirm}
                testID={`${testID}.confirm`}
              />
            </View>
          </View>
        </LayerBody>
        <MoreFade on="card" shown={more} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimSheet,
  },
  box: {
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 8, paddingTop: 20, paddingHorizontal: 20 },
  answers: { gap: 8, marginTop: 8 },
});
