import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Keyboard, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { readOut, useReadOut } from '../../components/ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { fromNinthStep } from '../../layout/textSize.ts';
import { usePullToRefresh } from '../../offline.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { MakeLiveQuestion } from '../makeLiveQuestion/MakeLiveQuestion.tsx';
import { CLOSED, opensAt } from '../makeLiveQuestion/makeLiveQuestionRules.ts';
import { useMakeLiveQuestion } from '../makeLiveQuestion/useMakeLiveQuestion.ts';
import { DatesFigures, YetToConfirm, useAnswerArrives } from '../newDates/YetToConfirm.tsx';
import { Grown } from '../overviewStages/StageMarks.tsx';
import { largerTextGrowth } from '../overviewStages/overviewStagesRules.ts';
import { SMALL_WINDOW, shownSample, wentLive } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  guestsIn,
  keepVisit,
  kept,
  keepPlace,
  placeIn,
  relisted,
  startVisit,
  triedAgain,
  useVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { useOpensOver } from '../overviewStages/useEventWays.ts';
import { NOT_REPLIED, writeHref } from '../writeToGuests/writeForEvent.ts';
import { GuestListFrame, phoneFoot, sideOf } from './GuestListFrame.tsx';
import { GuestStandIn } from './GuestListGuest.tsx';
import { type InHand, type ListProps, PhoneList } from './GuestListPhone.tsx';
import { NotRead } from './GuestListRead.tsx';
import { GuestTable } from './GuestListTable.tsx';
import {
  type Choice,
  type Companion,
  type Found,
  type Guest,
  type Start,
  capabilitiesOf,
  countsOf,
  menuLines,
  placeFor,
  pressedAfterNarrowing,
  notRepliedOf,
  reminderCount,
  rowAt,
  rowOf,
  sectionsOf,
  startFor,
  totalsOf,
  viewOf,
} from './guestListRules.ts';
import { named } from './guestListSample.ts';
import { ListSpeech, useListWords } from './GuestListSpeech.tsx';
import { longListAt } from './longList.ts';
import { repeatedTap } from './repeatedTap.ts';
import type { Returned } from './returnsToRow.ts';
import type { Lands, Reveals } from './useLanding.ts';

const NOBODY: readonly Guest[] = [];
const ROWS_ABOVE = 3;
/** How long a read takes here to answer, so its waiting can be seen. */
const ANSWERS_MS = 1200;
/** Long enough for a notice to have gone from the page. */
const GOES_MS = 160;

/** Brings a guest's own row to the reader, open, or reads the list again where they are off it. */
export type Shows = (guest: string) => void;

/** What the list has for a notice that can be dismissed, or turns by itself: another moves up under the same finger. */
export interface Dismissing {
  reveals: Reveals;
  /** The rest of a repeated tap reaches nothing on the list from here. */
  onMoved: () => void;
  tapGoesOn: () => boolean;
  /** Where the focus goes once no notice is left. */
  toHeading: () => void;
}

export interface OpenGuest {
  guest: Guest;
  companion: string | null;
  /** New at every press of a row, the same row's too. */
  press: object;
  /** On an iPad on its side, where its own bar stands over the page. */
  pane: boolean;
  /** From the second accessibility size the list beside it would show nobody whole, so the page has its room. */
  alone: boolean;
  /** Beside a list whose search or filter leaves them out. */
  outside: boolean;
  side: number;
  foot: number;
  onClose: () => void;
}

/** What a demo that adds to this list gives it: who is on it, how it opens, and where its ways in go. */
export interface Within {
  start: Start;
  /** Left out, the visit's own list of the event's guests. */
  guests?: readonly Guest[];
  ways: Readonly<Record<string, () => void>>;
  /** What is said of From contacts on the empty list, where it is not the phone’s own picker. */
  contactsNote?: string | undefined;
  notices?: ((lands: Lands, shows: Shows, dismissing: Dismissing) => ReactNode) | null;
  language: Language;
  /** Told whether a guest's page has the list's place, which it has not beside it. */
  onPageOver?: ((over: boolean) => void) | undefined;
  /** Told as the list has been read again, which a list still offline has not. */
  onRead?: (() => void) | undefined;
  /** The guest's own page in place of the stand-in, and the bar's … for the guest whose page is under it. */
  page?: {
    draw: (open: OpenGuest) => ReactNode;
    dots: (open: Guest | null) => ReactNode;
    /** The companion whose row the page starts open from. */
    from: string | null;
    /** A guest whose page stays open once they are off the list. */
    gone: Guest | null;
  };
}

interface PageProps {
  within: Within;
  seen?: Seen | null;
  /** The filter a link asked for: the list then opens on it, and not as it was left. */
  filter?: Choice | null;
  covered?: boolean;
}

