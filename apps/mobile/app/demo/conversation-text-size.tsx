import { useLocalSearchParams } from 'expo-router';

import { ConversationTextSizeScreen } from '../../src/demo/conversationTextSize/ConversationTextSizeScreen.tsx';
import {
  talkArrangementOf,
  talkGuestOf,
  talkHistoryOf,
  talkLanguageOf,
} from '../../src/demo/conversationTextSize/conversationTextSizeRules.ts';

export default function DemoConversationTextSize() {
  const { lang, history, arrangement, seen, guest } = useLocalSearchParams<{
    lang?: string;
    history?: string;
    arrangement?: string;
    seen?: string;
    guest?: string;
  }>();
  const start = {
    language: talkLanguageOf(lang),
    history: talkHistoryOf(history),
    arrangement: talkArrangementOf(arrangement),
    seen: seen === 'yes',
    guest: talkGuestOf(guest),
  };

  return <ConversationTextSizeScreen key={JSON.stringify(start)} start={start} />;
}
