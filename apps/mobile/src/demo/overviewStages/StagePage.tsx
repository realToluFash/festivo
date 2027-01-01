import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, type ViewInstance } from 'react-native';

import { Behind } from '../Behind.tsx';
import { sampleEvent } from '../events/EventsSample.ts';
import { GuestAnswersProvider, GuestAnswersRow } from '../events/GuestAnswers.tsx';
import { useGuestAnswers } from '../events/GuestAnswersContext.ts';
import { EventsShell } from '../events/Route.tsx';
import type { Choice } from '../guestList/guestListRules.ts';
import { OverviewPageScreen, type Ways } from '../overviewHome/OverviewHomeScreen.tsx';
import type { OverviewPage } from '../overviewHome/overviewHomeRules.ts';
import { type FormPart, type FormsStart, type OpenForm, useEventForms } from './StageForms.tsx';
import { guestsHref, isOver, wayTo } from './overviewStagesLinks.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import type { StageState } from './overviewStagesRules.ts';
import { type Told, VIEWER, VIEWER_LOOKING } from './overviewStagesSample.ts';
import {
  type Switch,
  answeredIn,
  arrive,
  eventOf,
  keepVisit,
  kept,
  roleLostIn,
  switched,
  switchesOf,
  toldFor,
  useVisit,
  visitNow,
} from './overviewStagesVisit.ts';

/** A row of guests opens the event's own list, on the reply it counts. A finished event's list is not drawn. */
function guestWays(told: Told): Ways {
  const { id } = told.event;
  const to = (filter: Choice | null) => () => router.push(guestsHref(id, filter) as Href);

  return isOver(told)
    ? {}
    : {
        'people-listed': to(null),
        'people-coming': to('coming'),
        'people-not-replied': to('noReply'),
        'people-cant-make': to('notComing'),
      };
}

function formWays(told: Told, openForm: OpenForm): Ways {
  const to = (part: FormPart) => (from: ViewInstance | null) => openForm(part, from);

  return told.reader.edits
    ? {
        'people-hosts': to('hosts'),
        'people-add-host': to('hosts'),
        allDates: to('dates'),
        'about-reply-by': to('replyBy'),
        'about-venue': to('venue'),
        'about-name': to('name'),
        'about-type': to('type'),
        'about-currency': to('currency'),
      }
    : {};
}

interface PageProps {
  page: OverviewPage;
  state: StageState;
  /** The event it is a page of, where the link names one. */
  event?: string | null;
  forms?: FormsStart;
  /** sc-224230's sample state, where the link names one. */
  answers?: string | undefined;
}

export function StagePage(props: PageProps) {
  const { state, event = null } = props;
  const [viewer] = useState(() => {
    const seen = visitNow().events[event ?? eventOf(state)];
    if (seen == null || (event == null && seen.state !== state)) arrive(state, null);

    return toldFor(visitNow(), state, event).reader === VIEWER;
  });

  return viewer ? (
    <EventsShell looking={VIEWER_LOOKING}>
      <Answered {...props} />
    </EventsShell>
  ) : (
    <EventsShell>
      <Answered {...props} />
    </EventsShell>
  );
}

/** sc-224230: what the host has answered for every guest stands over the page that opens it. */
function Answered(props: PageProps) {
  const { page, state, event = null, answers } = props;
  const [{ told, kept: left }] = useState(() => {
    const visit = visitNow();
    const found = toldFor(visit, state, event);

    return { told: found, kept: visit.answers[found.event.id] };
  });
  if (page !== 'settings') return <Page {...props} />;
  const named =
    event == null || event === told.event.id ? told.event : (sampleEvent(event) ?? told.event);

  return (
    <GuestAnswersProvider
      start={answers}
      event={named}
      kept={answers == null ? left : undefined}
      canChange={told.reader.edits}
      onPairs={(pairs) => keepVisit(answeredIn(visitNow(), told.event.id, pairs))}
      onRoleLost={() => keepVisit(roleLostIn(visitNow(), told.event.id))}
    >
      <Page {...props} />
    </GuestAnswersProvider>
  );
}

function Page({ page, state, event = null, forms: from }: PageProps) {
  const told = toldFor(useVisit(), state, event);
  const { id } = told.event;
  const answers = useGuestAnswers();
  const answering = answers != null && (answers.now.open || answers.now.draft != null);
  const [start] = useState(() => switchesOf(visitNow(), id, told.reader));
  const { openForm, forms, covered, dated, fromTop, datesRef } = useEventForms(
    told,
    (change) =>
      keepVisit(kept(visitNow(), id, { told: change(toldFor(visitNow(), state, event)) })),
    from,
  );
  const onChange = (key: Switch, on: boolean) =>
    keepVisit(switched(visitNow(), id, told.reader, key, on));

  return (
    <>
      <Behind covered={covered || answering} style={styles.fill}>
        <OverviewPageScreen
          page={page}
          shown={pageShownOf(told)}
          switches={{ ...start, onChange }}
          ways={{
            ...guestWays(told),
            ...formWays(told, openForm),
            'people-team': () => router.push(wayTo('people', told) as Href),
          }}
          notice={dated}
          fromTop={fromTop}
          datesRef={datesRef}
          toGuests={<GuestAnswersRow />}
        />
      </Behind>
      {forms}
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
