import { useLocalSearchParams } from 'expo-router';

import { MessagesTextSizeScreen } from '../../src/demo/messagesTextSize/MessagesTextSizeScreen.tsx';
import {
  listArrangementOf,
  listLanguageOf,
  listSizeOf,
} from '../../src/demo/messagesTextSize/messagesTextSizeRules.ts';

export default function DemoMessagesTextSize() {
  const { lang, list, arrangement } = useLocalSearchParams<{
    lang?: string;
    list?: string;
    arrangement?: string;
  }>();
  const start = {
    language: listLanguageOf(lang),
    size: listSizeOf(list),
    arrangement: listArrangementOf(arrangement),
  };

  return <MessagesTextSizeScreen key={JSON.stringify(start)} start={start} />;
}
