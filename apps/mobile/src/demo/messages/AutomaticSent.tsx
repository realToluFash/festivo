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
import { type BeforeCase, type BeforeInset, beforeSentOf } from './BeforeSent.ts';
import { SAMPLE_EVENT_ID } from './MessagesSample.ts';
import { CHANNEL_WORD, W, say } from './MessagesWords.ts';
import { ReachLineRow, ReachMark } from './ReachLineRow.tsx';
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

type Sent = { both: boolean; before?: BeforeCase | undefined };

const headOf = ({ both, before }: Sent) =>
  before == null
    ? { title: AUTO_SENT_TITLE, line: autoSentHead(both) }
    : { title: beforeSentOf(before).title, line: beforeSentOf(before).head };

/** Opened: a sent record with no body and no composer, its reach and every guest's delivery by name, as the web's `AutomaticSent`; `both` when it went by email and by SMS (sc-112821), `before` for a day's Before you come (sc-4329). */
export function autoSentParts(loading: boolean, both = false, before?: BeforeCase): Parts {
  const head = headOf({ both, before });

  return {
    title: head.title,
    titleLines: 2,
    line: head.line,
    lead: <AutoTile side={44} />,
    align: 'start',
    stream: <AutoSentStream loading={loading} both={both} before={before} />,
  };
}

/** Opened as its own page (#128920): the 44 px clock tile, the title and when it went, unruled, then the reach; under the event's ‹ Messages on a phone, in the pane on a tablet, as the product's opened send. */
export function AutoSentPage({
  phone,
  loading,
  both,
  before,
  headRef,
}: {
  phone: boolean;
  loading: boolean;
  both: boolean;
  before?: BeforeCase | undefined;
  headRef: RefObject<TextHandle | null>;
}) {
  const head = headOf({ both, before });
  const page = (
    <View style={styles.page}>
      <View style={styles.head}>
        <AutoTile side={44} />
        <View style={styles.grow}>
          <Text ref={headRef} size={phone ? 26 : 18} weight="bold" accessibilityRole="header">
            {head.title}
          </Text>
          <Text size={14} weight="medium" style={styles.secondary}>
            {head.line}
          </Text>
        </View>
      </View>
      <AutoSentStream loading={loading} both={both} before={before} />
    </View>
  );

  return phone ? page : <ScrollView style={styles.grow}>{page}</ScrollView>;
}

type Reach = Pick<ReturnType<typeof beforeSentOf>, 'parts' | 'groups'>;

function AutoSentStream({ loading, both, before }: Sent & { loading: boolean }) {
  const sent = before == null ? null : beforeSentOf(before);
  const reach: Reach = sent ?? sentOf(both);
  const sum = sent?.sum ?? say.reached(sentOf(both).reached, sentOf(both).of);

  return (
    <View style={styles.body} testID="messages.autoSent">
      <Text size={15} weight="medium" style={styles.secondary}>
        {sent?.when ?? SENT_WORDS.what}
      </Text>
      {sent?.inset != null && !loading && <WhyInset inset={sent.inset} />}
      {loading ? <Receipt /> : <Deliveries sum={sum} reach={reach} />}
      {sent != null && (
        <DemoOnly title="Demo only">
          <Text size={14} style={styles.secondary}>
            Before you come’s sends are AC, not yet built (sc-4329). On the web the Held inset has
            Add credits; the app sells nothing (sc-3948).
          </Text>
        </DemoOnly>
      )}
      {sent == null && !both && (
        <DemoOnly title="Demo only">
          <Text size={14} style={styles.secondary}>
            {`${CHANNEL_WORD.email} only until sc-112821.`}
          </Text>
        </DemoOnly>
      )}
    </View>
  );
}

/** Before you come's head over its Who it reached (sc-159881): the 44 px clock tile, the title and when it went, what it is, and the Held or too-late inset; the list under it is sc-3966's, with its Filter and actions. */
export function BeforeSentHead({
  before,
  phone,
  headRef,
}: {
  before: BeforeCase;
  phone: boolean;
  headRef: RefObject<TextHandle | null>;
}) {
  const sent = beforeSentOf(before);

  return (
    <View style={styles.beforeHead} testID="messages.beforeSent">
      <View style={styles.head}>
        <AutoTile side={44} />
        <View style={styles.grow}>
          <Text ref={headRef} size={phone ? 26 : 18} weight="bold" accessibilityRole="header">
            {sent.title}
          </Text>
          <Text size={14} weight="medium" style={styles.secondary}>
            {sent.head}
          </Text>
        </View>
      </View>
      <Text size={15} weight="medium" style={styles.secondary}>
        {sent.when}
      </Text>
      {sent.inset != null && <WhyInset inset={sent.inset} />}
      <DemoOnly title="Demo only">
        <Text size={14} style={styles.secondary}>
          Before you come’s sends are AC, not yet built (sc-4329); its Filter, row actions and
          resend are sc-172092’s. On the web the Held inset has Add credits; the app sells nothing
          (sc-3948).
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

/** Over the list when SMS or WhatsApp waited for credits, or went too late: the shape and its word, why, and for Held where credits are added. */
function WhyInset({ inset }: { inset: BeforeInset }) {
  const held = inset.kind === 'held';

  return (
    <View
      style={styles.inset}
      accessible
      accessibilityLabel={[inset.word, inset.line, held ? W.creditsNotInApp : null]
        .filter(Boolean)
        .join(', ')}
      testID={`messages.autoSent.${inset.kind}`}
    >
      <View style={styles.insetTop}>
        <ReachMark mark={held ? 'sending' : 'none'} held={held} side={15} />
        <Text size={15} weight="bold" accessible={false}>
          {inset.word}
        </Text>
      </View>
      <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
        {inset.line}
      </Text>
      {held && (
        <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
          {W.creditsNotInApp}
        </Text>
      )}
    </View>
  );
}

function Deliveries({ sum, reach: sent }: { sum: string; reach: Reach }) {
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
          <View>
            {group.people.map((person, index) => (
              <View key={person.name}>
                {index > 0 && <View style={styles.hairline} />}
                <View
                  style={styles.person}
                  accessible
                  accessibilityLabel={[
                    person.name,
                    ...person.lines.flatMap((line) => [line.word, line.reason, line.under]),
                  ]
                    .filter(Boolean)
                    .join(', ')}
                >
                  <Avatar initials={person.initials} side={40} tone={4} />
                  <View style={styles.grow}>
                    <Text size={16} weight="semibold" accessible={false} wholeLines={1.3}>
                      {person.name}
                    </Text>
                    <View style={styles.lines}>
                      {person.lines.map((line) => (
                        <ReachLineRow key={line.word} line={line} grouped />
                      ))}
                    </View>
                  </View>
                </View>
              </View>
            ))}
          </View>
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
  inset: {
    gap: tokens.spaceXs,
    padding: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  insetTop: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  page: { gap: tokens.spaceLg },
  beforeHead: { gap: tokens.spaceMd, paddingBottom: tokens.spaceMd },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  group: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  person: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  grow: { flex: 1, minWidth: 0 },
  lines: { gap: tokens.spaceXs, marginTop: tokens.spaceXs },
  hairline: { height: 1, marginLeft: 52, backgroundColor: tokens.colorBorder },
  bone: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorInset },
  boneSum: { width: '40%', height: 24 },
  boneBar: { width: '100%', height: 12 },
  boneAvatar: { width: 40, height: 40 },
  boneLine: { width: '55%', height: 14 },
});
