import type { ReactNode, Ref, RefObject } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AutoTile } from './AutomaticSent.tsx';
import { HELD_QUEUE_WORDS } from './HeldSent.ts';
import {
  type Held,
  type HeldAfterSend,
  type HeldState,
  HW,
  heldAskOf,
  heldChannel,
  heldCounts,
  heldSentLines,
} from './Held.ts';
import { MessageGlyph } from './MessageMarks.tsx';
import { W, WW, say } from './MessagesWords.ts';
import { useOwnerAsk } from './useOwnerAsk.ts';

/** Waiting for credits opened (sc-3932): pushed under ‹ Messages on a phone and a tablet upright, in the pane on its side. The app sells nothing (sc-3948). Opened from a sent message (sc-203693), it stays when the queue is empty, and says so. */
export function HeldPage({
  list,
  state,
  phone,
  headRef,
  words = HELD_QUEUE_WORDS.en,
  back,
  demo,
}: {
  list: readonly Held[];
  state: HeldState | undefined;
  phone: boolean;
  headRef: RefObject<TextHandle | null>;
  words?: { title: string; empty: string };
  /** The way back to the message it was opened from, in the pane; pushed, the bar has it. */
  back?: ReactNode;
  demo?: ReactNode;
}) {
  const waiting = list.length > 0;
  const page = (
    <View style={styles.page} testID="messages.held">
      {back}
      <View style={styles.head}>
        <AutoTile side={44} />
        <View style={styles.grow}>
          <Text ref={headRef} size={phone ? 26 : 18} weight="bold" accessibilityRole="header">
            {words.title}
          </Text>
          {waiting && (
            <Text size={14} weight="medium" style={styles.secondary}>
              {heldCounts(list)}
            </Text>
          )}
        </View>
      </View>
      {waiting ? (
        <>
          <Text size={14} weight="medium" style={styles.secondary}>
            {HW.inOrder}
          </Text>
          <WayPast state={state} />
        </>
      ) : (
        <Text size={15} weight="medium" testID="messages.held.empty">
          {words.empty}
        </Text>
      )}
      {demo}
      <View style={styles.list} accessibilityRole="list">
        {list.map((one) => (
          <View
            key={one.key}
            style={styles.person}
            accessible
            accessibilityLabel={`${one.name}, ${heldChannel(one.channel)}, ${one.message}`}
            testID={`messages.held.${one.key}`}
          >
            <Avatar initials={one.initials} side={40} tone={0} />
            <View style={styles.grow}>
              <Text size={15} weight="semibold" accessible={false}>
                {one.name}
              </Text>
              <View style={styles.line}>
                <HeldMark side={14} />
                <Text size={13.5} weight="semibold" accessible={false} style={styles.lineText}>
                  {heldChannel(one.channel)}
                </Text>
                <Text size={13.5} weight="medium" accessible={false} style={styles.lineText}>
                  {`· ${one.message}`}
                </Text>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );

  return phone ? page : <ScrollView style={styles.grow}>{page}</ScrollView>;
}

function WayPast({ state }: { state: HeldState | undefined }) {
  const start = heldAskOf(state);
  const { ask, onAsk, sentRef, notSent } = useOwnerAsk(start.ask);
  const sent = say.ownersAsked(start.owners);

  if (start.canBill)
    return (
      <Text size={14} weight="medium" style={styles.secondary} testID="messages.held.notInApp">
        {W.creditsNotInApp}
      </Text>
    );
  if (ask === 'sent')
    return (
      <View ref={sentRef} accessible accessibilityLabel={sent} testID="messages.held.askSent">
        <ReadOut words={sent} style={styles.row}>
          <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
          <Text size={14} weight="medium" accessible={false} style={styles.grow}>
            {sent}
          </Text>
        </ReadOut>
      </View>
    );

  return (
    <View style={styles.ask}>
      <TextAction
        label={WW.askOwner}
        onPress={onAsk}
        checking={ask === 'asking' ? W.sending : null}
        testID="messages.held.askOwner"
      />
      {ask === 'failed' && (
        <ReadOut
          words={notSent}
          interrupts
          accessibilityRole="alert"
          style={styles.row}
          testID="messages.held.askFailed"
        >
          <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.broken]}>
            {notSent}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

/** The held mark, as the board and the web draw it: the amber clock, never the half circle of a message still going. */
function HeldMark({ side }: { side: number }) {
  return <MessageGlyph name="clock" size={side} ink={tokens.colorAttentionText} weight={2.4} />;
}

/** The sender's line under a send that held paid messages, one line a channel (At 0 credits, first bullet). */
export function HeldSentLine({
  held,
  shortcut,
  shortcutRef,
  wide = false,
}: {
  held: HeldAfterSend;
  /** sc-203693: the one way to the event's queue, however many channels wait; a member who cannot open it has none. */
  shortcut?: { label: string; onPress: () => void } | null;
  shortcutRef?: Ref<ViewInstance>;
  wide?: boolean;
}) {
  const lines = (
    <View style={styles.ask} testID="messages.held.sentLine">
      {heldSentLines(held).map((line) => (
        <View key={line} style={styles.row}>
          <HeldMark side={15} />
          <Text size={14} weight="medium" style={styles.grow}>
            {line}
          </Text>
        </View>
      ))}
    </View>
  );
  if (shortcut == null) return lines;

  return (
    <View style={wide ? styles.beside : null}>
      {wide ? <View style={styles.grow}>{lines}</View> : lines}
      <View style={wide ? null : styles.under}>
        <TextAction
          ref={shortcutRef}
          label={shortcut.label}
          after="chevron"
          wraps
          onPress={shortcut.onPress}
          testID="messages.held.open"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: tokens.spaceMd, paddingVertical: tokens.spaceMd },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  ask: { alignItems: 'flex-start', gap: tokens.spaceXxs },
  beside: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  under: { alignItems: 'flex-start', paddingLeft: 15 + tokens.spaceXs },
  list: { gap: tokens.spaceSm },
  person: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd, minHeight: 44 },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  lineText: { color: tokens.colorInkSecondary, flexShrink: 1 },
});
