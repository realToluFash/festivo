import { useLocalSearchParams } from 'expo-router';

import { ConversationTextSizeScreen } from '../../src/demo/conversationTextSize/ConversationTextSizeScreen.tsx';
import {
  talkArrangementOf,
  talkGuestOf,
  talkDraftOf,
  talkHistoryOf,
  talkLanguageOf,
  talkSenderOf,
} from '../../src/demo/conversationTextSize/conversationTextSizeRules.ts';

export default function DemoConversationTextSize() {
  const { lang, history, arrangement, seen, guest, draft, focus, sender } = useLocalSearchParams<{
    lang?: string;
    history?: string;
    arrangement?: string;
    seen?: string;
    guest?: string;
    draft?: string;
    focus?: string;
    sender?: string;
  }>();
  const start = {
    language: talkLanguageOf(lang),
    history: talkHistoryOf(history),
    arrangement: talkArrangementOf(arrangement),
    seen: seen === 'yes',
    guest: talkGuestOf(guest),
    draft: talkDraftOf(draft),
    focus: focus === 'yes',
    sender: talkSenderOf(sender),
  };

  return <ConversationTextSizeScreen key={JSON.stringify(start)} start={start} />;
}
