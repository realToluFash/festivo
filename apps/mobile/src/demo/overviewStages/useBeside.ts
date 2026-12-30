import { useContext } from 'react';
import { useWindowDimensions } from 'react-native';

import { TitleCap } from '../../components/Text.tsx';
import { capUnderTitle } from '../../layout/textSize.ts';

/** The size of a mark beside words of `size`: with the words as they draw, so no further than the page's title lets them. */
export function useBeside(size: number): (part?: number) => number {
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap) ?? Infinity;
  const drawn = size * Math.min(fontScale, capUnderTitle(cap, size));

  return (part = 0.9) => Math.round(drawn * part);
}
