import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, useRise } from '../layerHooks.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { LayerBody, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { INK2, TextPress } from './NextKit.tsx';
import { PressZone } from './PressZone.tsx';
import { StepPress, type StepState } from './StepPress.tsx';

const WIDTH = 320;
/** As wide as larger text has on an iPad. */
const LARGER = 520;
const EDGE = 16;

/** Asks before what lasts. Its button takes no press in its first half second. */
export function AskDialog({
  asked,
  title,
  lines,
  go,
  stay,
  kind = 'main',
  state = 'on',
  onGo,
  onStay,
  testID,
}: {
  /** Which asking this is. */
  asked: number;
  title: string;
  /** Each in a paragraph of its own. */
  lines: readonly string[];
  go: string;
  stay: string;
  /** What cannot be undone is not in the accent's fill. */
  kind?: 'main' | 'second';
  state?: StepState;
  onGo: () => void;
  onStay: () => void;
  testID: string;
}) {
  const { width, height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const most = useStacked() ? LARGER : WIDTH;
  const heading = useArrival(false);
  const rise = useRise(tokens.motionRise);

  return (
    <View style={styles.scrim} testID={testID}>
      <Animated.View
        style={[
          styles.box,
          {
            width: Math.min(most, width - 2 * EDGE),
            maxHeight: height - top - bottom - 2 * EDGE,
            transform: [{ translateY: rise }],
          },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onStay}
        role="alertdialog"
      >
        <LayerBody hugs foot={10} testID={`${testID}.body`}>
          <View style={styles.inside}>
            <Wording ref={heading} size={20} line={1.25} weight="bold" accessible heading>
              {title}
            </Wording>
            {lines.map((line) => (
              <Words key={line} size={15} line={1.45} ink={INK2} figures accessible>
                {line}
              </Words>
            ))}
            <PressZone stands={asked} strict isNew style={styles.go}>
              <StepPress
                label={go}
                kind={kind}
                state={state}
                onPress={onGo}
                testID={`${testID}.go`}
              />
            </PressZone>
            <TextPress label={stay} centred onPress={onStay} testID={`${testID}.stay`} />
          </View>
        </LayerBody>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimDialog,
  },
  box: {
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 8, paddingTop: 20, paddingHorizontal: 20 },
  go: { paddingTop: 4 },
});
