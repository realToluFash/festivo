import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import {
  type BackSizing,
  backWordSize,
  PILL_ABOVE,
  PILL_GAP,
  PILL_LEFT,
  PILL_RIGHT,
} from '../../layout/focusedHeader.ts';
import { piecesIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { markAllSize, markAllStart, markAllUnder, phoneBack, pillWidth } from './bellSizeRules.ts';

export interface PhoneTop {
  measure: ReactNode;
  back: { sizing: BackSizing; size: number };
  markAt: number;
  under: boolean;
  pending: boolean;
  onRoom: (width: number) => void;
}

/** sc-107962: Back and Mark all read at the stand-in size, each whole; they share the row only where both fit whole on one line, else Mark all read goes under the title. Neither steps down for the other. */
export function usePhoneTop(scale: number, titleAt: number): PhoneTop {
  const { t } = useTranslation();
  const place = t('notifications.back');
  const label = t('notifications.markAllRead');
  const sizing = phoneBack(scale, titleAt);
  const markStart = markAllStart(scale);
  const pieces = piecesIn([label]);
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const at = (size: number, text: string) => widths[`${size}|${text}`];
  const keep = (size: number) => (text: string, width: number) => {
    const key = `${size}|${text}`;
    setWidths((now) => (now[key] === width ? now : { ...now, [key]: width }));
  };
  const word = at(sizing.full, place);
  const pieceWidths = pieces.map((piece) => at(markStart, piece));
  const widest = pieceWidths.every((width) => width != null)
    ? Math.max(...pieceWidths.map((width) => width ?? 0))
    : null;
  const markAt = widest == null || room === 0 ? markStart : markAllSize(scale, widest, room);
  const markWidth = at(markAt, label);
  const size = word == null || room === 0 ? sizing.full : backWordSize(sizing, word, room);
  const pending = room === 0 || word == null || widest == null || markWidth == null;
  const under =
    !pending && markAllUnder({ room, heading: pillWidth(sizing, word, size), markAll: markWidth });

  return {
    measure: (
      <>
        <MeasuredWords
          words={[place]}
          size={sizing.full}
          weight="semibold"
          allowFontScaling={false}
          onWidth={keep(sizing.full)}
        />
        <MeasuredWords
          words={pieces}
          size={markStart}
          weight="semibold"
          allowFontScaling={false}
          onWidth={keep(markStart)}
        />
        <MeasuredWords
          words={[label]}
          size={markAt}
          weight="semibold"
          allowFontScaling={false}
          onWidth={keep(markAt)}
        />
      </>
    ),
    back: { sizing, size },
    markAt,
    under,
    pending,
    onRoom: (width) => setRoom((now) => (now === width ? now : width)),
  };
}

/** Main's Back pill (SettingsParts' Back) drawn at the stand-in size rather than the device's. */
export function SizedBack({
  back,
  onPress,
  testID,
}: {
  back: PhoneTop['back'];
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const place = t('notifications.back');
  const { sizing, size } = back;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('frame.backTo', { place })}
      testID={testID}
    >
      <Glyph
        name="back"
        size={(sizing.glyph / sizing.least) * size}
        ink={tokens.colorInk}
        weight={2.4}
      />
      <Text
        size={size}
        weight="semibold"
        allowFontScaling={false}
        numberOfLines={1}
        accessible={false}
      >
        {place}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: PILL_GAP,
    paddingVertical: PILL_ABOVE,
    paddingLeft: PILL_LEFT,
    paddingRight: PILL_RIGHT,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  pressed: { opacity: tokens.opacityPressed },
});
