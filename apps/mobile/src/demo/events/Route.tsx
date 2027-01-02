import { type Href, Redirect, router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { OrgSwitcherProvider } from '../OrgSwitcher.tsx';
import { ReachProvider, reachBack } from '../bandHolds/Reach.tsx';
import { type Place, switcherStateOf } from '../OrgSwitcherModel.ts';
import { EnquiriesWayIn } from '../../components/EnquiriesWayIn.tsx';
import { PHONE_TAB_BAR, type Tab } from '../../components/TodayCover.tsx';
import type { Tell } from '../../components/TodayParts.tsx';
import { tabFoot } from '../tabFoot.ts';
import { ToastTop } from '../toastTop.ts';
import { useCoverStatusBar } from '../Welcome.tsx';
import { layoutOf } from '../../components/settingsShell.ts';
import { settingsHref } from '../settings/Route.tsx';
import { lookingAs } from '../settings/sample.ts';
import { EventScreen } from './EventPage.tsx';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { type Opened, openerOf } from './opener.ts';
import { backToEvents } from './EventFrame.tsx';
import { EventsHomeRoute } from '../eventsHome/EventsHomeRoute.tsx';
import { type EventsLink, eventsStateOf } from '../eventsHome/eventsHomeLinks.ts';
import { EventsList } from './EventsList.tsx';
import { EventGone } from './EventGone.tsx';
import { areaLinkStateOf, linkStateOf } from './EventLink.ts';
import { EventLinkPage } from './EventLinkPage.tsx';
import { eventStateBeside, listStateOf } from './EventsModel.ts';
import { AT_READ, refusedStartOf } from './DeleteRefusal.ts';
import { autoStateOf } from '../messages/AutomaticModel.ts';
import { CopyCut, copyCutOf } from '../messages/CopyCut.ts';
import { messagesStateOf } from '../messages/MessagesModel.ts';
import { seatingStateOf } from '../seating/SeatingModel.ts';
import { kitchenAreaOf, kitchenStateOf } from '../kitchenSheet/kitchenSheet.ts';
import { kitchenLangOf } from '../kitchenSheet/kitchenWords.ts';
import { shareStart, shareStateOf } from '../shareTables/shareTables.ts';
import { guestsFromOf, guestsStateOf } from '../guests/GuestsModel.ts';
import { budgetStateOf, isStaffPayErased } from '../budget/BudgetModel.ts';
import { costsStateIn, costsStateOf } from '../costs/CostsModel.ts';
import { WEDDING } from '../budget/BudgetSample.ts';
import { briefingStateOf } from '../briefing/briefingModel.ts';
import { shiftStateOf } from '../shiftNotices/shiftNoticesModel.ts';
import { isStaffErased, rosterStateOf } from '../staffLink/StaffRosterModel.ts';
import { cardStateOf } from '../people/PeopleCardModel.ts';
import { areaOf, sampleEvent } from './EventsSample.ts';
import { say } from './EventsWords.ts';
import { movedEvent, movedNewEvent } from './movedLabels.ts';
import { originStateOf } from '../enquiries/EnquiryToEventModel.ts';
import { staffTopStart } from './staffTop.ts';
import { everyAreaStart } from './everyAreaAssistant.ts';
import { messagesStart } from './messagesReturn.ts';
import { CREATED_ID } from './NewEvent.tsx';
import {
  type Looking,
  type Shell,
  ShellContext,
  type ShellSection,
} from '../../components/settingsShell.ts';
import { PageToast } from '../../components/Summary.tsx';
import { type WayInState, wayInOf, wayInStateOf } from '../enquiries/WayInModel.ts';

const OWNER = lookingAs('owner');

/** Events on sample data, in Settings' shell: Today and Settings a tab away, and anything unbuilt said so. */
export function EventsShell({
  told: start,
  switcher,
  looking = OWNER,
  place = null,
  uplifted = false,
  children,
}: {
  told?: string | undefined;
  switcher?: string | undefined;
  place?: Place | null;
  looking?: Looking;
  /** Its page has the uplift's tab bar, so what it is told stands over that one (sc-190505). */
  uplifted?: boolean;
  children: ReactNode;
}) {
  const layout = layoutOf(useLayout().kind);
  const insets = useSafeAreaInsets();
  const back = reachBack(useLocalSearchParams<{ reach?: string }>().reach);
  const [told, setTold] = useState(start);
  const [toastTop, setToastTop] = useState<number | null>(null);
  /** No words take the last ones away. */
  const tell = useCallback<Tell>((words) => setTold(words || undefined), []);

  useCoverStatusBar('dark', false);

  const openSection = useCallback(
    (section: ShellSection) => router.push(settingsHref('owner', section)),
    [],
  );
  const toSettings = useCallback(() => router.push(settingsHref('owner', null)), []);
  const onTab = useCallback(
    (tab: Tab) => {
      if (tab === 'Today') router.replace(`/demo/today${back}` as Href);
      else if (tab === 'Settings') toSettings();
      else if (tab === 'Events') backToEvents();
      else router.replace('/demo/calendar');
    },
    [toSettings, back],
  );
  const shell = useMemo<Shell>(
    () => ({
      layout,
      viewer: 'owner',
      looking,
      open: null,
      openSection,
      toSettings,
      tell,
      onTab,
      listColumn: null,
    }),
    [layout, looking, openSection, toSettings, tell, onTab],
  );
  const foot = uplifted
    ? tabFoot(insets.bottom)
    : Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);

  return (
    <ShellContext.Provider value={shell}>
      <OrgSwitcherProvider state={switcherStateOf(switcher)} place={place} tell={tell}>
        <View style={styles.fill}>
          <ToastTop.Provider value={toastTop}>
            <ReachProvider>{children}</ReachProvider>
          </ToastTop.Provider>
          {told != null && (
            <PageToast
              words={told}
              onClose={() => setTold(undefined)}
              onAt={(at) => setToastTop(at?.top ?? null)}
              bottom={
                layout === 'phone'
                  ? foot + PHONE_TAB_BAR + tokens.spaceMd
                  : Math.max(insets.bottom, tokens.spaceLg)
              }
            />
          )}
        </View>
      </OrgSwitcherProvider>
    </ShellContext.Provider>
  );
}

