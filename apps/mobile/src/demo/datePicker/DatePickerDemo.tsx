import { useState } from 'react';

import { AutomaticScreen } from '../automaticMessages/AutomaticScreen.tsx';
import { EventsShell } from '../events/Route.tsx';
import { NewEvent } from '../newEvent/NewEvent.tsx';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { EVENT, type StateKey, startOf } from './datePickerStates.ts';
import { LinkOpens, linkOpening } from './linkOpens.ts';

/** A form with its calendar open, as if its date had been pressed. */
export function DatePickerDemo({ state, language }: { state: StateKey; language: Language }) {
  const { form, begins } = startOf(state);
  const [link] = useState(() => linkOpening(begins(speechIn(language))));

  return (
    <LinkOpens.Provider value={link}>
      {form === 'replyBy' ? (
        <AutomaticScreen state="reply-by" language={language} />
      ) : (
        <EventsShell>
          <NewEvent
            start={{ opens: { draft: EVENT, at: 'when' } }}
            language={language}
            opener="today"
          />
        </EventsShell>
      )}
    </LinkOpens.Provider>
  );
}
