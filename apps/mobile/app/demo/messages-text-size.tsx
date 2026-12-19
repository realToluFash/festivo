import { useLocalSearchParams } from 'expo-router';

import { MessagesTextSizeScreen } from '../../src/demo/messagesTextSize/MessagesTextSizeScreen.tsx';
import {
  listArrangementOf,
  listLanguageOf,
  listSenderOf,
  listSizeOf,
} from '../../src/demo/messagesTextSize/messagesTextSizeRules.ts';

export default function DemoMessagesTextSize() {
  const { lang, list, arrangement, sender } = useLocalSearchParams<{
    lang?: string;
    list?: string;
    arrangement?: string;
    sender?: string;
  }>();
  const start = {
    language: listLanguageOf(lang),
    size: listSizeOf(list),
    arrangement: listArrangementOf(arrangement),
    sender: listSenderOf(sender),
  };

  return <MessagesTextSizeScreen key={JSON.stringify(start)} start={start} />;
}
