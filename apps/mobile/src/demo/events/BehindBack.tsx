import { type ReactNode, useContext } from 'react';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';

import { BackPill, useBackWord } from '../../components/SettingsParts.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text, TitleCap } from '../../components/Text.tsx';
import {
  PILL_ABOVE,
  PILL_GAP,
  PILL_LEFT,
  PILL_RIGHT,
  backScale,
  pillBack,
} from '../../layout/focusedHeader.ts';
import { tokens } from '../../theme/tokens.ts';
import { behindWord } from './opener.ts';

/** Overview's ‹ over the screen behind the event: that screen's title while it sits whole at its size, else Back, as the iOS navigation bar does; the name is never stepped down or cut (sc-108272). */
export function BehindBack({
  name,
  short,
  onPress,
}: {
  name: string | null;
  short: string;
  onPress: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const back = pillBack(backScale(fontScale, useContext(TitleCap)));
  const word = useBackWord(name ?? short, back);

  if (name != null && behindWord(back, word.size) === 'name')
    return (
      <>
        {word.measure}
        <BackPill
          place={name}
          back={back}
          size={back.full}
          onPress={onPress}
          onLayout={word.onLayout}
          testID="event.behind.back"
        />
      </>
    );

  return <ShortBack word={short} onPress={onPress} measure={name == null ? null : word.measure} />;
}

/** ‹ Back, read as Back and a button rather than "Back to Back"; only where even Back is wider than its room does it step down, as every ‹ does (sc-37903). */
function ShortBack({
  word,
  onPress,
  measure,
}: {
  word: string;
  onPress: () => void;
  measure: ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const back = pillBack(backScale(fontScale, useContext(TitleCap)));
  const sized = useBackWord(word, back);

  return (
    <>
      {measure}
      {sized.measure}
      <Pressable
        onPress={onPress}
        onLayout={sized.onLayout}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={word}
        testID="event.behind.back"
      >
        <Glyph
          name="back"
          size={(back.glyph / back.least) * sized.size}
          ink={tokens.colorInk}
          weight={2.4}
        />
        <Text
          size={sized.size}
          weight="semibold"
          allowFontScaling={false}
          numberOfLines={1}
          accessible={false}
        >
          {word}
        </Text>
      </Pressable>
    </>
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
