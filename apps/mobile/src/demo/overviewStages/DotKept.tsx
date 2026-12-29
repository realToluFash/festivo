import { useContext } from 'react';
import { View, type ViewStyle, useWindowDimensions } from 'react-native';

import { TitleCap } from '../../components/Text.tsx';
import { useDrawnWidths } from '../../components/Title.tsx';
import { labelStart } from '../../layout/textSize.ts';
import { Grown, Words } from './StageMarks.tsx';
import { onOneLine } from './overviewStagesFit.ts';

/** Facts in one text whose dot stays with the word on each side of it. Where those are wider than `room` together, each fact takes a line of its own, with no dot. */
export function DotKept({
  facts,
  room,
  size,
  weight,
  ink,
  style,
}: {
  facts: readonly string[];
  room: number;
  size: number;
  weight: 'medium' | 'semibold';
  ink: string;
  style?: ViewStyle;
}) {
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap) ?? Infinity;
  const asked = size * useContext(Grown);
  const line = facts.join(onOneLine(' · '));
  const { ready, widest, measure } = useDrawnWidths(
    [line],
    asked,
    labelStart(asked, fontScale, cap),
    { weight },
  );
  const parts = room > 0 && ready && widest(line) > room ? facts : [line];

  return (
    <View style={style} accessible accessibilityLabel={facts.join(' · ')}>
      {measure}
      {parts.map((part) => (
        <Words key={part} size={size} weight={weight} ink={ink}>
          {part}
        </Words>
      ))}
    </View>
  );
}
