import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Waits, type WaitsCheck, type WaysPast } from './CheckWaits.ts';
import { DeliveryMark } from './MessageMarks.tsx';
import { type ChannelKey, W, WW, say } from './MessagesWords.ts';
import { useOwnerAsk } from './useOwnerAsk.ts';

/** sc-3963: under who can't be told, in place of the credits line, as noticeWaits does for one guest. */
export function WaitBlock({
  view,
  waits,
  onWithout,
  linesOnly = false,
  off = false,
}: {
  view: WaitsCheck;
  waits: Waits;
  onWithout: (drops: readonly ChannelKey[]) => void;
  linesOnly?: boolean;
  off?: boolean;
}) {
  return (
    <View style={styles.block} testID="messages.check.waits">
      {view.either && (
        <View style={styles.row}>
          <View style={styles.markTop}>
            <Glyph name="mail" size={15} ink={tokens.colorInkSecondary} weight={2} />
          </View>
          <Text size={13.5} weight="medium" style={[styles.grow, styles.line]}>
            {WW.either}
          </Text>
        </View>
      )}
      {view.waiting.map((one) => (
        <View key={one.key} style={styles.row} testID={`messages.check.waits.${one.key}`}>
          <View style={styles.markTop}>
            <DeliveryMark mark="sending" side={15} />
          </View>
          <Text size={13.5} weight="semibold" style={[styles.grow, styles.line, styles.figures]}>
            {say.waits(one.key, one.count)}
          </Text>
        </View>
      ))}
      <WaysPastFor
        waits={waits}
        way={view.way}
        onWithout={onWithout}
        linesOnly={linesOnly}
        off={off}
      />
    </View>
  );
}

/** sc-114844's ways past for the reader's role: Send without where it applies, then the app's line with billing.manage or Ask an owner without it. */
export function WaysPastFor({
  waits,
  way = null,
  onWithout = () => undefined,
  linesOnly = false,
  off = false,
  testID = 'messages.check',
  onAsked,
}: {
  waits: Waits;
  way?: WaysPast | null;
  onWithout?: (drops: readonly ChannelKey[]) => void;
  linesOnly?: boolean;
  off?: boolean;
  testID?: string;
  /** Kept by a card whose ticks unmount this, so the owners asked stay asked. */
  onAsked?: () => void;
}) {
  const { ask, onAsk, sentRef } = useOwnerAsk(waits.ask, onAsked);
  const asks = !linesOnly && !waits.canBill && ask !== 'sent';
  const sent = say.ownersAsked(waits.owners);

  return (
    <>
      {!linesOnly && (way != null || asks) && (
        <View style={styles.ways}>
          {way != null && (
            <Pill
              label={way.label}
              kind={off ? 'off' : 'secondary'}
              height={tokens.sizeHit}
              full={false}
              onPress={() => onWithout(way.drops)}
              testID={`${testID}.without`}
            />
          )}
          {asks && <TextAction label={WW.askOwner} onPress={onAsk} testID={`${testID}.askOwner`} />}
        </View>
      )}
      {!linesOnly && waits.canBill && (
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
          {W.creditsNotInApp}
        </Text>
      )}
      {!waits.canBill && ask === 'sent' && (
        <View ref={sentRef} accessible accessibilityLabel={sent} testID={`${testID}.askSent`}>
          <ReadOut words={sent} style={styles.row}>
            <View style={styles.markTop}>
              <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
            </View>
            <Text size={13.5} weight="medium" accessible={false} style={[styles.grow, styles.line]}>
              {sent}
            </Text>
          </ReadOut>
        </View>
      )}
      {!waits.canBill && ask === 'failed' && (
        <ReadOut
          words={WW.askFailed}
          interrupts
          accessibilityRole="alert"
          style={styles.row}
          testID={`${testID}.askFailed`}
        >
          <View style={styles.markTop}>
            <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          </View>
          <Text size={13.5} weight="semibold" style={[styles.grow, styles.line, styles.broken]}>
            {WW.askFailed}
          </Text>
        </ReadOut>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: tokens.spaceXs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  markTop: { paddingTop: 1 },
  grow: { flex: 1, minWidth: 0 },
  line: { lineHeight: 13.5 * 1.4 },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  figures: { fontVariant: ['tabular-nums'] },
  ways: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 18,
    rowGap: tokens.spaceXs,
  },
});
