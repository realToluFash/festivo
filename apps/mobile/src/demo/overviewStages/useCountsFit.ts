import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { wordsIn } from '../../layout/textSize.ts';
import { countsStack } from './overviewStagesFit.ts';
import { STANDINGS, STANDING_WORDS } from './overviewStagesWhosHere.ts';

const WORDS = wordsIn(STANDINGS.flatMap((standing) => STANDING_WORDS[standing].count));

export function useCountsFit() {
  const [card, setCard] = useState(0);
  const [drawn, setDrawn] = useState<Readonly<Record<string, number>>>({});

  return {
    under: countsStack({
      card,
      word: Math.max(0, ...Object.values(drawn)),
      counts: STANDINGS.length,
    }),
    words: WORDS,
    onCard: ({ nativeEvent }: LayoutChangeEvent) => setCard(nativeEvent.layout.width),
    onWidth: (word: string, width: number) =>
      setDrawn((last) => (last[word] === width ? last : { ...last, [word]: width })),
  };
}