export function GuestListPage(props: PageProps) {
  return (
    <ListSpeech language={props.within.language}>
      <ListPage {...props} />
    </ListSpeech>
  );
}

function ListPage({ within, seen = null, filter = null, covered = false }: PageProps) {
  const { WORDS, offlineWords, shownWords } = useListWords();
  const { layout, tell } = useShell();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [start] = useState(within.start);
  const [first] = useState(
    () =>
      seen ??
      startVisit(
        longListAt(start.stage, start.member, start.offlineAsOf, start.returns),
        within.guests ?? NOBODY,
      ),
  );
  const { id } = first.told.event;
  const [left] = useState(() => placeFor(seen == null ? null : placeIn(visitNow(), id), filter));
  const visit = useVisit();
  const { told } = visit.events[id] ?? first;
  const guests = within.guests ?? guestsIn(visit, id) ?? NOBODY;
  const given = within.guests;
  useEffect(() => {
    if (given != null) keepVisit(relisted(visitNow(), id, given));
  }, [id, given]);
  const [stage, setStage] = useState(start.stage);
  const [choice, setChoice] = useState(left?.choice ?? start.choice);
  const [typed, setTyped] = useState(left?.typed ?? start.typed);
  const [resets, setResets] = useState(0);
  const [pressed, setPressed] = useState<ReadonlyMap<string, boolean>>(
    () =>
      left?.pressed ?? new Map(start.opened.map((name) => [named(name, guests)?.id ?? '', true])),
  );
  const [inHand, setInHand] = useState<InHand | null>(() => {
    const guest =
      start.guest == null ? null : (named(start.guest, guests) ?? within.page?.gone ?? null);
    if (guest == null) return null;
    if (within.page != null) return { guest: guest.id, companion: within.page.from };
    const companion = guest.companions.find((one) => one.name === start.companion);

    return { guest: guest.id, companion: companion?.id ?? null };
  });
  const openNow = useRef(inHand);
  useEffect(() => {
    openNow.current = inHand;
  }, [inHand]);
  const [read, setRead] = useState(start.read);
  const [refreshing, setRefreshing] = useState(start.refreshing);
  const [changed, setChanged] = useState({ fails: start.changedFails, reading: false });
  const [returned, setReturned] = useState<Returned | null>(null);
  const [allDates, setAllDates] = useState(false);
  const [datesReturned, setDatesReturned] = useState<{ guest: string } | null>(null);
  const [fromDates, setFromDates] = useState(false);
  useAnswerArrives(start.dates, id, read === 'read');
  const title = useRef<TextHandle>(null);
  const answer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changedAnswer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gone = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tap] = useState(repeatedTap);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    // Until the list is drawn as it now stands, a tap lands on the button that has gone and is never heard: the rest of it is counted from here.
    if (moved > 0) tap.began();
  }, [moved, tap]);
  const { onRead } = within;
  const ask = useCallback(
    (then?: () => void) => {
      if (answer.current != null) clearTimeout(answer.current);
      answer.current = setTimeout(() => {
        keepVisit(triedAgain(visitNow(), id));
        const still = visitNow().events[id]?.told.offlineAsOf;
        setRead('read');
        setRefreshing(false);
        if (still == null) {
          onRead?.();
          then?.();
        } else readOut(offlineWords(still));
      }, ANSWERS_MS);
    },
    [id, offlineWords, onRead],
  );
  const refresh = useCallback(() => {
    setRefreshing(true);
    ask();
  }, [ask]);
  const askAgain = () => {
    if (read === 'read') setRefreshing(true);
    else setRead('loading');
    ask(() => {
      if (openNow.current == null) moveScreenReaderFocus(title.current);
    });
  };
  const askChangedAgain = () => {
    const fails = changed.fails - 1;
    setChanged({ ...changed, reading: true });
    changedAnswer.current = setTimeout(() => {
      if (fails > 0) {
        setChanged({ fails, reading: false });

        return;
      }
      choose('changed');
      moveScreenReaderFocus(title.current);
    }, ANSWERS_MS);
  };
  useEffect(
    () => () => {
      if (answer.current != null) clearTimeout(answer.current);
      if (changedAnswer.current != null) clearTimeout(changedAnswer.current);
      if (gone.current != null) clearTimeout(gone.current);
    },
    [],
  );
  const pull = usePullToRefresh(refreshing, refresh);
  const opensOver = useOpensOver();
  const askOpener = useRef<ViewInstance | null>(null);

  const { member } = startFor(told);
  const caps = useMemo(() => capabilitiesOf(member, stage), [member, stage]);
  const totals = useMemo(() => totalsOf(guests), [guests]);
  const counts = useMemo(() => countsOf(guests), [guests]);
  const lines = useMemo(() => menuLines(counts, choice), [counts, choice]);
  const view = useMemo(() => viewOf(guests, choice, typed), [guests, choice, typed]);
  useReadOut(typed.trim() === '' ? null : shownWords(view.shown, totals.guests), {
    afterTyping: typed,
    quietAtMount: true,
  });
  const sections = useMemo(() => sectionsOf(view), [view]);
  const reminder = reminderCount(view, counts, caps.sending);
  const notReplied = useMemo(() => notRepliedOf(view, guests), [view, guests]);
  const [startAt] = useState(() => (left == null ? rowAt(view, start.at) : rowOf(view, left.at)));
  const top = useRef(left?.at ?? null);
  const place = (at: string | null) => {
    top.current = at;
    keepPlace(id, { choice, typed, pressed, at });
  };
  useEffect(
    () => keepPlace(id, { choice, typed, pressed, at: top.current }),
    [id, choice, typed, pressed],
  );
  const [besideStart, setBesideStart] = useState(startAt);
  const shown = useMemo(() => shownSample(told), [told]);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const live = useMakeLiveQuestion(start.asks == null ? CLOSED : opensAt('asking'), () => {
    setStage('planning');
    keepVisit(kept(visitNow(), id, { told: wentLive(told) }));
    tell(WORDS.madeLive);

    return 'made';
  });

  const { ways } = within;
  const onElse = useCallback(
    (what: string) => {
      const way = ways[what];
      if (way == null) tell(`${what} is not part of this demo.`);
      else way();
    },
    [tell, ways],
  );
  const narrow = () => {
    top.current = null;
    setPressed(pressedAfterNarrowing);
    setResets((times) => times + 1);
  };
  const ownPage = within.page ?? null;
  const open =
    guests.find((guest) => guest.id === inHand?.guest) ??
    (inHand != null && ownPage?.gone?.id === inHand.guest ? ownPage.gone : null);
  const close = useCallback(() => {
    if (inHand != null) {
      const back = { guest: inHand.guest };
      if (fromDates) setDatesReturned(back);
      else setReturned(back);
    }
    setInHand(null);
  }, [inHand, fromDates]);
  const choose = (next: Choice) => {
    if (changedAnswer.current != null) clearTimeout(changedAnswer.current);
    setChanged({ fails: 0, reading: false });
    setChoice(next);
    narrow();
  };

  const shows: Shows = (guest) => {
    Keyboard.dismiss();
    const one = guests.find((each) => each.id === guest);
    if (one == null) {
      askAgain();

      return;
    }
    if (!view.rows.some((row) => row.own && row.guest === one)) {
      setTyped('');
      choose('all');
    }
    if (one.companions.length > 0) setPressed((was) => new Map(was).set(guest, true));
    setReturned({ guest, leads: true });
  };
  const toHeading = () => {
    if (gone.current != null) clearTimeout(gone.current);
    gone.current = setTimeout(() => moveScreenReaderFocus(title.current), GOES_MS);
  };
  const { notices } = within;

  const openGuest = (guest: Guest, companion: Companion | null) => {
    Keyboard.dismiss();
    setFromDates(false);
    if (inHand == null) setBesideStart(null);
    setInHand({ guest: guest.id, companion: companion?.id ?? null });
  };
  const datesFor = (beside: boolean): ListProps['dates'] => {
    const { dates } = start;
    if (dates == null) return null;
    const about = { dates, event: told.event, guests, language: within.language };

    return {
      figures: <DatesFigures {...about} spoken={!beside} />,
      card: dates !== 'notAsked' && (
        <YetToConfirm
          {...about}
          all={allDates}
          onAll={() => setAllDates(true)}
          onOpen={(guest) => {
            openGuest(guest, null);
            setFromDates(true);
          }}
          returned={beside ? null : datesReturned}
          lit={beside ? (open?.id ?? null) : null}
        />
      ),
    };
  };

  const phone = layout === 'phone';
  const event = layout === 'landscape' ? null : told.event;
  const props: ListProps = {
    event,
    view,
    sections,
    totals,
    counts,
    lines,
    caps,
    stage,
    empty: guests.length === 0,
    contactsNote: within.contactsNote,
    pressed,
    // The guest's own page marks the companion; the list beside it does not say it twice.
    inHand: inHand == null || ownPage == null ? inHand : { ...inHand, companion: null },
    reminder,
    notReplied,
    resets,
    menuStartsOpen: start.menuOpen,
    startAt,
    startAtEnd: start.atEnd,
    refreshing,
    pull,
    titleRef: title,
    returned,
    dates: datesFor(false),
    notices:
      notices == null
        ? null
        : (lands, reveals) =>
            notices(lands, shows, {
              reveals,
              onMoved: () => {
                tap.began();
                setMoved((times) => times + 1);
              },
              tapGoesOn: tap.goesOn,
              toHeading,
            }),
    tapGoesOn: tap.goesOn,
    onChangedAgain: changed.fails > 0 && !changed.reading ? askChangedAgain : null,
    onTyped: (next: string) => {
      setTyped(next);
      narrow();
    },
    onChoice: choose,
    onFold: (row: Found, opened: boolean) =>
      setPressed((was) => new Map(was).set(row.guest.id, opened)),
    onOpen: openGuest,
    onReminder: (opener: RefObject<ViewInstance | null>) =>
      opensOver(writeHref(id, NOT_REPLIED, within.language), opener.current),
    onMakeLive: (opener: RefObject<ViewInstance | null>) => {
      askOpener.current = opener.current;
      live.open();
    },
    onElse,
    onPlace: place,
  };

  const pane = layout === 'landscape' && open != null;
  const alone = pane && fromNinthStep(fontScale);
  const pageOver = open != null && (!pane || alone);
  const { onPageOver } = within;
  useEffect(() => onPageOver?.(pageOver), [onPageOver, pageOver]);
  const outside =
    open != null && pane && !alone && guests.includes(open) && rowOf(view, open.id) == null;
  const foot = phone ? phoneFoot(insets.bottom) : tokens.space6xl;
  const besideAt =
    open == null
      ? null
      : Math.max(0, view.rows.findIndex((row) => row.guest === open) - ROWS_ABOVE);

  return (
    <Grown.Provider value={start.largerText ? largerTextGrowth(fontScale) : 1}>
      <GuestListFrame
        layout={layout}
        shown={shown}
        now={now}
        offlineAsOf={told.offlineAsOf}
        backToList={open != null && layout !== 'landscape' ? close : null}
        closes={inHand == null ? null : close}
        covered={covered}
        onAdd={
          read === 'read' && caps.adds && !(open != null && layout === 'portrait')
            ? () => onElse(WORDS.add)
            : null
        }
        addSunk={read === 'loading' && layout === 'landscape'}
        onRetry={askAgain}
        onElse={onElse}
        dots={ownPage?.dots(layout === 'landscape' ? null : open)}
      >
        <View
          style={open == null ? styles.grow : styles.behind}
          // A tap between two notices is on nothing that answers, and is one of the repeated tap's all the same.
          onStartShouldSetResponderCapture={() => {
            tap.goesOn();

            return false;
          }}
          testID="demo.guestList.behind"
          pointerEvents={open == null ? 'auto' : 'none'}
          accessibilityElementsHidden={open != null}
          importantForAccessibility={open == null ? 'auto' : 'no-hide-descendants'}
        >
          {read !== 'read' ? (
            <NotRead
              failed={read === 'failed'}
              phone={phone}
              side={sideOf(layout)}
              foot={foot}
              pull={pull}
              onRetry={askAgain}
              titleRef={title}
              event={event}
            />
          ) : phone ? (
            <PhoneList props={props} beside={false} foot={foot} />
          ) : (
            <GuestTable props={props} upright={layout === 'portrait'} />
          )}
        </View>
        {open != null && (
          <View style={styles.row} testID="demo.guestList.open">
            {pane && !alone && (
              <View style={styles.beside}>
                <PhoneList
                  props={{
                    ...props,
                    sections: null,
                    menuStartsOpen: false,
                    startAt: besideStart ?? besideAt,
                    startAtEnd: false,
                    reminder: null,
                    notReplied: null,
                    titleRef: undefined,
                    returned: null,
                    dates: datesFor(true),
                    notices: null,
                  }}
                  beside
                  foot={foot}
                />
              </View>
            )}
            {ownPage == null ? (
              <GuestStandIn
                key={open.id}
                guest={open}
                marked={inHand?.companion ?? null}
                caps={caps}
                pane={pane}
                alone={alone}
                side={sideOf(layout)}
                foot={foot}
                onClose={close}
                onElse={onElse}
              />
            ) : (
              ownPage.draw({
                guest: open,
                companion: inHand?.companion ?? null,
                press: inHand ?? open,
                pane,
                alone,
                outside,
                side: sideOf(layout),
                foot,
                onClose: close,
              })
            )}
          </View>
        )}
      </GuestListFrame>
      <MakeLiveQuestion
        ask={live.ask}
        name={shown.name}
        language={within.language}
        opener={askOpener as RefObject<ScreenReaderTarget | null>}
        atEnd={start.asks?.atEnd === true}
        drawnIn={start.asks?.small && phone ? { ...SMALL_WINDOW, y: insets.top } : null}
        onKeep={live.keep}
        onConfirm={live.confirm}
      />
    </Grown.Provider>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  row: { flex: 1, minWidth: 0, flexDirection: 'row' },
  beside: {
    width: 400,
    borderRightWidth: 1,
    borderRightColor: tokens.colorBorder,
  },
});
