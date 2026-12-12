import { useEffect, useRef } from 'react';
import { Keyboard, StyleSheet, View, type ViewInstance } from 'react-native';

import { Notice } from '../../components/Notice.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark } from './MessageMarks.tsx';
import { type SoirelyStop, type StopRefusal, noticeOf } from './SoirelyStop.ts';

export function StopNotice({
  stop,
  testID,
}: {
  stop: SoirelyStop | null | undefined;
  testID: string;
}) {
  const notice = noticeOf(stop);
  if (notice == null) return null;

  return (
    <View testID={testID}>
      <Notice tone="attention" mark="!" title={notice.title} body={notice.body} />
    </View>
  );
}

/** Each press is said at once and takes focus, so the keys go down. */
export function StopRefusalLine({
  refusal,
  press,
  end = false,
  testID,
}: {
  refusal: StopRefusal;
  press: number;
  end?: boolean;
  testID: string;
}) {
  const said = useRef<ViewInstance>(null);

  useEffect(() => {
    if (press === 0) return undefined;
    Keyboard.dismiss();
    readOut(refusal.words, { interrupts: true });
    const later = setTimeout(() => moveScreenReaderFocus(said.current), 500);

    return () => clearTimeout(later);
  }, [press, refusal.words]);

  if (press === 0) return null;

  return (
    <View
      ref={said}
      style={[styles.refused, end && styles.end]}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={refusal.words}
      testID={testID}
    >
      <View style={styles.markTop}>
        <DeliveryMark mark="notsent" side={16} />
      </View>
      <View style={styles.words}>
        <Text size={15} weight="semibold" accessible={false} style={styles.line}>
          {refusal.lead}
        </Text>
        {refusal.tail != null && (
          <Text size={15} weight="medium" accessible={false} style={[styles.line, styles.tail]}>
            {refusal.tail}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  refused: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  end: { alignSelf: 'flex-end', width: '100%', maxWidth: 520 },
  markTop: { paddingTop: 3 },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceXxs },
  line: { lineHeight: 15 * 1.4 },
  tail: { color: tokens.colorInkSecondary },
});
