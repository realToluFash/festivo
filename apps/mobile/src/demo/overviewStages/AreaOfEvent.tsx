import { type Href, router } from 'expo-router';
import { type ReactNode, useMemo, useReducer, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { dateLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { type FrameIn, startOf as assistantOf } from '../assistant/assistantModel.ts';
import { BudgetScreen } from '../budget/BudgetScreen.tsx';
import {
  AreaPage,
  AreaTitle,
  EventBehindAt,
  EventBellAt,
  EventFrame,
} from '../events/EventFrame.tsx';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import { startOf as messagesOf } from '../messages/MessagesModel.ts';
import { MessagesScreen } from '../messages/MessagesScreen.tsx';
import { reduceReach } from '../messages/Reach.ts';
import { withOver } from '../openedFrom.ts';
import { StaffRoster } from '../staffLink/StaffRoster.tsx';
import { guestsHref, wayTo } from './overviewStagesLinks.ts';
import { opensSentence } from './overviewStagesRules.ts';
import { VIEWER, VIEWER_LOOKING, isTheWedding, shownSample } from './overviewStagesSample.ts';
import { type Seen, openEvent } from './overviewStagesVisit.ts';
import { useBehind } from './useBehind.ts';
import { useEventWays, useToGuests } from './useEventWays.ts';
import { useStageBell } from './useStageBell.tsx';

export type FrameArea = Exclude<AreaKey, 'overview'>;

/** /demo/event-area: an area whose own uplifted page is still to come, in the event's frame with the app's page as it is today, so every tab keeps the event's ‹ (sc-190507). */
export function AreaOfEvent({
  id,
  area,
  language = 'en',
}: {
  id: string;
  area: FrameArea;
  language?: FrameIn;
}) {
  const [seen] = useState(() => openEvent(id));
  const page = (
    <AssistantProvider start={{ ...assistantOf('titleMessages'), area, titleIn: language }}>
      <Within seen={seen} area={area} language={language} />
    </AssistantProvider>
  );

  return seen.told.reader === VIEWER ? (
    <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
  ) : (
    <EventsShell>{page}</EventsShell>
  );
}

function Within({ seen, area, language }: { seen: Seen; area: FrameArea; language: FrameIn }) {
  const { told } = seen;
  const { layout } = useShell();
  const [more, setMore] = useState(false);
  const ways = useEventWays(seen, language);
  const toGuests = useToGuests(told);
  const behind = useBehind();
  const bell = useStageBell(told.event.id);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const shown = useMemo(() => shownSample(told), [told]);
  const onArea = (next: AreaKey) => {
    if (next === area) return;
    const way = ways[AREA_WORDS[next]];
    if (next === 'guests') toGuests();
    else if (way != null) way();
    else router.push(wayTo(next, told) as Href);
  };
  const frame = {
    event: shown,
    now,
    onArea,
    more,
    onMore: setMore,
    without: told.reader.budget
      ? told.reader.seating
        ? undefined
        : ('seating' as const)
      : ('budget' as const),
  };
  const wedding = isTheWedding(told.event);
  const onChanged = () => {
    if (layout === 'phone')
      router.push(withOver(guestsHref(told.event.id, 'changed'), 'notifications') as Href);
    else toGuests('changed');
  };

  let page: ReactNode;
  if (area === 'messages' && wedding && told.reader.messages)
    page = <Messages {...frame} onChanged={onChanged} />;
  else if (area === 'budget' && wedding && told.reader.budget)
    page = (
      <BudgetScreen
        {...frame}
        state={null}
        locale={formattingLocale('en', getLocales()[0]?.languageTag)}
      />
    );
  else
    page = (
      <EventFrame {...frame} area={area}>
        {area === 'staff' && wedding ? (
          <AreaPage area={area} event={shown} locale={dateLocale()}>
            <StaffRoster state="populated" briefing={null} shift={null} />
          </AreaPage>
        ) : area === 'people' || area === 'guests' || area === 'seating' ? (
          <Stops area={area} name={told.event.name} />
        ) : (
          <AreaPage area={area} event={shown} locale={dateLocale()} />
        )}
      </EventFrame>
    );

  return (
    <EventBellAt.Provider value={bell}>
      <EventBehindAt.Provider value={behind}>{page}</EventBehindAt.Provider>
    </EventBellAt.Provider>
  );
}

function Messages(
  props: Pick<
    Parameters<typeof MessagesScreen>[0],
    'event' | 'now' | 'onArea' | 'more' | 'onMore' | 'onChanged'
  >,
) {
  const phone = useShell().layout === 'phone';
  const [m, dispatch] = useReducer(reduceReach, null, () => messagesOf(null, !phone));
  const pending = useRef(false);
  const sheetHolds = useRef(false);

  return (
    <MessagesScreen
      {...props}
      m={m}
      dispatch={dispatch}
      start={{ fix: false, push: false, keys: false, bell: 'bell' }}
      toSubject={{ asked: 0, pending, sheetHolds }}
    />
  );
}

function Stops({ area, name }: { area: 'people' | 'guests' | 'seating'; name: string }) {
  return (
    <>
      <AreaTitle area={area} />
      <View style={styles.card} testID={`demo.eventArea.${area}`}>
        <Text size={15} weight="medium" style={styles.words}>
          {opensSentence(area, name)}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderRadius: tokens.spaceXxl,
    backgroundColor: tokens.colorInset,
  },
  words: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.45 },
});
