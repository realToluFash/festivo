import { type ReactNode, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TurningMark } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import {
  AtFirstLine,
  Hairline,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Card, HelpLine } from '../writeToGuests/WriteParts.tsx';
import type { Act, Flow, Layer } from './automaticFlow.ts';
import { estimateWords, nameOf, switchSaid, troubleWords } from './automaticLines.ts';
import {
  type Estimate,
  type Trouble,
  canPress,
  estimateOf,
  notesEstimates,
  shownOn,
  warningsOf,
} from './automaticPaid.ts';
import { HEED, INK2, SmallHead, StateWord, SwitchPicture } from './AutomaticParts.tsx';
import type { Paid } from './automaticRules.ts';
import { SavingLine } from './AutomaticSaving.tsx';
import { AutomaticSheet } from './AutomaticSheet.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { CreditsNotice } from './AutomaticTimeline.tsx';
import { story } from './automaticWords.ts';

/** A message's paid options, each with what it would use. A switch saves as it is pressed, so the sheet has Close alone. */
export function ChannelsSheet({
  layer,
  flow,
  act,
}: {
  layer: Extract<Layer, { kind: 'channels' }>;
  flow: Flow;
  act: (one: Act) => void;
}) {
  const { t } = useWords();
  const { message, paid, warned, kept } = layer;
  const stacked = useStacked();
  const { setup } = flow.live;

  return (
    <AutomaticSheet
      title={story(t, 'channels')}
      onClose={() => act({ do: 'close' })}
      testID="demo.automatic.channels"
    >
      <View style={styles.column}>
        {warningsOf(setup)
          .filter((one) => one.message === message)
          .map((warning) => (
            <CreditsNotice
              key={warning.day}
              warning={warning}
              heard={!warned}
              testID="demo.automatic.channels.credits"
            />
          ))}
        <View style={styles.heading}>
          <SmallHead>{nameOf(t, message)}</SmallHead>
          {notesEstimates(setup, message) && (
            <Words size={13} line={1.4} ink={INK2} accessible style={styles.edge}>
              {story(t, 'estimates')}
            </Words>
          )}
        </View>
        {!setup.may.manage && (
          <View style={styles.edge}>
            <HelpLine glyph="lock" size={14} words={t('eventMessages.automatic.noSwitch')} />
          </View>
        )}
        <Card style={styles.card}>
          {paid.map((key, at) => (
            // Drawn afresh as the switch goes under the words or back: kept, iOS leaves it off the card.
            <View key={`${key}.${stacked}`}>
              {at > 0 && <Hairline />}
              <PaidRow paid={key} kept={kept[key]} flow={flow} act={act} />
            </View>
          ))}
        </Card>
      </View>
    </AutomaticSheet>
  );
}

/** The whole row is the switch: it grows upwards over a line that comes in, and stays under the finger that pressed it. */
function PaidRow({
  paid,
  kept,
  flow,
  act,
}: {
  paid: Paid;
  kept: Trouble | undefined;
  flow: Flow;
  act: (one: Act) => void;
}) {
  const { t } = useWords();
  const stacked = useStacked();
  const warn = useMarkSize(16);
  const { live } = flow;
  const { setup } = live;
  const on = shownOn(live, paid);
  const trouble = live.troubles[paid];
  const line = trouble ?? kept;
  const saving = live.saving[paid] != null;
  const early = useRef(false);
  const estimate = estimateOf(setup, paid);
  const figure = estimateWords(t, estimate);
  const manages = setup.may.manage;
  const off = manages && !canPress(setup, paid);
  const retrying = saving && trouble != null;
  const says = `demo.automatic.channels.${paid}.saving`;
  const atEnd = (what: ReactNode) => (
    <SavingLine saving={retrying && !stacked} testID={says}>
      {what}
    </SavingLine>
  );
  const name = (
    <Words size={17} ink={off ? INK2 : tokens.colorInk}>
      {nameOf(t, paid)}
    </Words>
  );
  const said = [switchSaid(t, paid, trouble), figure].filter((part) => part != null).join(', ');
  const words = (
    <View style={[styles.words, stacked ? styles.wide : styles.grow]}>
      {figure == null ? atEnd(name) : name}
      {figure != null && atEnd(<EstimateLine estimate={estimate} words={figure} />)}
      {line != null && (
        <View
          style={[styles.trouble, trouble == null && styles.room]}
          testID={`demo.automatic.channels.${paid}.${trouble == null ? 'room' : 'trouble'}`}
        >
          <AtFirstLine on words={14} line={1.4} mark={warn}>
            <KitMark name="warn" size={warn} ink={HEED} weight={2.3} />
          </AtFirstLine>
          <Words size={14} line={1.4} weight="semibold" style={styles.grow}>
            {troubleWords(t, line)}
          </Words>
        </View>
      )}
    </View>
  );
  if (!manages)
    return (
      <HeardAsOne
        said={`${said}, ${t(`eventMessages.automatic.${on ? 'on' : 'off'}`)}`}
        style={[styles.row, stacked && styles.rowStacked]}
        testID={`demo.automatic.channels.${paid}`}
      >
        {words}
        <StateWord state={on ? 'on' : 'off'} />
      </HeardAsOne>
    );

  return (
    <Pressable
      // A finger that came down while it saved, and is let go after, does not turn it back.
      onPressIn={() => {
        early.current = saving;
      }}
      onPress={() => {
        if (!early.current) act({ do: 'press', key: paid });
        early.current = false;
      }}
      disabled={off}
      style={[styles.row, stacked && styles.rowStacked]}
      accessibilityRole="switch"
      accessibilityLabel={said}
      accessibilityState={{ checked: on, disabled: off, busy: saving }}
      testID={`demo.automatic.channels.${paid}`}
    >
      {words}
      {stacked ? (
        <SavingLine saving={retrying} follows={line != null} testID={says}>
          <SwitchPicture on={on} off={off} />
        </SavingLine>
      ) : (
        <SwitchPicture on={on} off={off} />
      )}
    </Pressable>
  );
}

function EstimateLine({ estimate, words }: { estimate: Estimate; words: string }) {
  const mark = useMarkSize(14);
  const turning = useMarkSize(13);
  const figure = estimate.state === 'calculated';

  return (
    <View style={styles.estimate}>
      <AtFirstLine on words={13} line={1.35} mark={mark}>
        {estimate.state === 'loading' ? (
          <TurningMark side={turning} />
        ) : (
          <KitMark name={figure ? 'coin' : 'info'} size={mark} ink={INK2} weight={2.2} />
        )}
      </AtFirstLine>
      <Words
        size={13}
        line={1.35}
        weight={figure ? 'semibold' : 'regular'}
        ink={INK2}
        figures
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  column: { gap: 10 },
  heading: { gap: 4 },
  edge: { paddingHorizontal: 4 },
  card: { paddingVertical: 4, paddingHorizontal: 16 },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  rowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  words: { gap: 2 },
  wide: { alignSelf: 'stretch' },
  estimate: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  trouble: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingTop: 2 },
  room: { opacity: 0 },
});
