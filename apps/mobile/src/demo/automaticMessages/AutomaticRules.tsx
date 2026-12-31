import { type RefObject, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { useArrival, useRise } from '../layerHooks.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { useGutter } from '../writeToGuests/WriteFrame.tsx';
import { LayerBody, useSpot, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import type { Act } from './automaticFlow.ts';
import { nameOf, rulesWords } from './automaticLines.ts';
import { MoreFade, Prose } from './AutomaticParts.tsx';
import { MESSAGES } from './automaticRules.ts';
import { AutomaticSheet } from './AutomaticSheet.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

/** From the foot of the link's 44, which reaches past its words. */
const UNDER = { phone: 6, pad: -4 };
const PAD_WIDTH = 360;
const EDGE = 16;

/** Delivery rules under the words that open them; larger text gives them a sheet with Close, as they no longer fit there. */
export function DeliveryRules({
  root,
  by,
  act,
}: {
  root: RefObject<ViewInstance | null>;
  by: RefObject<ViewInstance | null>;
  act: (one: Act) => void;
}) {
  const { t } = useWords();
  const stacked = useStacked();
  const title = story(t, 'rules');
  const close = () => act({ do: 'close' });
  if (stacked)
    return (
      <AutomaticSheet title={title} onClose={close} testID="demo.automatic.rulesSheet">
        <RulesText />
      </AutomaticSheet>
    );

  return <RulesPopover title={title} root={root} by={by} onClose={close} />;
}

function RulesPopover({
  title,
  root,
  by,
  onClose,
}: {
  title: string;
  root: RefObject<ViewInstance | null>;
  by: RefObject<ViewInstance | null>;
  onClose: () => void;
}) {
  const phone = useShellLayout() === 'phone';
  const gutter = useGutter();
  const heading = useArrival(false);
  const spot = useSpot(root, by);
  const rise = useRise(tokens.motionRise);
  const { width, height } = useWholeWindow();
  const { bottom } = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  if (spot == null) return null;
  const top = spot.y + spot.height + (phone ? UNDER.phone : UNDER.pad);
  const right = Math.min(width - spot.x - spot.width, width - PAD_WIDTH - EDGE);

  return (
    <View style={StyleSheet.absoluteFill} testID="demo.automatic.rulesTip">
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        focusable={false}
        testID="demo.automatic.rulesTip.outside"
      />
      <Animated.View
        style={[
          styles.tip,
          phone ? { left: gutter, right: gutter } : { width: PAD_WIDTH, right },
          {
            top,
            maxHeight: height - top - Math.max(bottom, EDGE),
            transform: [{ translateY: rise }],
          },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        <LayerBody hugs foot={16} onMore={setMore}>
          <View style={styles.inside}>
            <Words ref={heading} size={17} weight="bold" accessible accessibilityRole="header">
              {title}
            </Words>
            <RulesText />
          </View>
        </LayerBody>
        <MoreFade on="card" shown={more} />
      </Animated.View>
    </View>
  );
}

function RulesText() {
  const { t } = useWords();

  return (
    <View style={styles.text}>
      {MESSAGES.map((message) => (
        <View key={message} style={styles.rule}>
          <Words size={15} line={1.4} weight="semibold" accessible accessibilityRole="header">
            {nameOf(t, message)}
          </Words>
          <Prose>{rulesWords(t, message)}</Prose>
        </View>
      ))}
      <Prose soft>{story(t, 'rulesReceipts')}</Prose>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowToast,
  },
  inside: { gap: 10, paddingTop: 14, paddingHorizontal: 16 },
  text: { gap: 10 },
  rule: { gap: 2 },
});
