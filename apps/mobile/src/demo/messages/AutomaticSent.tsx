import type { RefObject } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { EventThumb } from '../../components/EventThumb.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { meshFor } from '../../kit/today.ts';
import { Glyph as Paths } from '../queue/QueueParts.tsx';
import { AW, CLOCK, SENT_WORDS } from './AutomaticModel.ts';
import type { Parts } from './Conversation.tsx';
import { autoSentHead, autoSentOf as sentOf } from './AutoSentBoth.ts';
import { DeliveryMark } from './MessageMarks.tsx';
import { SAMPLE_EVENT_ID } from './MessagesSample.ts';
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

/** Opened: a sent record with no body and no composer, its reach and every guest's delivery by name, as the web's `AutomaticSent`; `both` when it went by email and by SMS (sc-112821). */
export function autoSentParts(loading: boolean, both = false): Parts {
  return {
    title: AUTO_SENT_TITLE,
    titleLines: 2,
    line: autoSentHead(both),
    lead: <AutoTile side={44} />,
    align: 'start',
    stream: <AutoSentStream loading={loading} both={both} />,
  };
}

/** Opened as its own page (#128920): the 44 px clock tile, the title and when it went, unruled, then the reach; under the event's ‹ Messages on a phone, in the pane on a tablet, as the product's opened send. */
export function AutoSentPage({
  phone,
  loading,
  both,
  headRef,
}: {
  phone: boolean;
  loading: boolean;
  both: boolean;
  headRef: RefObject<TextHandle | null>;
}) {
  const page = (
    <View style={styles.page}>
      <View style={styles.head}>
        <AutoTile side={44} />
        <View style={styles.grow}>
          <Text ref={headRef} size={phone ? 26 : 18} weight="bold" accessibilityRole="header">
            {AUTO_SENT_TITLE}
          </Text>
          <Text size={14} weight="medium" style={styles.secondary}>
            {autoSentHead(both)}
          </Text>
        </View>
      </View>
      <AutoSentStream loading={loading} both={both} />
    </View>
  );

  return phone ? page : <ScrollView style={styles.grow}>{page}</ScrollView>;
}

function AutoSentStream({ loading, both }: { loading: boolean; both: boolean }) {
  const sent = sentOf(both);
  const sum = say.reached(sent.reached, sent.of);

  return (
    <View style={styles.body} testID="messages.autoSent">
      <Text size={15} weight="medium" style={styles.secondary}>
        {SENT_WORDS.what}
      </Text>
      {loading ? <Receipt /> : <Deliveries sum={sum} both={both} />}
      {!both && (
        <DemoOnly title="Demo only">
          <Text size={14} style={styles.secondary}>
            {`${CHANNEL_WORD.email} only until sc-112821.`}
          </Text>
        </DemoOnly>
      )}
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

function Deliveries({ sum, both }: { sum: string; both: boolean }) {
  const sent = sentOf(both);

  return (
    <>
      <Text size={20} weight="bold" accessibilityRole="header">
        {sum}
      </Text>
      <ReachBar parts={sent.parts} label={sum} />
      <Legend parts={sent.parts} />
      {sent.groups.map((group) => (
        <View key={group.word} style={styles.group}>
          <Text size={14} weight="bold" accessibilityRole="header">
            {say.section(group.word, group.people.length)}
          </Text>
          {group.people.map((person) => (
            <View
              key={person.name}
              style={styles.person}
              accessible
              accessibilityLabel={[
                person.name,
                ...person.lines.flatMap((line) => [line.word, line.reason]),
              ]
                .filter(Boolean)
                .join(', ')}
            >
              <Avatar initials={person.initials} side={40} tone={0} />
              <View style={styles.grow}>
                <Text size={15} weight="semibold" accessible={false}>
                  {person.name}
                </Text>
                {person.lines.map((line) => (
                  <View key={line.word} style={styles.line}>
                    <View style={styles.markAt}>
                      <DeliveryMark mark={line.mark} side={15} />
                    </View>
                    <View style={styles.lineWords}>
                      <Text size={14} weight="semibold" accessible={false} wholeLines={1.4}>
                        {line.word}
                      </Text>
                      {line.reason != null && (
                        <Text
                          size={14}
                          weight="medium"
                          accessible={false}
                          wholeLines={1.4}
                          style={styles.secondary}
                        >
                          {`· ${line.reason}`}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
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
  page: { gap: tokens.spaceLg },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  group: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 44,
  },
  grow: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  markAt: { paddingTop: tokens.spaceHair },
  lineWords: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxs },
  bone: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorInset },
  boneSum: { width: '40%', height: 24 },
  boneBar: { width: '100%', height: 12 },
  boneAvatar: { width: 40, height: 40 },
  boneLine: { width: '55%', height: 14 },
});
