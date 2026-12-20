import { useLocalSearchParams } from 'expo-router';

import { MessagesTextSizeScreen } from '../../src/demo/messagesTextSize/MessagesTextSizeScreen.tsx';
import {
  listArrangementOf,
  listAtOf,
  listCountOf,
  listLanguageOf,
  listSenderOf,
  listSizeOf,
} from '../../src/demo/messagesTextSize/messagesTextSizeRules.ts';

export default function DemoMessagesTextSize() {
  const { lang, list, arrangement, sender, count, at } = useLocalSearchParams<{
    lang?: string;
    list?: string;
    arrangement?: string;
    sender?: string;
    count?: string;
    at?: string;
  }>();
  const start = {
    language: listLanguageOf(lang),
    size: listSizeOf(list),
    arrangement: listArrangementOf(arrangement),
    sender: listSenderOf(sender),
    count: listCountOf(count),
    at: listAtOf(at),
  };

  return <MessagesTextSizeScreen key={JSON.stringify(start)} start={start} />;
}
