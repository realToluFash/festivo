import { type ReactNode, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShell } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, useRise } from '../layerHooks.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { EventLine } from './WriteEvent.tsx';
import { LayerBody, useWholeWindow } from './WriteLayer.tsx';
import { LinkButton, WideButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import type { Act, Message } from './writeFlow.ts';
import { cancelQuestion, leaveQuestion } from './writeLines.ts';

const SIDES = 40;
const SIDES_LARGE = 16;
const EDGE = 16;
const MOST_LARGE = 360;

/** Save, Discard or Keep editing, before a change to a scheduled message is left. */
export function LeaveQuestion({
  message,
  ready,
  onSave,
  onDiscard,
  onKeep,
}: {
  message: Message;
  /** Off, like the bar's own Save, where the message has no words left. */
  ready: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onKeep: () => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const { title, line } = leaveQuestion(speech, message);

  return (
    <Question
      title={title}
      line={line}
      width={360}
      foot={10}
      onClose={onKeep}
      testID="demo.write.leaving"
    >
      <WideButton
        label={t('eventMessages.save')}
        kind={ready ? 'main' : 'off'}
        onPress={onSave}
        testID="demo.write.leaving.save"
      />
      <WideButton
        label={t('guestList.discard')}
        kind="tint"
        onPress={onDiscard}
        testID="demo.write.leaving.discard"
      />
      <LinkButton
        label={t('guestList.keepEditing')}
        size={16}
        onPress={onKeep}
        style={styles.link}
        testID="demo.write.leaving.keep"
      />
    </Question>
  );
}

export function CancelQuestion({ message, act }: { message: Message; act: (one: Act) => void }) {
  const { t } = useSpeech();
  const { tell } = useShell();
  const { title, line } = cancelQuestion(t, message);
  const keep = () => act({ do: 'sheet', sheet: null });

  return (
    <Question
      over={<EventLine style={styles.event} />}
      title={title}
      line={line}
      width={313}
      foot={16}
      onClose={keep}
      testID="demo.write.cancelling"
    >
      <WideButton
        label={t('eventMessages.keepScheduled')}
        kind="main"
        onPress={keep}
        testID="demo.write.scheduled.keep"
      />
      <WideButton
        label={t('eventMessages.cancelMessage')}
        kind="tint"
        onPress={() => {
          act({ do: 'drop', id: message.id });
          tell(t('eventMessages.cancelledSaid'));
        }}
        testID="demo.write.scheduled.drop"
      />
    </Question>
  );
}

function Question({
  over,
  title,
  line,
  width: most,
  foot,
  onClose,
  children,
  testID,
}: {
  over?: ReactNode;
  title: string;
  line: string;
  width: number;
  foot: number;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const stacked = useStacked();
  const { width, height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const heading = useArrival(false);
  const rise = useRise(tokens.motionRise);
  const [more, setMore] = useState(false);

  return (
    <View style={styles.scrim} testID={testID}>
      <Animated.View
        style={[
          styles.box,
          {
            width: stacked
              ? Math.min(MOST_LARGE, width - 2 * SIDES_LARGE)
              : Math.min(most, width - 2 * SIDES),
            maxHeight: height - top - bottom - 2 * EDGE,
            transform: [{ translateY: rise }],
          },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        role="alertdialog"
      >
        <LayerBody hugs foot={foot} onMore={setMore} testID={`${testID}.body`}>
          <View style={styles.inside}>
            {over}
            <Words
              ref={heading}
              size={20}
              line={1.25}
              weight="bold"
              tracking={-0.01}
              accessible
              accessibilityRole="header"
            >
              {title}
            </Words>
            <Words
              size={15}
              line={1.45}
              ink={tokens.colorInkSecondary}
              figures
              accessible
              style={styles.line}
            >
              {line}
            </Words>
            <View style={styles.answers}>{children}</View>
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
    backgroundColor: tokens.scrimDialog,
  },
  box: {
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { paddingTop: 20, paddingHorizontal: 20 },
  event: { marginBottom: 7 },
  line: { marginTop: 8 },
  answers: { gap: 8, marginTop: 16 },
  link: { alignSelf: 'stretch', justifyContent: 'center' },
});
