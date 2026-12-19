import { useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { useMeasuredAt } from '../../components/Title.tsx';
import { atAccessibilitySizes, piecesIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { PUSH_REASON, PUSH_TITLE, pushAskSize } from './pushAskRules.ts';

/** One of the card's texts at its size × the text size, its words wrapping whole, stepped down alone while its widest word is wider than the card (sc-192307, sc-94028's rule). */
function FittedWords({
  text,
  size,
  room,
  bold,
}: {
  text: string;
  size: number;
  room: number;
  bold: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const start = size * fontScale;
  const weight = bold ? 'bold' : 'regular';
  const { widths, measure } = useMeasuredAt(
    start,
    piecesIn([text], Platform.OS),
    undefined,
    weight,
  );
  const known = widths.filter((width) => width != null);
  const ready = room > 0 && known.length === widths.length;
  const drawn = ready ? pushAskSize(size, fontScale, Math.max(...known), room) : start;
  const look = [
    !bold && styles.secondary,
    !ready && atAccessibilitySizes(fontScale) && styles.waiting,
  ];

  return (
    <>
      {measure}
      <Text
        // A new size mounts a new Text, so iOS never draws one size in the box laid out for another (sc-69816).
        key={drawn}
        size={drawn}
        weight={weight}
        allowFontScaling={false}
        {...(bold ? { accessibilityRole: 'header' as const } : {})}
        style={look}
      >
        {text}
      </Text>
    </>
  );
}

/** Turn on push? above the bell's items: main's card, each text keeping its words whole at every text size, the card growing to fit, Turn on and Not now at their full labels below (sc-192307). */
export function PushAsk({
  onAnswer,
  testID,
}: {
  onAnswer: (turnOn: boolean) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const [room, setRoom] = useState(0);

  return (
    <View style={styles.ask} testID={`${testID}.pushAsk`}>
      <View
        style={styles.words}
        onLayout={(event) => setRoom(Math.floor(event.nativeEvent.layout.width))}
      >
        <FittedWords text={t('notifications.pushAsk.title')} size={PUSH_TITLE} room={room} bold />
        <FittedWords
          text={t('notifications.pushAsk.reason')}
          size={PUSH_REASON}
          room={room}
          bold={false}
        />
      </View>
      <View style={styles.acts}>
        <Pill
          label={t('notifications.pushAsk.turnOn')}
          full={false}
          height={tokens.sizeHit}
          grows
          onPress={() => onAnswer(true)}
          testID={`${testID}.pushAsk.turnOn`}
        />
        <TextAction
          label={t('notifications.pushAsk.notNow')}
          wraps
          onPress={() => onAnswer(false)}
          testID={`${testID}.pushAsk.notNow`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ask: {
    gap: tokens.spaceXs,
    marginTop: tokens.spaceXs,
    marginBottom: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  words: { gap: tokens.spaceXs },
  acts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceLg,
    marginTop: tokens.spaceXs,
  },
  secondary: { color: tokens.colorInkSecondary },
  waiting: { opacity: 0 },
});
