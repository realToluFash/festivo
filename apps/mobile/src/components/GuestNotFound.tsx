import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { useReadOut } from './ReadOut.tsx';
import { Pill } from './SettingsParts.tsx';
import { Text } from './Text.tsx';

export function GuestNotFound({
  title,
  line,
  back,
  onBack,
}: {
  title: string;
  line: string;
  back: string;
  onBack: () => void;
}) {
  useReadOut(`${title}. ${line}`);

  return (
    <View style={styles.page} testID="guest.notFound">
      <Text size={20} weight="bold" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text size={15} weight="medium" style={styles.line}>
        {line}
      </Text>
      <View style={styles.back}>
        <Pill
          label={back}
          kind="secondary"
          height={tokens.sizeHit}
          full={false}
          grows
          onPress={onBack}
          testID="guest.notFound.back"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: 120, gap: 10 },
  title: { lineHeight: 20 * 1.3 },
  line: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.45 },
  back: { alignItems: 'flex-start', paddingTop: tokens.spaceXs },
});
