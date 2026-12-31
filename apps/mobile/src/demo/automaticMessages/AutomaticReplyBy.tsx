import { FilledNotice } from '../addingGuests/AddingGuestsFilled.tsx';
import { type NoReply, savedNotice } from '../replyBy/replyByLines.ts';
import { ReplyBySheet } from '../replyBy/ReplyBySheet.tsx';
import { eventLine } from '../writeToGuests/writeLines.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Act, Layer } from './automaticFlow.ts';
import { dateSavedWords } from './automaticLines.ts';
import type { Hold } from './AutomaticParts.tsx';
import type { Guest, Setup } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';

function noReplyOf(guests: readonly Guest[]): NoReply {
  const without = guests.filter(({ standing }) => standing === 'noReply');

  return {
    guests: without.length,
    companions: without.reduce((sum, { companions }) => sum + companions, 0),
  };
}

/** Set a reply-by date: the event's own Reply by, told what this page knows of the event. */
export function SetReplyBy({
  layer,
  setup,
  act,
}: {
  layer: Extract<Layer, { kind: 'replyBy' }>;
  setup: Setup;
  act: (one: Act) => void;
}) {
  const { language } = useWords();
  const named = eventLine(useSpeech());
  const { event, replyBy, guests, now } = setup;

  return (
    <ReplyBySheet
      event={{
        named,
        startsAt: event.startsAt,
        zone: event.zone,
        saved: replyBy,
        noReply: noReplyOf(guests),
        now,
      }}
      language={language}
      saving={layer.saving}
      opens={layer.opens}
      onSave={(day) => act({ do: 'saveDate', day })}
      onClose={() => act({ do: 'close' })}
    />
  );
}

/** The date just saved, over the timeline until the page is left. The page says it as the sheet goes. */
export function ReplyBySaved({ setup, hold }: { setup: Setup; hold: Hold }) {
  const { language } = useWords();
  const { title, line } = savedNotice(dateSavedWords(language, setup));

  return (
    <FilledNotice
      ref={hold('saved')}
      kind="done"
      title={title}
      lines={[{ words: line }]}
      place="ends"
      testID="demo.automatic.dated"
    />
  );
}
