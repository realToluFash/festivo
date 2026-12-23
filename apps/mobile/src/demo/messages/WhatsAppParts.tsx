import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { WhereMark } from './MessageMarks.tsx';
import { say } from './MessagesWords.ts';

/** A paid channel's reach line (sc-3950, sc-3946), under the channel chips and in the check whenever it is ticked. */
export function ChannelReach({ channel, line }: { channel: 'sms' | 'wa'; line: string }) {
  return (
    <View
      style={styles.reach}
      testID={channel === 'wa' ? 'messages.whatsAppReach' : 'messages.smsReach'}
    >
      <View style={styles.markAt}>
        <WhereMark where={channel} ink={tokens.colorInkSecondary} size={MARK} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.secondary, styles.words]}>
        {line}
      </Text>
    </View>
  );
}

const NAMED = 2;

/** The guests a text cannot go to, under SMS's reach line: two, then See all in place (sc-201616). */
export function SmsNames({ names }: { names: readonly string[] }) {
  const [all, setAll] = useState(false);
  if (names.length === 0) return null;
  const more = names.length > NAMED && !all;

  return (
    <View style={styles.names} testID="messages.smsNames">
      {(more ? names.slice(0, NAMED) : names).map((name) => (
        <Text key={name} size={13.5} weight="medium" style={[styles.secondary, styles.name]}>
          {name}
        </Text>
      ))}
      {more && (
        <TextAction
          label={say.seeAll(names.length)}
          onPress={() => setAll(true)}
          testID="messages.smsNames.seeAll"
        />
      )}
    </View>
  );
}

export function InsteadLine({ line }: { line: string }) {
  return (
    <Text
      size={13.5}
      weight="medium"
      style={[styles.secondary, styles.instead]}
      testID="messages.instead"
    >
      {line}
    </Text>
  );
}

const MARK = 15;

const styles = StyleSheet.create({
  reach: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  markAt: { paddingTop: 2 },
  secondary: { color: tokens.colorInkSecondary },
  words: { flex: 1, lineHeight: 13.5 * 1.4 },
  names: { paddingLeft: MARK + tokens.spaceXs, gap: 3 },
  name: { lineHeight: 13.5 * 1.45 },
  instead: { paddingLeft: MARK + tokens.spaceXs, lineHeight: 13.5 * 1.45 },
});
