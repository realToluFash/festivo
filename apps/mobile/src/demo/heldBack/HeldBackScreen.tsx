import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { useShell } from '../../components/settingsShell.ts';
import { dateLocale } from '../../i18n/index.ts';
import { goBack } from '../DemoScreen.tsx';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { DraftProvider } from '../assistant/DraftState.tsx';
import { InsideEvent } from '../doorCode/Inside.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { useSwipeOff } from '../overviewStages/RootBack.tsx';
import { EventsShell } from '../events/Route.tsx';
import { HELD_EVENT, heldAreas, heldDatesOf, heldStarts } from './heldAssistant.ts';
import {
  heldBehind,
  heldBoardOf,
  type HeldBoard,
  heldHref,
  LEVEL_OF,
  opensBehindFirst,
} from './heldBackModel.ts';

/** /demo/held-back: an event held from outside, opened over another screen by a link or a push, with ‹ above its Overview (sc-113614) and Assistant where the bell is not (sc-169463); ?over=night|link|untitled|landing, ?level=view|checks|service, ?long=1 for a 40-character name behind, ?lang=es|fr, ?ask=open|summary|late|off|unavailable (All dates → opens the event's own All dates in this frame, ?ask=dates opens on it), ?pushed=1 once that screen is under it: a board opens the screen first and pushes the event over it, so ‹, the edge swipe and Android's back all pop to it. */
export function HeldBackRoute() {
  const params = useLocalSearchParams<{
    over?: string;
    level?: string;
    lang?: string;
    long?: string;
    pushed?: string;
    ask?: string;
  }>();
  const board = heldBoardOf(params);
  const first = opensBehindFirst(board);
  const { i18n } = useTranslation();
  const words = useMemo(
    () =>
      i18n.cloneInstance({
        lng: board.spanish ? 'es' : board.french ? 'fr' : 'en',
        initAsync: false,
      }),
    [i18n, board.spanish, board.french],
  );

  useEffect(() => {
    if (!first) return;
    const behind = heldBehind(board);
    if (behind == null) return;
    router.replace(behind.href as Href);
    router.push(heldHref({ ...board, pushed: true }) as Href);
    // The board's first open only: the pushed copy has pushed=1 and opens no second time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (first) return null;

  return (
    <I18nextProvider i18n={words}>
      <EventsShell>
        <Asks key={`${board.over}-${board.level}-${board.long}-${board.ask}`} board={board} />
      </EventsShell>
    </I18nextProvider>
  );
}

/** One conversation above the event, so All dates → and back keep it (sc-147479). */
function Asks({ board }: { board: HeldBoard }) {
  const { tell } = useShell();
  const { start, draft } = useMemo(() => heldStarts(board.level, board.ask), [board]);

  return (
    <AssistantProvider start={start}>
      <DraftProvider start={draft} onChip={tell}>
        <HeldBack board={board} />
      </DraftProvider>
    </AssistantProvider>
  );
}

/** The account landed on this event, so there is nothing to go back to. */
const stay = () => undefined;

function HeldBack({ board }: { board: HeldBoard }) {
  const { t } = useTranslation();
  const [at, setAt] = useState<'overview' | 'people'>('overview');
  const behind = heldBehind(board);
  useSwipeOff(behind == null);
  useSystemBack(behind == null, stay);
  const leave = (href: string) => {
    if (router.canGoBack()) router.back();
    else router.replace(href as Href);
  };

  return (
    <>
      <InsideEvent
        at={at}
        role={LEVEL_OF[board.level]}
        who="João Pereira"
        locale={dateLocale()}
        shown={{
          id: HELD_EVENT.id,
          name: HELD_EVENT.name,
          day: '2026-11-29',
          starts: '12:00',
          ends: { date: '2026-11-29', time: '18:00' },
          venue: 'The Kestrel Hotel, Southwark',
          job: board.level === 'service' ? 'Waiter' : null,
        }}
        behind={
          behind == null
            ? undefined
            : { name: behind.name, plain: t('frame.back'), onPress: () => leave(behind.href) }
        }
        asks={heldAreas(board.level)}
        dates={heldDatesOf(HELD_EVENT.id) ?? undefined}
        datesAtStart={board.ask === 'dates'}
        onAt={setAt}
        onSignOut={goBack}
        onAccount={() => router.push('/demo/settings/account?as=noOrg')}
      />
    </>
  );
}
