import { View } from 'react-native';

import { Wording } from '../WholeLine.tsx';
import { useListWords } from './GuestListSpeech.tsx';
import type { NotReplied } from './guestListRules.ts';

/** Whom the No reply group waits for, in people: the reminder under it counts the guests it goes to. */
export function NotRepliedLine({ notReplied, size }: { notReplied: NotReplied; size: number }) {
  const { notRepliedWords } = useListWords();

  return (
    <View testID="demo.guestList.notReplied">
      <Wording size={size} line={1.4} figures accessible>
        {notRepliedWords(notReplied)}
      </Wording>
    </View>
  );
}
