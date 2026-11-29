import { StyleSheet, View } from 'react-native';

import { EventThumb } from '../../components/EventThumb.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { Text } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { meshFor } from '../../kit/today.ts';
import { Glyph as Paths } from '../queue/QueueParts.tsx';
import { AW, CLOCK, SAID_WORDS, SENT_WORDS } from './AutomaticModel.ts';
import type { Parts } from './Conversation.tsx';
import { DeliveryMark } from './MessageMarks.tsx';
import { AUTO_SENT, SAMPLE_EVENT_ID } from './MessagesSample.ts';
import { CHANNEL_WORD, say } from './MessagesWords.ts';
import { Legend, ReachBar } from './Stream.tsx';

/** Automatic messages' lead: the group tile's Confetti with a clock where the group mark sits. */
export function AutoTile({ side = 40 }: { side?: number }) {
  return (
    <View style={{ width: side, height: side }}>
      <EventThumb
        event={{ id: SAMPLE_EVENT_ID, mesh: meshFor(SAMPLE_EVENT_ID), photo: null }}
        side={side}
        radius={12}
      />
      <View style={[styles.groupMark, { borderRadius: 12 }]}>
        <Paths paths={CLOCK} ink={tokens.colorInkOnDark} side={Math.round(side * 0.5)} />
      </View>
    </View>
  );
}

export const AUTO_SENT_TITLE = say.automaticRow(AW.reminders);

/** A day's Reminders to answer as its row reads it (sc-3974, #108088): no tag, so it never waits in Needs you. */
export function autoSentLine(): string {
  return `${CHANNEL_WORD.email} · ${say.reached(AUTO_SENT.reached, AUTO_SENT.of)}`;
}

/** Opened: a sent record with no body and no composer, its reach and every guest's delivery by name, as the web's `AutomaticSent`. */
export function autoSentParts(loading: boolean): Parts {
  return {
    title: AUTO_SENT_TITLE,
    titleLines: 2,
    line: `${CHANNEL_WORD.email} · ${AUTO_SENT.day}, ${AUTO_SENT.at}`,
    lead: <AutoTile side={44} />,
    align: 'start',
    stream: <AutoSentStream loading={loading} />,
  };
}

function AutoSentStream({ loading }: { loading: boolean }) {
  const sum = say.reached(AUTO_SENT.reached, AUTO_SENT.of);

  return (
    <View style={styles.body} testID="messages.autoSent">
      <Text size={15} weight="medium" style={styles.secondary}>
        {SENT_WORDS.what}
      </Text>
      {loading ? <Receipt /> : <Deliveries sum={sum} />}
      <DemoOnly title="Demo only">
        <Text size={14} style={styles.secondary}>
          {`“${SENT_WORDS.what}”: ${SAID_WORDS.proposed}. ${CHANNEL_WORD.email} only until sc-3954.`}
        </Text>
      </DemoOnly>
    </View>
  );
}

/** The receipt while the deliveries load: the manual pane's quiet shapes, hidden from screen readers, no spinner (pm, 29 Nov, on #108146). */
function Receipt() {
  return (
    <View
      style={styles.body}
      testID="messages.autoSent.loading"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.bone, styles.boneSum]} />
      <View style={[styles.bone, styles.boneBar]} />
      {[0, 1, 2, 3].map((index) => (
        <View key={index} style={styles.person}>
          <View style={[styles.bone, styles.boneAvatar]} />
          <View style={[styles.bone, styles.boneLine]} />
        </View>
      ))}
    </View>
  );
}

function Deliveries({ sum }: { sum: string }) {
  return (
    <>
      <Text size={20} weight="bold" accessibilityRole="header">
        {sum}
      </Text>
      <ReachBar parts={AUTO_SENT.parts} label={sum} />
      <Legend parts={AUTO_SENT.parts} />
      {AUTO_SENT.groups.map((group) => (
        <View key={group.word} style={styles.group}>
          <Text size={14} weight="bold" accessibilityRole="header">
            {say.section(group.word, group.people.length)}
          </Text>
          {group.people.map((person) => (
            <View
              key={person.name}
              style={styles.person}
              accessible
              accessibilityLabel={[person.name, person.line.word, person.line.reason]
                .filter(Boolean)
                .join(', ')}
            >
              <Avatar initials={person.initials} side={40} tone={0} />
              <View style={styles.grow}>
                <Text size={15} weight="semibold" accessible={false}>
                  {person.name}
                </Text>
                <View style={styles.line}>
                  <DeliveryMark mark={person.line.mark} side={14} />
                  <Text size={13.5} weight="medium" accessible={false} style={styles.lineText}>
                    {person.line.reason == null
                      ? person.line.word
                      : `${person.line.word} · ${person.line.reason}`}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  groupMark: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimSheet,
  },
  body: { gap: tokens.spaceMd, paddingVertical: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  group: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 44,
  },
  grow: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  lineText: { color: tokens.colorInkSecondary, flexShrink: 1 },
  bone: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorInset },
  boneSum: { width: '40%', height: 24 },
  boneBar: { width: '100%', height: 12 },
  boneAvatar: { width: 40, height: 40 },
  boneLine: { width: '55%', height: 14 },
});
