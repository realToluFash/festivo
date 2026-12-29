import { useCallback } from 'react';

import { AddedToast } from '../addingGuests/AddingGuestsAsk.tsx';
import { type NoReply, savedLine } from '../replyBy/replyByLines.ts';
import { ReplyBySheet } from '../replyBy/ReplyBySheet.tsx';
import { speechIn } from '../replyBy/replyByWords.ts';
import { eventLine } from '../writeToGuests/writeLines.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Act, Layer } from './automaticFlow.ts';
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

export function ReplyBySaved({ setup, act }: { setup: Setup; act: (one: Act) => void }) {
  const { language } = useWords();
  const gone = useCallback(() => act({ do: 'dateSaid' }), [act]);
  const { event, replyBy, now } = setup;

  return (
    <AddedToast
      words={savedLine(speechIn(language), replyBy, { zone: event.zone, now })}
      onGone={gone}
      testID="demo.automatic.dated"
    />
  );
}
