import { StyleSheet, View } from 'react-native';

import { Amber, AmberChoices, AmberLine } from '../../components/Amber.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import type { CheckAnswer, SaveCheck, Submission } from './AddCheck.ts';
import { W, say } from './GuestsWords.ts';

/** sc-190497: Add guest while its first submission is unanswered: where it stands, what was sent, and only the ways that cannot add a second guest. */
export function HeldAdd({
  check,
  sent,
  resends,
  onCheckAgain,
  onSendAgain,
  onAnswer,
}: {
  check: SaveCheck;
  sent: Submission;
  resends: boolean;
  onCheckAgain: () => void;
  onSendAgain: () => void;
  onAnswer: (answer: CheckAnswer) => void;
}) {
  const waiting = check === 'checking' || check === 'resending';
  const busy = check === 'resending' ? say.sendingAgain(sent.name) : say.checking(sent.name);
  useReadOut(waiting ? busy : null);

  return (
    <View style={styles.held} testID="guests.add.held">
      {waiting ? (
        <View style={styles.tight}>
          <View
            style={styles.busy}
            accessible
            accessibilityRole="progressbar"
            accessibilityState={{ busy: true }}
            accessibilityLabel={busy}
            testID="guests.add.checking"
          >
            <TurningMark side={18} />
            <Text size={16} weight="semibold" accessible={false} style={styles.grow}>
              {busy}
            </Text>
          </View>
          <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
            {W.checkingLine}
          </Text>
        </View>
      ) : (
        <Amber title={say.unconfirmed(sent.name)} testID="guests.add.unconfirmed">
          <AmberLine text={W.unconfirmedLine} />
          {resends && <AmberLine text={W.sendAgainLine} />}
          {resends ? (
            <AmberChoices
              primary
              first={{
                label: W.checkAgain,
                onPress: onCheckAgain,
                testID: 'guests.add.checkAgain',
              }}
              second={{ label: W.sendAgain, onPress: onSendAgain, testID: 'guests.add.sendAgain' }}
            />
          ) : (
            <View style={styles.one}>
              <Pill
                label={W.checkAgain}
                height={tokens.sizeHit}
                full={false}
                onPress={onCheckAgain}
                testID="guests.add.checkAgain"
              />
            </View>
          )}
        </Amber>
      )}
      <Sent sent={sent} />
      {waiting && (
        <DemoOnly title={W.checkDemoTitle}>
          <Pill
            label={W.answerAdded}
            kind="secondary"
            height={tokens.sizeHit}
            onPress={() => onAnswer('added')}
            testID="guests.add.answer.added"
          />
          <Pill
            label={W.answerRefused}
            kind="secondary"
            height={tokens.sizeHit}
            onPress={() => onAnswer('refused')}
            testID="guests.add.answer.refused"
          />
          <Pill
            label={W.answerUnknown}
            kind="secondary"
            height={tokens.sizeHit}
            onPress={() => onAnswer('unknown')}
            testID="guests.add.answer.unknown"
          />
        </DemoOnly>
      )}
    </View>
  );
}

/** The submission as it was sent, read only: what Send again sends, and what comes back to the form if it is refused. */
function Sent({ sent }: { sent: Submission }) {
  const rows: [string, string][] = [
    [W.fullName, sent.name],
    ...(sent.email === '' ? [] : [[W.emailAddress, sent.email] as [string, string]]),
    ...(sent.number === '' ? [] : [[W.mobileNumber, `+44 ${sent.number}`] as [string, string]]),
    ...sent.companions.map(
      (name, at) => [say.companionNameOf(at + 1, sent.companions.length), name] as [string, string],
    ),
  ];

  return (
    <View style={styles.sent} testID="guests.add.sent">
      <Text size={13} weight="semibold" accessibilityRole="header" style={styles.secondary}>
        {W.whatYouSent}
      </Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
          <Text size={13} weight="medium" accessible={false} style={styles.secondary}>
            {label}
          </Text>
          <Text size={16} weight="medium" accessible={false}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  held: { gap: tokens.spaceLg },
  tight: { gap: 6 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 14 * 1.45 },
  busy: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center', gap: 10 },
  one: { flexDirection: 'row', marginTop: 4 },
  sent: {
    gap: 10,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusField,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  row: { gap: 2 },
});
