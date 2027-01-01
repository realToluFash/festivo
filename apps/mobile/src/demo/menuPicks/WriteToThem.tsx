import { useMemo, useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { WEDDING } from '../budget/BudgetSample.ts';
import { clockOf, shownEvent } from '../events/EventsModel.ts';
import { type AreaKey, type SampleEvent, sampleEvent } from '../events/EventsSample.ts';
import { AREA_WORDS, say } from '../events/EventsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import type { Action, Messages } from '../messages/MessagesModel.ts';
import { MessagesScreen } from '../messages/MessagesScreen.tsx';

/** sc-216604: New message opened by Write to them. ‹ Back on a phone and an upright iPad, and Menu in the sidebar on its side, go back to Who hasn't picked. */
export function WriteToThem(props: {
  m: Messages;
  dispatch: (action: Action) => void;
  thread: string | null;
  onBack: () => void;
}) {
  return (
    <EventsShell>
      <Composer {...props} />
    </EventsShell>
  );
}

function Composer({
  m,
  dispatch,
  thread,
  onBack,
}: {
  m: Messages;
  dispatch: (action: Action) => void;
  /** The message Write to them opened: another one opened since has Messages' own way back. */
  thread: string | null;
  onBack: () => void;
}) {
  const shell = useShell();
  const [more, setMore] = useState(false);
  const now = useMemo(() => clockOf(null), []);
  const event = useMemo(() => shownEvent(sampleEvent(WEDDING) as SampleEvent, now), [now]);
  const leave = m.open?.kind === 'draft' && m.thread?.id === thread ? onBack : null;
  useSystemBack(leave != null, onBack);

  const toArea = (area: AreaKey) => {
    if (area === 'menu') onBack();
    else if (area !== 'messages') shell.tell(say.ownDesign(AREA_WORDS[area]));
  };

  return (
    <MessagesScreen
      m={m}
      dispatch={dispatch}
      event={event}
      now={now}
      more={more}
      onMore={setMore}
      onArea={toArea}
      leave={leave}
      start={{ fix: false, push: false, bell: 'bell', keys: false }}
    />
  );
}
