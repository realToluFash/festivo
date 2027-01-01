import type { OrganisationEvent } from '@soirely/api-client';
import {
  type Choice,
  type EventArea,
  closedOf,
  rememberTabHolding,
  roleHolds,
  takesCardStep,
} from '@soirely/domain';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  createRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { NOT_OFFLINE, type ScreenOffline } from '../offline.ts';
import { type RemindedFrom, returnsTo, stillFrom } from '../kit/guestReminder.ts';
import { leaveThen } from '../leaveHeld.ts';
import { DESTINATION_HREF } from '../kit/appNav.ts';
import { conversationBadge } from '../kit/conversationBadge.ts';
import { forgetFigures } from '../kit/budgetStore.ts';
import { offersDelete } from '../kit/eventDelete.ts';
import { offersEdit } from '../kit/eventEdit.ts';
import { closesOnLatest, partLocked } from '../kit/eventOverview.ts';
import { DUPLICATING, backToOriginal } from '../kit/eventDuplicate.ts';
import {
  EDIT_AT_PARAM,
  EDIT_LEAVES,
  type EditPart,
  EVENT_AREA,
  EVENT_MESSAGE,
  BUDGET_OPENS,
  type EventPlace,
  GUESTS_FILTER,
  OPENS_DUE,
  areaBack,
  hiddenPlaces,
  seatInDetails,
} from '../kit/eventNav.ts';
import { markDeleted, takeCoverRefused } from '../kit/eventSaved.ts';
import { reportsShowsCosts } from '../kit/reportsCosts.ts';
import {
  CAME_FROM,
  chosenHref,
  heldOverScreen,
  outsideArea,
  outsideOn,
  shownPlaces,
  readsOverview,
  wayBack,
} from '../kit/outsideEvent.ts';
import { ASKS_END, SHOWN_EVENT } from '../kit/upToEvent.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { backRow } from '../layout/backRow.ts';
import { useLayout } from '../layout/useLayout.ts';
import { rereadAccount, switchOrganisation, useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { AppFrame } from './AppFrame.tsx';
import { AssistantSheet } from './assistant/AssistantFrame.tsx';
import { AssistantAtPaneTop } from './assistant/AssistantParts.tsx';
import { EventAssistant } from './assistant/EventAssistant.tsx';
import { BELL_ROW_END, BellRow } from './BellButton.tsx';
import { SwitchedNotice } from './SwitchedNotice.tsx';
import { bodyEdges } from './bodyEdges.ts';
import { SecondaryButton } from './Buttons.tsx';
import { DuplicateEvent } from './DuplicateEvent.tsx';
import { EventNotice } from './EventNotice.tsx';
import { EventPage } from './EventPage.tsx';
import { useTellGuests } from './TellGuests.tsx';
import { OutsideOverview } from './OutsideOverview.tsx';
import { EDIT_PARTS } from './EventEdits.tsx';
import { EventEditScreen } from './EventPartEdits.tsx';
import { EventGuests, type GuestsTop } from './EventGuests.tsx';
import { GuestsHeading } from './GuestsHeading.tsx';
import { EventPeople } from './EventPeople.tsx';
import { EventMenu } from './EventMenu.tsx';
import { KitchenSheetPage } from './KitchenSheet.tsx';
import { useKitchenSheet } from './useKitchenSheet.ts';
import { useKitchenWayIn } from './useKitchenWayIn.ts';
import { type BudgetBack, EventBudget } from './budget/EventBudget.tsx';
import { ReportsCosts } from './reports/ReportsCosts.tsx';
import type { SeatingOpens } from '../kit/seatingTap.ts';
import { EventSeating } from './seating/EventSeating.tsx';
import { useTableSharing } from './seating/useTableSharing.ts';
import { useConversationCounts } from './messages/useConversationCounts.ts';
import { EventMessages, type PageBack } from './messages/EventMessages.tsx';
import { EventNotFound, EventsFailed, OutsideNotFound, usePhaseOf } from './Events.tsx';
import { KeptRefreshing, Refreshing } from './Refreshing.tsx';
import { EventStrip } from './EventStrip.tsx';
import { PhoneAreaTitle } from './PhoneAreaTitle.tsx';
import { StaffRosterList } from './staff/StaffRosterList.tsx';
import { Screen } from './Screen.tsx';
import { StepScreen } from '../steps/StepScreen.tsx';
import { LoadingBlock, PageToast, TextAction, type ToastAt } from './Summary.tsx';
import type { ToastAction } from './Toast.tsx';
import { phoneTabBarClearance } from './TodayCover.tsx';
import { UnofferedFocus } from './UnofferedFocus.tsx';
import { Arrived } from './Skeleton.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text, type TextHandle } from './Text.tsx';
import { BodyTitle } from './Title.tsx';
import { PAGE_TITLE, pageTitle } from './topTitle.ts';
import { useSidebarCard } from './sidebarCard.ts';
import { backToEvents, eventTop } from '../kit/eventTop.ts';
import { overviewGivesWay } from '../kit/eventBack.ts';
import { toastOverPage } from '../kit/savedRowFocus.ts';
import { LIST_EDGES } from './listFrame.ts';
import { EdgeSwipeBack } from './useEdgeSwipeBack.ts';
import { useLeaveEvent } from './useLeaveEvent.ts';
import { useOpened } from './useOpened.ts';
import { useSystemBack } from './useSystemBack.ts';

interface Editing {
  part: EditPart;
  count: number;
  open: boolean;
  leaves: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  /** Closed by Save, which shows the saved toast. */
  saved?: boolean;
}

/** An event's page, a screen of its own pushed over Events, Happening now or Calendar (sc-22103). */
export function EventScreen({
  eventId,
  area: asked,
  opensMessage,
  opensPayers = false,
  filter = 'all',
  changedSince,
  copiedFrom,
  opensDuplicate = false,
  opensEdit,
  editLeaves = false,
  keepsTab,
  opensGuest,
  opensEndNow = false,
  cameFrom,
  chosen = false,
  searched,
  opensDue = false,
}: {
  eventId: string;
  area: EventPlace;
  /** The conversation Messages opens on, from the toast after Make live's Send them (sc-3971). */
  opensMessage?: string | undefined;
  /** Budget opens on Who is paying, from a link to it (sc-30200). */
  opensPayers?: boolean;
  /** The choice Guests opens on, from a figure that counts it (sc-3786). */
  filter?: Choice;
  /** Changed since you looked, from the look it counts from, when the bell opened it (sc-4331). */
  changedSince?: string | undefined;
  /** The event this one was duplicated from, when Duplicate opened it (sc-22145). */
  copiedFrom?: string | undefined;
  /** Opened by an Events card's Duplicate, so Duplicate is over the page as it opens. */
  opensDuplicate?: boolean;
  /** Opened by a link to the part's edit (sc-48600). */
  opensEdit?: EditPart | undefined;
  /** The link came from a screen in the app, an Events card's Change dates: Cancel goes back to it. From outside the app, Cancel closes onto the event's page (Decided, 15 Nov). */
  editLeaves?: boolean;
  /** Opened from Happening now, so Back returns to the tab that was showing. */
  keepsTab: boolean;
  /** The guest whose details Guests opens on, as a match in Search opens them (sc-39534). */
  opensGuest?: string | undefined;
  /** Opened by the night's End now, so End now's confirmation is over the page as it opens (sc-3895). */
  opensEndNow?: boolean;
  /** Chosen from the list of events held from outside, in this event: the way back if it has gone (sc-68438). */
  cameFrom?: string | undefined;
  /** Held from outside, chosen from Your events or the switcher's Events from outside: its Overview keeps no ‹ (sc-68438, sc-113614). */
  chosen?: boolean;
  /** What was typed in a tablet's Search, which closes before the event opens: ‹ Search opens it again with that (sc-83008). */
  searched?: string | undefined;
  /** Opened by a reminder's Everything due on <event>, so the Budget opens its Everything due (sc-102309). */
  opensDue?: boolean;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const signedIn = useSignedIn();
  const { account, organisation } = signedIn;
  const organisationId = organisation?.id;
  const phone = kind === 'phone';
  const navigation = useNavigation<{
    setParams(params: {
      [SHOWN_EVENT]?: string;
      [EVENT_AREA]?: EventPlace;
      [EVENT_MESSAGE]?: string | undefined;
      [BUDGET_OPENS]?: string | undefined;
      [GUESTS_FILTER]?: Choice | undefined;
      [DUPLICATING]?: string | undefined;
      [EDIT_AT_PARAM]?: string | undefined;
      [EDIT_LEAVES]?: string | undefined;
      [ASKS_END]?: string | undefined;
      [OPENS_DUE]?: string | undefined;
    }): void;
    getState():
      { routes: readonly { name?: string; params?: unknown }[]; index: number } | undefined;
  }>();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [partRows] = useState(
    () =>
      Object.fromEntries(EDIT_PARTS.map((part) => [part, createRef<ViewInstance>()])) as Record<
        EditPart,
        RefObject<ViewInstance | null>
      >,
  );
  const [guestsOffline, setGuestsOffline] = useState<ScreenOffline>(NOT_OFFLINE);
  const [seatingOffline, setSeatingOffline] = useState<ScreenOffline>(NOT_OFFLINE);
  const [refreshingBesideBack, setRefreshingBesideBack] = useState<boolean | null>(null);
  const [guestsTop, setGuestsTop] = useState<GuestsTop>({
    add: null,
    exports: null,
    back: null,
    toSearch: false,
    guest: null,
    holdsDraft: false,
    held: null,
  });
  const guestsAdd = useRef<ViewInstance>(null);
  const guestsExport = useRef<ViewInstance>(null);
  const [toast, setToast] = useState<{
    eventId: string;
    area: EventPlace;
    words: string;
    id?: string | undefined;
    action?: ToastAction | null | undefined;
    /** The Save it says, whose row rests above it with a screen reader on (sc-86228). */
    over?: Editing | undefined;
  } | null>(null);
  const [toastAt, setToastAt] = useState<ToastAt | null>(null);
  const [toastClosed, setToastClosed] = useState<{ of: Editing } | null>(null);
  const saves = useRef(0);
  const closeToast = () => {
    if (toast?.over != null) setToastClosed({ of: toast.over });
    setToast(null);
  };
  const withdrawToastAction = useCallback(
    () => setToast((was) => (was == null ? null : { ...was, action: null })),
    [],
  );
  const [duplicating, setDuplicating] = useState<{
    opener: RefObject<ScreenReaderTarget | null>;
    count: number;
    open: boolean;
  } | null>(null);
  const insets = useSafeAreaInsets();
  const [coverRefused, setCoverRefused] = useState<{ eventId: string; reason: string } | null>(
    null,
  );
  const title = useRef<TextHandle>(null);
  const cardName = useRef<TextHandle>(null);
  const outside = outsideOn(signedIn, eventId);
  const area = outside == null ? asked : outsideArea(outside.role, asked);
  // An event's link from another of the account's organisations moves it there once the event has loaded, said at the head of the area it opened until the person leaves it (sc-80863, sc-133431).
  const [moved, setMoved] = useState<{ into: string; area: EventPlace; words: string } | null>(
    null,
  );
  const opened = useOpened(
    eventId,
    account != null,
    organisation,
    outside != null,
    () => moveScreenReaderFocus(cardName.current ?? title.current),
    (into, landed) => {
      const name = signedIn.organisations.find(({ id }) => id === into)?.name;

      if (name == null) return;
      switchOrganisation(into, () => {
        landed();
        setMoved({ into, area, words: t('switcher.switched', { name }) });
      });
    },
    signedIn.organisations,
    area === 'staff',
  );
  if (moved != null && (area !== moved.area || moved.into !== organisationId)) setMoved(null);
  const switched = moved == null ? null : <SwitchedNotice said={moved} />;
  const { reload, freshen, change, refresh } = opened;
  const top = eventTop(kind, area, opened.kind);
  const { cardNamed, areaTitled } = top;
  const phoneStaffTitle = phone && areaTitled;
  const event = opened.kind === 'loaded' ? opened.event : null;
  const managesMessages = event?.permissions.includes('messages.manage') === true;
  const { result: conversationCounts, retry: readConversationCounts } = useConversationCounts({
    eventId: event?.permissions.includes('messages.read') ? event.id : null,
    readerId: account?.id ?? null,
    manages: managesMessages,
    overview: area === 'overview',
    refresh,
  });
  const messageBadge =
    conversationCounts.counts == null ? null : conversationBadge(conversationCounts.counts, t);
  const told = useTellGuests({
    event: outside == null ? event : null,
    phone,
    say: (words) => setToast({ eventId, area, words }),
    heading: title,
  });
  const sharing = useTableSharing({ eventId, event, change, told });
  const kitchenWay = useKitchenWayIn(area);
  const kitchenFrom = event == null ? null : kitchenWay.from;
  const kitchen = useKitchenSheet({
    eventId,
    accountId: account?.id ?? '',
    open: kitchenFrom != null,
    manages: event?.permissions.includes('menu.manage') === true,
    refresh,
  });
  const noStaff = event != null && !event.permissions.includes('staff.read');
  const noSeating = event != null && !event.permissions.includes('seating.read');
  const noBudget = event != null && !event.permissions.includes('budget.read');
  const hiddenAreas = event == null ? [] : hiddenPlaces(event.permissions);
  const creates = event != null && roleHolds(event, 'events.create');
  const manages = offersEdit(event);
  const deletes = offersDelete(event);
  const now = useServerNow();
  const phase = usePhaseOf(event, now);
  const card = useSidebarCard(event);
  const original = backToOriginal(eventId, eventId, copiedFrom);
  const gone =
    account != null &&
    organisation == null &&
    signedIn.pausedIn == null &&
    (opened.kind === 'notFound' || outside == null);
  const away = gone ? wayBack(signedIn, eventId, cameFrom, now) : null;
  const listsGone = opened.kind === 'notFound' && outside != null;

  useEffect(() => {
    if (listsGone) void rereadAccount().catch(() => undefined);
  }, [listsGone]);

  useEffect(() => {
    navigation.setParams({ [SHOWN_EVENT]: eventId });
  }, [navigation, eventId]);

  useEffect(() => {
    if (organisationId != null && outside == null && phase != null && !keepsTab) {
      rememberTabHolding(organisationId, phase);
    }
  }, [organisationId, outside, phase, keepsTab]);

  useFocusEffect(
    useCallback(() => {
      setCoverRefused(takeCoverRefused());
      freshen();
    }, [freshen]),
  );

  // A pushed page's way back on a phone, which Messages hands up as Guests does its record's.
  const [messagesBack, setMessagesBack] = useState<PageBack | null>(null);
  const [budgetBack, setBudgetBack] = useState<BudgetBack | null>(null);
  const guestsClear = area === 'guests' && guestsOffline.stale == null;
  const eventStale = opened.stale != null;

  // Each answer after a return is the guests' load's, which the event's watch leaves alone (sc-27096), so without this the event's band never clears. It also fires on entering Guests, before their first read answers.
  useEffect(() => {
    if (guestsClear && eventStale) freshen();
  }, [guestsClear, eventStale, freshen]);

  const chooseArea = (next: EventPlace, choice?: Choice) =>
    navigation.setParams({ [EVENT_AREA]: next, [GUESTS_FILTER]: choice });
  /** Menu chosen while its Kitchen sheet is open shows Menu. */
  const toArea = (next: EventPlace) => {
    // Choosing Guests again resets its filter, which starts Guests again and would lose the draft it holds.
    if (next === 'guests' && area === 'guests' && guestsTop.holdsDraft) return;
    leaveThen(() => {
      if (next === 'menu') kitchenWay.leave();
      chooseArea(next);
    });
  };
  const staffClosed = noStaff && area === 'staff';
  const seatingClosed = noSeating && area === 'seating';
  const budgetClosed = noBudget && area === 'budget';

  useEffect(() => {
    if (staffClosed || seatingClosed || budgetClosed)
      navigation.setParams({ [EVENT_AREA]: 'overview' });
  }, [staffClosed, seatingClosed, budgetClosed, navigation]);

  // Nothing from an event's budget stays on a device that can no longer read it (sc-93).
  const budgetGone = noBudget || opened.kind === 'notFound';
  useEffect(() => {
    if (budgetGone) void forgetFigures(eventId);
  }, [budgetGone, eventId]);

  const [seatingOpens, setSeatingOpens] = useState<SeatingOpens | null>(null);
  const seatingOpened = useCallback(() => setSeatingOpens(null), []);
  const toSeating = (opens: SeatingOpens) => {
    setSeatingOpens(opens);
    chooseArea('seating');
  };
  const [reminding, setReminding] = useState<readonly string[] | null>(null);
  const reminderOpened = useCallback(() => setReminding(null), []);
  const [remindedFrom, setRemindedFrom] = useState<RemindedFrom | null>(null);
  const guestShown = useCallback(
    (open: string | null) => setRemindedFrom((was) => stillFrom(was, open)),
    [],
  );
  const reminded = returnsTo(remindedFrom, changedSince);
  const remind = (guestId: string) => {
    setReminding([guestId]);
    setWroteFromPicks(false);
    setRemindedFrom({ guestId, since: changedSince });
    navigation.setParams({ [EVENT_AREA]: 'messages' });
  };
  /** Messages was opened by Write to them on the Menu (sc-216604), so its Back, and Menu in the sidebar, land on Who hasn't picked. */
  const [wroteFromPicks, setWroteFromPicks] = useState(false);
  if (wroteFromPicks && area !== 'menu' && area !== 'messages') setWroteFromPicks(false);
  const backOnPicks = useCallback(() => setWroteFromPicks(false), []);
  const writeToThem = (guestIds: readonly string[]) => {
    setReminding(guestIds);
    setWroteFromPicks(true);
    navigation.setParams({ [EVENT_AREA]: 'messages' });
  };
  const toGuests = (choice?: Choice) => {
    setRemindedFrom(null);
    chooseArea('guests', choice);
  };
  const eventLeave = useLeaveEvent(eventId, { searched, copiedFrom });
  const { behind } = eventLeave;
  const leave = eventLeave.onPress;
  const backPlace = areaBack(area, phone ? opensGuest : undefined, top.inEvent);
  const fromSearch = backPlace === 'search';
  const areaBackTo = backPlace === 'overview' ? () => toArea('overview') : leave;
  // Who is paying goes back to Budget, and a payer to Who is paying, before Budget goes back to Overview (sc-30200).
  const back =
    kitchenFrom != null
      ? () => {
          kitchenWay.close();
          if (kitchenFrom === 'overview') chooseArea('overview');
        }
      : area === 'budget' && budgetBack != null
        ? budgetBack.go
        : areaBackTo;
  const backs = outside == null || area !== 'overview' || heldOverScreen(behind, chosen);
  const bare = area === 'overview' && outside != null && readsOverview(outside.role);
  const behindBack = eventLeave.back;
  const backLabel = fromSearch ? t('todayScreen.search') : t('eventNav.overview');

  useSystemBack(backs, back);

  const partRef = (part: EditPart): RefObject<ViewInstance | null> => partRows[part];
  const nobody = useRef<ScreenReaderTarget>(null);
  const openEdit = (
    part: EditPart,
    opener: RefObject<ScreenReaderTarget | null>,
    leaves = false,
  ) => {
    setEditing((was) => ({ part, count: (was?.count ?? 0) + 1, open: true, leaves, opener }));
  };
  const closeEdit = (opener?: RefObject<ScreenReaderTarget | null>) =>
    setEditing((was) =>
      was == null
        ? was
        : { ...was, open: false, saved: false, ...(opener == null ? {} : { opener }) },
    );
  const onEdit = manages ? openEdit : undefined;
  const [linked, setLinked] = useState<EditPart | undefined>();

  if (event != null && opensEdit !== linked) {
    setLinked(opensEdit);
    if (opensEdit != null && manages && !partLocked(opensEdit, phase ?? event.phase))
      openEdit(opensEdit, partRef(opensEdit), editLeaves);
  }
  const loaded = event != null;

  useEffect(() => {
    if (opensEdit != null && loaded)
      navigation.setParams({ [EDIT_AT_PARAM]: undefined, [EDIT_LEAVES]: undefined });
  }, [opensEdit, loaded, navigation]);
  const onDuplicate = creates
    ? (opener: RefObject<ScreenReaderTarget | null>) =>
        setDuplicating((now) => ({ opener, count: (now?.count ?? 0) + 1, open: true }))
    : undefined;
  const fromList = useRef(opensDuplicate);

  useEffect(() => {
    if (!fromList.current || event == null || !creates) return;
    fromList.current = false;
    navigation.setParams({ [DUPLICATING]: undefined });
    setDuplicating({ opener: cardName.current == null ? title : cardName, count: 1, open: true });
  }, [event, creates, navigation]);
  const onDeleted = deletes
    ? (gone: OrganisationEvent) => {
        markDeleted(gone.name);
        router.dismissTo(DESTINATION_HREF.events);
      }
    : undefined;

  const body =
    event != null ? (
      area === 'overview' && outside != null && readsOverview(outside.role) ? (
        <Arrived style={styles.bareStack}>
          {kind === 'tabletLandscape' && <AssistantAtPaneTop />}
          <OutsideOverview
            event={event}
            held={outside}
            you={kind === 'tabletLandscape' ? null : { name: account?.name ?? '' }}
            nameRef={cardNamed ? cardName : undefined}
            onGuests={() => toGuests()}
            onPeople={() => chooseArea('people')}
            onCheckIn={
              outside.role === 'can_check_in' && kind !== 'tabletLandscape'
                ? () =>
                    router.push({
                      pathname: '/events/[id]/check-in',
                      params: { id: event.id, [CAME_FROM]: cameFrom },
                    })
                : null
            }
          />
        </Arrived>
      ) : area === 'overview' ? (
        <Arrived style={styles.stack}>
          <EventPage
            kind={kind}
            event={event}
            onGuests={toGuests}
            onPeople={() => chooseArea('people')}
            messageCounts={managesMessages ? conversationCounts : null}
            onRetryMessageCounts={readConversationCounts}
            onOpenMessages={() =>
              navigation.setParams({ [EVENT_AREA]: 'messages', [EVENT_MESSAGE]: undefined })
            }
            onOpenSeating={() => {
              sharing.setArriving(true);
              chooseArea('seating');
            }}
            onOpenKitchen={() => {
              kitchenWay.open('overview');
              chooseArea('menu');
            }}
            kitchenRef={kitchenWay.rowRef}
            nameRef={cardNamed ? cardName : undefined}
            manages={manages}
            takes={(action) => takesCardStep(event, action)}
            onChange={change}
            onEdit={onEdit}
            partRef={partRef}
            watched={{ refresh, underBand: eventStale }}
            closedOnto={editing?.open === false ? editing : null}
            toast={
              toast?.eventId === eventId && toast.area === area
                ? toastOverPage(toast, toastAt)
                : null
            }
            toastClosed={toastClosed}
            onDuplicate={onDuplicate}
            onDeleted={onDeleted}
            tell={(words, action) => setToast({ eventId, area, words, action })}
            onMessages={(messageId) =>
              navigation.setParams({ [EVENT_AREA]: 'messages', [EVENT_MESSAGE]: messageId })
            }
            opensEndNow={opensEndNow}
            onEndNowOpened={() => navigation.setParams({ [ASKS_END]: undefined })}
            moved={moved}
            untold={told.banner}
            notice={
              coverRefused?.eventId === eventId ? (
                <EventNotice
                  tone="broken"
                  words={t('eventCover.createdWithout', { reason: coverRefused.reason })}
                  actions={
                    onEdit == null ? null : (
                      <TextAction
                        label={t('eventCover.upload')}
                        glyph="camera"
                        onPress={() => {
                          setCoverRefused(null);
                          onEdit('cover', partRef('cover'));
                        }}
                        testID="events.page.coverRefused.upload"
                      />
                    )
                  }
                />
              ) : null
            }
          />
        </Arrived>
      ) : area === 'people' ? (
        <EventPeople
          key={event.id}
          event={event}
          tell={(words) => setToast(words == null ? null : { eventId, area, words })}
        />
      ) : area === 'staff' && !noStaff ? (
        <View style={styles.stack} testID="events.area.staff">
          <EventStrip event={event} phase={phase ?? event.phase} now={now} />
          <StaffRosterList
            key={event.id}
            eventId={event.id}
            when={event}
            manages={event.permissions.includes('staff.manage')}
            eventFinished={(phase ?? event.phase) === 'finished'}
            reloadEvent={reload}
            entries={<HoursEntry event={event} />}
            tell={(words) => setToast(words == null ? null : { eventId, area, words })}
          />
        </View>
      ) : reportsShowsCosts(area, kind, event.permissions) ? (
        <View style={styles.stack} testID="events.area.reports">
          <EventStrip event={event} phase={phase ?? event.phase} now={now} />
          <ReportsCosts
            key={event.id}
            event={event}
            phase={phase}
            onBudget={() => navigation.setParams({ [EVENT_AREA]: 'budget' })}
            onEventStale={reload}
          />
        </View>
      ) : (
        <PlaceholderArea
          area={area}
          action={
            area === 'schedule' ? (
              <RunViewEntry event={event} happening={phase === 'happening_now'} />
            ) : null
          }
        >
          <EventStrip event={event} phase={phase ?? event.phase} now={now} />
        </PlaceholderArea>
      )
    ) : opened.kind === 'notFound' ? (
      <EventNotFound onBack={() => backToEvents(router)} />
    ) : opened.kind === 'failed' ? (
      <EventsFailed
        words={t('eventsScreen.failedLoadEvent')}
        onRetry={opened.retry}
        testID="events.page.retry"
      />
    ) : (
      <LoadingBlock words={t('eventsScreen.loadingEvent')} />
    );

  const guests = area === 'guests' && event != null;
  const menu = area === 'menu' && event != null;
  const messages = area === 'messages' && event != null;
  const budget = area === 'budget' && event != null && !noBudget;
  const seating = area === 'seating' && event != null && !noSeating;

  // The link's Who is paying opens once: Budget chosen again later opens on the tab.
  useEffect(() => {
    if (opensPayers && budget) navigation.setParams({ [BUDGET_OPENS]: undefined });
  }, [opensPayers, budget, navigation]);
  const refreshingNow =
    opened.refreshing ||
    (guests && guestsOffline.refreshing) ||
    (phone && seating && seatingOffline.refreshing);
  const refreshing = refreshingNow ? (
    <Refreshing testID="events.page.refreshing" wraps={guests || area === 'overview'} />
  ) : null;
  const underTitle =
    area === 'people' && event != null ? (
      <Text size={15} weight="medium" style={[styles.secondary, phone && styles.nameUnderTitle]}>
        {event.name}
      </Text>
    ) : undefined;
  const guestBack = guests ? guestsTop.back : null;
  const guestPage = phone && guests && guestsTop.guest != null;
  const overviewBack = area === 'overview' && backs && top.frameBack != null && !bare;
  const besideBackRow = backRow({
    phone,
    guestsList: guests && guestBack == null,
    guestPage,
    seating,
    cardNamed,
    overview: overviewGivesWay(kind, overviewBack),
  });
  const keptRefreshing = guestPage ? (
    <KeptRefreshing
      testID="events.page.refreshing"
      showing={refreshingNow && guestsTop.guest === 'loaded'}
    />
  ) : null;
  const ownLine =
    besideBackRow === 'givingWay' && refreshingBesideBack === false && refreshingNow ? (
      <Refreshing testID="events.page.refreshing" wraps />
    ) : null;
  const titledInList = areaTitled || guests || menu || messages || seating || budget;
  const comingArea = event != null && !seating && COMING_AREAS.includes(area);
  const underAreaTitle = comingArea || (event == null && top.inEvent && area !== 'overview');
  const frameBack = !backs
    ? undefined
    : messages && messagesBack != null
      ? {
          label: messagesBack.label,
          onPress: messagesBack.go,
          ...(messagesBack.plain === true
            ? { orBack: { place: null, plain: messagesBack.label } }
            : {}),
        }
      : kitchenFrom != null
        ? { label: t(`eventNav.${kitchenFrom}`), onPress: back }
        : budget && budgetBack != null
          ? { label: budgetBack.label, onPress: budgetBack.go }
          : guestBack != null
            ? {
                label: guestsTop.holdsDraft
                  ? t('guestList.addGuest')
                  : guestsTop.toSearch
                    ? t('todayScreen.search')
                    : t('eventNav.guests'),
                onPress: guestBack,
              }
            : top.frameBack === 'area'
              ? fromSearch || area !== 'overview'
                ? { label: backLabel, onPress: back }
                : { ...behindBack, onPress: back }
              : top.frameBack === 'events' && (outside == null || area === 'overview')
                ? { ...behindBack, onPress: leave }
                : undefined;

  // With no organisation there is no frame to stand in: no Events to go back to and no tabs, only the way on (sc-68438).
  if (away != null)
    return (
      <StepScreen>
        <OutsideNotFound
          back={away.kind === 'event' ? away.event.name : null}
          onBack={() => {
            void rereadAccount()
              .catch(() => undefined)
              .then(() =>
                away.kind === 'event'
                  ? router.replace(chosenHref(away.event.id))
                  : router.replace('/'),
              );
          }}
        />
      </StepScreen>
    );

  // New message on a phone draws its own one bar, and the as-of band goes under it rather than under the clock (sc-32077).
  const ownBar = phone && messages && messagesBack?.ownBar === true;
  // Seating says offline in its own band or pill, with the time its plan was read (sc-5034).
  const ownOffline = ownBar || (area === 'seating' && !noSeating);

  const frame = (
    <AppFrame
      current="events"
      title={t(`eventNav.${area}`)}
      titleRef={title}
      untitled={cardNamed || titledInList}
      shownTitle={cardNamed ? null : t(`eventNav.${area}`)}
      bareList={!top.inEvent}
      offline={guests ? (guestsOffline.stale ?? opened.stale) : ownOffline ? null : opened.stale}
      besideBack={
        besideBackRow === 'givingWay'
          ? { status: keptRefreshing ?? refreshing, onPlaced: setRefreshingBesideBack }
          : besideBackRow === 'beside'
            ? refreshing
            : undefined
      }
      besideTitle={titledInList || phone ? undefined : refreshing}
      back={frameBack}
      backInBody={top.frameBack == null}
      ownChrome={ownBar}
      inEvent={
        top.inEvent
          ? {
              area,
              messageBadge,
              onArea: (next: EventPlace) =>
                next === 'budget' && area === 'budget' && budgetBack != null
                  ? budgetBack.toTab()
                  : toArea(next),
              card,
              up:
                original != null ? { label: t('timeline.backToEvent'), onPress: leave } : undefined,
              outside:
                outside == null ? undefined : { id: outside.id, role: outside.role, cameFrom },
              hidden: hiddenAreas.length === 0 ? undefined : hiddenAreas,
              bare,
              underTabs: phone && messages,
            }
          : undefined
      }
      underTitle={titledInList ? undefined : underTitle}
    >
      <EdgeSwipeBack
        active={area !== 'overview' && guestBack == null && !(messages && messagesBack != null)}
        onBack={back}
      />
      {guests ? (
        <EventGuests
          key={`${event.id}.${filter}.${changedSince ?? ''}`}
          event={event}
          cameFrom={cameFrom}
          filter={filter}
          changedSince={changedSince}
          opens={reminded ?? opensGuest}
          leave={fromSearch && (reminded ?? opensGuest) === opensGuest ? leave : undefined}
          phase={phase}
          now={now}
          onEventChange={change}
          onEventStale={reload}
          offerLink={told.offerLink}
          addRef={guestsAdd}
          exportRef={guestsExport}
          tell={(words, action) => setToast({ eventId, area, words, action })}
          onMessages={(messageId) =>
            navigation.setParams({ [EVENT_AREA]: 'messages', [EVENT_MESSAGE]: messageId })
          }
          withdrawAction={withdrawToastAction}
          onSeating={seatInDetails(event.permissions) ? toSeating : undefined}
          onRemind={remind}
          onShown={guestShown}
          onTop={setGuestsTop}
          refreshLine={refreshingBesideBack === false ? keptRefreshing : null}
          heading={
            <>
              <GuestsHeading
                kind={kind}
                titleRef={title}
                refreshing={
                  besideBackRow === 'givingWay' && refreshingBesideBack !== false
                    ? null
                    : refreshing
                }
                exports={
                  guestsTop.exports == null
                    ? null
                    : {
                        onPress: guestsTop.exports,
                        offline: guestsOffline.stale != null,
                        ref: guestsExport,
                      }
                }
                onAdd={guestsTop.add ?? null}
                held={guestsTop.held}
                addRef={guestsAdd}
              />
              {switched}
            </>
          }
          onOffline={setGuestsOffline}
        />
      ) : kitchenFrom != null && event != null ? (
        <KitchenSheetPage
          key={`${event.id}.kitchen`}
          sheet={kitchen}
          event={event}
          kind={kind}
          titleRef={title}
          back={{ label: t(`eventNav.${kitchenFrom}`), onPress: back }}
        />
      ) : menu && event != null ? (
        <EventMenu
          key={event.id}
          event={event}
          kind={kind}
          titleRef={title}
          onGuests={() => toGuests()}
          onKitchenSheet={() => kitchenWay.open('menu')}
          kitchenRef={kitchenWay.pillRef}
          phase={phase ?? event.phase}
          now={now}
          onWrite={writeToThem}
          returned={wroteFromPicks}
          onReturned={backOnPicks}
          switched={switched}
        />
      ) : budget && event != null ? (
        <EventBudget
          key={event.id}
          event={event}
          phase={phase}
          kind={kind}
          now={now}
          titleRef={title}
          onEventStale={reload}
          opensPayers={opensPayers}
          onBack={setBudgetBack}
          opensDue={opensDue}
          onDueOpened={() => navigation.setParams({ [OPENS_DUE]: undefined })}
        />
      ) : seating && event != null ? (
        <EventSeating
          key={event.id}
          event={event}
          phase={phase}
          titleRef={title}
          opens={seatingOpens}
          onOpened={seatingOpened}
          sharing={sharing}
          onOffline={setSeatingOffline}
          refreshStatus={ownLine}
          switched={switched}
        />
      ) : messages && event != null ? (
        <EventMessages
          key={`${event.id}.${opensMessage ?? ''}`}
          event={event}
          untold={told.banner}
          toldSends={told.sent}
          opens={opensMessage}
          remind={reminding}
          onReminded={reminderOpened}
          fromPicks={wroteFromPicks}
          onLeaveReminder={() =>
            navigation.setParams({ [EVENT_AREA]: wroteFromPicks ? 'menu' : 'guests' })
          }
          kind={kind}
          titleRef={title}
          onBack={setMessagesBack}
          offline={opened.stale}
          moved={moved}
          onReplyBy={
            onEdit != null && !partLocked('replyBy', phase ?? event.phase)
              ? (opener) => onEdit('replyBy', opener)
              : undefined
          }
        />
      ) : (
        <UnofferedFocus style={styles.fill} headId={area === 'overview' ? BELL_ROW_END : undefined}>
          <Screen
            edges={bodyEdges(kind)}
            topUnderBand={bare && kind !== 'tabletLandscape' ? 18 : undefined}
            contentStyle={{
              ...(phone
                ? cardNamed
                  ? styles.phoneUntitled
                  : styles.phone
                : kind === 'tabletPortrait'
                  ? styles.tabletPortrait
                  : cardNamed
                    ? styles.landscapeUntitled
                    : styles.tabletLandscape),
              ...(area === 'people' ? PEOPLE_UNDER_NAME[kind] : null),
              ...(underAreaTitle ? AREA_UNDER_TITLE[kind] : null),
              ...(phoneStaffTitle ? styles.phoneStaff : null),
              ...(phone && !top.inEvent ? LIST_EDGES.phone : null),
              ...(bare && kind === 'tabletPortrait' ? styles.bareUpright : null),
            }}
          >
            {kind === 'tabletLandscape' && cardNamed && refreshing}
            {cardNamed && event == null && !bare && <BellRow />}
            {phoneStaffTitle ? (
              <PhoneAreaTitle label={t('eventNav.staff')} ref={title} />
            ) : (
              areaTitled && (
                <View style={styles.areaTop}>
                  <View style={styles.titleRow}>
                    <View style={styles.fill}>
                      <BodyTitle
                        size={PAGE_TITLE}
                        accessibilityRole="header"
                        ref={title}
                        style={pageTitle}
                      >
                        {t(`eventNav.${area}`)}
                      </BodyTitle>
                    </View>
                    {refreshing}
                  </View>
                  {underTitle}
                </View>
              )
            )}
            {ownLine}
            {area !== 'overview' && switched}
            {body}
          </Screen>
        </UnofferedFocus>
      )}
      {event != null && duplicating != null && (
        <DuplicateEvent
          key={duplicating.count}
          open={duplicating.open}
          event={event}
          opener={duplicating.opener}
          onClose={() => setDuplicating((now) => (now == null ? now : { ...now, open: false }))}
        />
      )}
      {told.sheet}
      {event != null && editing != null && (
        <EventEditScreen
          key={editing.count}
          part={editing.part}
          open={editing.open}
          event={event}
          opener={editing.saved === true ? nobody : editing.opener}
          onClose={() => {
            if (editing.leaves && router.canGoBack()) router.back();
            else closeEdit();
          }}
          onSaved={(saved, said) => {
            change(saved);
            if (editing.part === 'dates' || editing.part === 'venue') told.offer();
            if (editing.part === 'cover') setCoverRefused(null);
            const closed = { ...editing, open: false, opener: partRef(editing.part), saved: true };
            setEditing(closed);
            saves.current += 1;
            setToast({
              eventId,
              area,
              words: said ?? t('eventEdit.saved'),
              id: `saved-${saves.current}`,
              over: closed,
            });
          }}
          onLatest={(latest) => {
            change(latest);
            if (closesOnLatest(editing.part, latest.phase)) closeEdit(partRef('dates'));
            else setEditing((was) => (was == null ? was : { ...was, count: was.count + 1 }));
          }}
        />
      )}
      {toast?.eventId === eventId && toast.area === area && (
        <PageToast
          words={toast.words}
          id={toast.id}
          action={toast.action}
          onClose={closeToast}
          onAt={setToastAt}
          bottom={
            phone
              ? phoneTabBarClearance(insets.bottom) + tokens.spaceXl + tokens.spaceHair
              : Math.max(insets.bottom, tokens.spaceLg)
          }
        />
      )}
    </AppFrame>
  );

  return (
    <EventAssistant
      on={event != null && top.inEvent && account != null}
      eventId={eventId}
      eventName={event?.name ?? ''}
      organisationId={event?.organisationId ?? null}
      userId={account?.id ?? ''}
      area={area}
      shown={shownPlaces(outside?.role ?? null, hiddenAreas)}
      onArea={toArea}
      onDates={() => leaveThen(() => router.push(`/events/${encodeURIComponent(eventId)}/dates`))}
      permissions={event?.permissions ?? []}
      drafting={
        event != null &&
        (area === 'messages' || area === 'overview') &&
        event.permissions.includes('messages.manage')
          ? {
              startsAt: event.startsAt,
              endsAt: event.endsAt,
              timeZone: event.timeZone,
              closed: closedOf(event, now) != null,
            }
          : null
      }
      readsSchedule={event?.permissions.includes('run_of_show.read') === true}
      managesSchedule={event?.permissions.includes('run_of_show.manage') === true}
      readsBudget={event?.permissions.includes('budget.read') === true}
      billing={
        organisation != null &&
        organisation.id === event?.organisationId &&
        roleHolds(organisation, 'billing.manage')
      }
    >
      {frame}
      <AssistantSheet />
    </EventAssistant>
  );
}

/** An area no epic has built yet: under the Top, its own name and a line saying it is coming, and nothing to press. */
function PlaceholderArea({
  area,
  action,
  children,
}: {
  area: Exclude<EventArea, 'overview'>;
  /** What the area already offers before it is built, under the line saying it is coming. */
  action: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.comingStack} testID={`events.area.${area}`}>
      {children}
      <View style={styles.coming}>
        <Text size={17} weight="semibold" style={styles.comingTitle}>
          {t(`eventNav.${area}`)}
        </Text>
        <Text size={15} weight="medium" style={[styles.secondary, styles.comingLine]}>
          {t(`eventNav.${area}Coming`)}
        </Text>
        {action}
      </View>
    </View>
  );
}

/** The Schedule's way into the run view (sc-1404), for anyone who can read the run of show once it holds an item, and into Run of show while the event is happening (sc-3895). */
function RunViewEntry({ event, happening }: { event: OrganisationEvent; happening: boolean }) {
  const { t } = useTranslation();
  const reads = event.permissions.includes('run_of_show.read');
  const [items, setItems] = useState<{ for: string; count: number } | null>(null);

  useEffect(() => {
    if (!reads) return undefined;
    let current = true;

    api.schedule(event.id).then(
      (schedule) => current && setItems({ for: event.id, count: schedule.items.length }),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [event.id, reads]);

  if (!reads || items?.for !== event.id) return null;
  if (items.count === 0 && !happening) return null;

  return (
    <View style={styles.runEntry}>
      {happening && (
        <SecondaryButton
          label={t('night.open')}
          link
          onPress={() => router.push({ pathname: '/events/[id]/night', params: { id: event.id } })}
          testID="events.schedule.night"
        />
      )}
      {items.count > 0 && (
        <SecondaryButton
          label={t('runView.open')}
          link
          onPress={() => router.push({ pathname: '/events/[id]/run', params: { id: event.id } })}
          testID="events.schedule.run"
        />
      )}
    </View>
  );
}

/** Staff's way into the event's hours worked (sc-234) and Who's here (sc-3918), for anyone who can see its staff: two pills in a row that wraps. */
function HoursEntry({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  if (!event.permissions.includes('staff.read')) return null;

  return (
    <View style={styles.entries} testID="events.staff.entries">
      <SecondaryButton
        label={t('staffHours.open')}
        link
        onPress={() => router.push({ pathname: '/events/[id]/hours', params: { id: event.id } })}
        testID="events.staff.hours"
      />
      <SecondaryButton
        label={t('whosHere.open')}
        link
        onPress={() =>
          router.push({
            pathname: '/events/[id]/whos-here',
            params: { id: event.id, name: event.name },
          })
        }
        testID="events.staff.whosHere"
      />
    </View>
  );
}

/** People's blocks start 16 under the event's name at every size, as its demo draws them; the frame's own foot counts towards it. */
const PEOPLE_UNDER_NAME = StyleSheet.create({
  phone: { paddingTop: 0 },
  tabletPortrait: { gap: tokens.spaceXl },
  tabletLandscape: { paddingTop: tokens.spaceXl - tokens.spaceLg },
});

const COMING_AREAS: readonly EventPlace[] = ['seating', 'schedule', 'reports'];

/** An area still coming, and any area but Overview while its event loads or has failed, starts 16 under the title on a phone, 34 upright and 18 under the title's row on its side, as its demo's AreaPage draws it; the frame's own foot counts towards it. */
const AREA_UNDER_TITLE = StyleSheet.create({
  phone: { paddingTop: 0 },
  tabletPortrait: { gap: tokens.spaceXl + 18 },
  tabletLandscape: { paddingTop: 18 - tokens.spaceLg },
});

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceMd },
  bareStack: { gap: 18 },
  bareUpright: { paddingTop: tokens.spaceXl },
  comingStack: { gap: 18 },
  coming: {
    gap: tokens.spaceXxs,
    paddingVertical: 18,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorInset,
  },
  comingTitle: { lineHeight: 17 * 1.3 },
  comingLine: { lineHeight: 15 * 1.45 },
  nameUnderTitle: { marginTop: tokens.spaceXxs },
  entries: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  runEntry: { paddingTop: tokens.spaceMd, alignItems: 'flex-start', gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  fill: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  areaTop: { gap: tokens.spaceXxs },
  phone: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space3xl,
  },
  phoneUntitled: {
    gap: tokens.spaceLg,
    paddingTop: 0,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space3xl,
  },
  phoneStaff: { gap: 18, paddingTop: 0 },
  landscapeUntitled: {
    gap: 18,
    paddingTop: 26,
    paddingHorizontal: 30,
    paddingBottom: tokens.space6xl * 2,
  },
  tabletPortrait: {
    gap: tokens.spaceLg,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.space5xl,
    paddingBottom: tokens.space6xl,
  },
  tabletLandscape: {
    gap: tokens.spaceLg,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.space4xl,
    paddingBottom: tokens.space6xl,
  },
});