/** /demo/events: the list, with ?state= for each of its states and ?deleted= after a delete. */
export function EventsRoute() {
  const params = useLocalSearchParams<EventsLink>();
  const moved = movedNewEvent(params.state);
  if (moved != null) return <Redirect href={moved as Href} />;
  const state = eventsStateOf(params);
  if (state != null) return <EventsHomeRoute state={state} link={params} />;
  const wayIn = wayInStateOf(params.state);
  if (wayIn != null) return <WayInRoute state={wayIn} />;

  return <ListRoute params={params} />;
}

function WayInRoute({ state }: { state: WayInState }) {
  const { i18n } = useTranslation();
  const way = wayInOf(state);
  const words = useMemo(
    () => i18n.cloneInstance({ lng: way.language, initAsync: false }),
    [i18n, way.language],
  );

  const pushedFor = useRef<WayInState | null>(null);

  useEffect(() => {
    if (!way.opensEnquiries || pushedFor.current === state) return undefined;
    const later = setTimeout(() => {
      pushedFor.current = state;
      router.push('/demo/enquiries' as Href);
    }, 600);

    return () => clearTimeout(later);
  }, [way.opensEnquiries, state]);

  return (
    <I18nextProvider i18n={words}>
      <EventsShell key={state}>
        <EventsList
          state={way.list}
          deleted={null}
          wayIn={
            way.enterprise && (
              <EnquiriesWayIn onPress={() => router.push('/demo/enquiries' as Href)} />
            )
          }
        />
      </EventsShell>
    </I18nextProvider>
  );
}

function ListRoute({
  params,
}: {
  params: { state?: string; deleted?: string; switcher?: string };
}) {
  const state = listStateOf(params.state);
  const deleted = sampleEvent(params.deleted);

  return (
    <EventsShell
      key={`${state ?? ''}:${deleted?.id ?? ''}:${params.switcher ?? ''}`}
      told={deleted == null ? undefined : say.deleted(deleted.name)}
      switcher={params.switcher}
    >
      <EventsList state={state} deleted={deleted?.id ?? null} />
    </EventsShell>
  );
}

