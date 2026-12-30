import type { TrayFilter } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { moveThenSay, useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { repeatedTap } from '../guestList/repeatedTap.ts';
import type { Act } from './seatingRoomFlow.ts';
import { type Item, answerOf, resultWords } from './seatingRoomItems.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';

/** What Include was pressed for, and the words said for it once they are known: any others are read as usual. */
interface Answered {
  search: string;
  words?: string | null;
}

/** What a search found, said once: after a pause in the typing, or as those left out are included, when a reader goes on from the answer, or from the search if there is none. */
export function useSearchAnswer(
  { search, unsure }: TrayFilter,
  items: readonly Item[],
  act: (act: Act) => void,
) {
  const { t } = useSpeech();
  const words = resultWords(t, items);
  const answer = useRef<TextHandle>(null);
  const field = useRef<TextInputInstance>(null);
  const latest = useRef(words);
  const [tap] = useState(repeatedTap);
  const [answered, setAnswered] = useState<Answered | null>(null);
  if (answered != null) {
    if (answered.search !== search || !unsure) setAnswered(null);
    else if (answered.words === undefined) setAnswered({ search, words });
    else if (answered.words !== words) setAnswered(null);
  }
  const included = answered != null;

  useReadOut(included ? null : words, { afterTyping: search });
  useEffect(() => {
    latest.current = words;
  }, [words]);
  useEffect(() => {
    if (!included || latest.current == null) return undefined;

    return moveThenSay(latest.current, () =>
      moveScreenReaderFocus(answer.current ?? field.current),
    );
  }, [included]);

  return {
    answer,
    field,
    answersAt: answerOf(items),
    included,
    include: () => {
      tap.began();
      setAnswered({ search });
      act({ act: 'filter', filter: { unsure: true } });
    },
    tapGoesOn: tap.goesOn,
  };
}