/** /demo/events/[id]: one event, with ?state= for each phase, edit and question, or the draft made from an enquiry (sc-31232), and ?area= for an area, ?people= for Overview's People card, ?link= for opening it from its link (sc-80863), with ?area=messages opening Messages (sc-133431), ?from= for what it was opened over, ?pushed=1 when that screen is under it and ?q= for Search's term, with ?lang=es and ?refreshing=1 (sc-83008), ?area=staff heading with sc-3983's controls (sc-198028), ?lang= putting them in Spanish, French or Portuguese (sc-200194), the sample wedding on its side heading every area with Assistant, ?lang=es, fr or pt putting its frame in that language (sc-199588), and ?bell=open for an iPad's bell open over it (sc-84453); with ?area=messages, ?lang=es, fr or pt puts its frame in that language (sc-190507), ?state= is Messages' and ?auto= opens Automatic messages at that state (sc-3974). */
export function EventRoute() {
  const params = useLocalSearchParams<{
    id?: string;
    state?: string;
    area?: string;
    switcher?: string;
    as?: string;
    people?: string;
    filter?: string;
    staff?: string;
    briefing?: string;
    shift?: string;
    link?: string;
    from?: string;
    pushed?: string;
    q?: string;
    lang?: string;
    refreshing?: string;
    bell?: string;
    auto?: string;
    copy?: string;
  }>();
  const moved = movedEvent(params.state, params.area);
  if (moved != null) return <Redirect href={moved as Href} />;
  const linksTo = params.area === 'messages' ? 'messages' : null;
  const link = linksTo == null ? linkStateOf(params.link) : areaLinkStateOf(params.link);
  const opened: Opened = {
    opener: openerOf(params.from),
    pushed: params.pushed === '1',
    term: params.q ?? null,
    spanish: params.lang === 'es',
    refreshing: params.refreshing === '1',
    bell: params.bell === 'open',
  };
  const kitchen = kitchenStateOf(params.state);
  const area = areaOf(params.area) ?? kitchenAreaOf(kitchen);
  const staff = area === 'staff' ? rosterStateOf(params.staff) : null;
  const briefing = area === 'staff' ? briefingStateOf(params.briefing) : null;
  const shift = area === 'staff' ? shiftStateOf(params.shift) : null;
  // Without staff.read the event has no Staff: a deep link to it opens the event page, More open without it (sc-77903).
  const noStaff = staff === 'noRead';
  const from =
    area !== 'guests'
      ? null
      : params.filter === 'changed'
        ? 'changed'
        : guestsFromOf(params.filter);
  const messages = area === 'messages' ? messagesStateOf(params.state) : null;
  const auto = area === 'messages' && params.auto != null ? autoStateOf(params.auto) : null;
  const share = shareStateOf(params.state);
  const shareOpens = shareStart(share);
  const seating = shareOpens.plan ?? (area === 'seating' ? seatingStateOf(params.state) : null);
  // Without seating.read the event has no Seating, as Budget and Staff without theirs (sc-209020).
  const noSeating = shareOpens.reader === 'noSeating';
  const budget = area === 'budget' ? budgetStateOf(params.state) : null;
  // Only the wedding's Reports has the card, and without budget.read it keeps its coming panel (sc-106).
  const costs =
    area === 'reports' && params.id === WEDDING && params.as !== 'kemi'
      ? costsStateOf(params.state)
      : null;
  // Can edit has no Budget: a deep link to it opens the event page, More open without it (sc-93).
  const noBudget = area === 'budget' && (budget === 'no_budget' || params.as === 'kemi');
  const state =
    noBudget || noStaff || noSeating
      ? 'more'
      : isStaffErased(staff) || isStaffPayErased(budget)
        ? 'finished'
        : eventStateBeside(
            params.state,
            messages ?? (costs == null ? null : costsStateIn(params.state)),
          );
  const guests = area === 'guests' ? guestsStateOf(params.state) : null;
  const people = cardStateOf(params.people);
  const origin = params.id === CREATED_ID ? originStateOf(params.state) : null;

  if (link != null)
    return (
      <EventsShell key={link}>
        <EventLinkPage id={params.id} state={link} area={linksTo} opened={opened} />
      </EventsShell>
    );

  if (area === 'guests' && params.state === 'eventDeleted')
    return (
      <EventsShell switcher={params.switcher}>
        <EventGone />
      </EventsShell>
    );

  const page = (
    <EventsShell
      switcher={params.switcher}
      {...(refusedStartOf(state)?.canChange === false || state === 'makeLiveCannotSend'
        ? { looking: AT_READ }
        : {})}
    >
      <EventScreen
        key={`${params.id ?? ''}:${state ?? ''}:${area ?? ''}:${messages ?? ''}:${auto ?? ''}:${seating ?? ''}:${guests ?? ''}:${budget ?? ''}:${costs ?? ''}:${staff ?? ''}:${briefing ?? ''}:${shift ?? ''}:${people ?? ''}:${from ?? ''}:${origin ?? ''}:${share ?? ''}:${kitchen ?? ''}`}
        id={params.id}
        state={state}
        area={noBudget || noStaff || noSeating ? null : area}
        messages={messages}
        auto={auto}
        seating={seating}
        share={share}
        kitchen={kitchen}
        kitchenLang={kitchenLangOf(params.lang)}
        guests={guests}
        budget={budget}
        costs={costs}
        staff={staff}
        briefing={briefing}
        shift={shift}
        people={people}
        guestsFrom={from}
        without={noBudget ? 'budget' : noStaff ? 'staff' : noSeating ? 'seating' : undefined}
        origin={origin}
        opened={opened}
      />
    </EventsShell>
  );

  const staffTop = staffTopStart(area, staff, params.lang);
  const inMessages = messagesStart(area, params.lang);
  if (inMessages != null)
    return (
      <CopyCut.Provider value={copyCutOf(params.copy)}>
        <AssistantProvider start={inMessages}>{page}</AssistantProvider>
      </CopyCut.Provider>
    );

  if (staffTop != null) return <AssistantProvider start={staffTop}>{page}</AssistantProvider>;

  const everyArea = everyAreaStart(params.id, area, params.lang);

  return everyArea == null ? (
    page
  ) : (
    <AssistantProvider start={everyArea} landscapeOnly>
      {page}
    </AssistantProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.colorCard },
});
