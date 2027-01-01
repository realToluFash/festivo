import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { moveThenSay, readOut } from '../../components/ReadOut.tsx';
import { moveFocusBack } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { StationTray } from '../../kit/kitchenStation.ts';
import { dueToPrint, printable, sent, switchedOn, tried } from '../../kit/passPrinting.ts';
import { trayArrivals } from '../../kit/trayArrivals.ts';
import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { Pressable } from '../pressedRow.tsx';
import { type EventPage, eventPage } from '../serviceNext/eventPage.ts';
import { Landing } from '../serviceNext/NextKit.tsx';
import type { ListHandle } from '../serviceNext/NextList.tsx';
import { spoken } from '../serviceNext/nextWords.ts';
import { places } from '../serviceNext/places.ts';
import { useCoverStatusBar } from '../Welcome.tsx';
import { SpeechProvider, useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import type { HeldHandle } from './HeldList.tsx';
import { RunOutDialog } from './RunOutDialog.tsx';
import type { Sheet, StationActs } from './stationActs.ts';
import type { Dish } from './stationEvening.ts';
import {
  type Now,
  answered,
  askRunOut,
  checkAgain,
  gotIt,
  keepDish,
  mark,
  markAvailable,
  openStation,
  openTimes,
  passes,
  printed,
  putAway,
  runOut,
  undo,
  viewOf,
} from './stationNow.ts';
import { StationPage } from './StationPage.tsx';
import { PrintingSheet, StationsSheet, TicketsSheet } from './StationSheets.tsx';
import {
  type PrintRefusal,
  type Start,
  type StateKey,
  startOf,
  turnAfter,
} from './stationStates.ts';
import { dishLine, dishName } from './stationWords.ts';

/** How long the stand-in for the server takes to answer. */
const ANSWERS_MS = 1100;
/** A part brought to the top of the list stands this far under its edge. */
const UNDER = 8;
const PRINTER = { url: 'ipp://pass-printer', name: 'Pass printer' };

/** A kitchen station on a sample evening, with the rest of the kitchen, the floor lead, the connection and the server standing in. */
export function KitchenStationDemo({ state, language }: { state: StateKey; language: Language }) {
  const [page] = useState(() => eventPage(startOf(state)));

  return (
    <SpeechProvider language={language}>
      <Disher page={page} />
    </SpeechProvider>
  );
}

interface Heard {
  words: string | null;
  /** The first of these that stands there takes a screen reader's focus. */
  lands: readonly string[];
}

const nothing: Heard = { words: null, lands: [] };

export function Disher({ page }: { page: EventPage<Start> }) {
  useCoverStatusBar('dark', false);
  const speech = useSpeech();
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const { clock } = page;
  const [start] = useState(() => ({ ...page.run, now: passes(page.run.now, clock()) }));
  const [run, setRun] = useState(start);
  useLayoutEffect(
    () => page.keep({ ...run, sheet: null, startAt: null, worked: null }),
    [page, run],
  );
  const [sheet, setSheet] = useState<Sheet | null>(start.sheet);
  const [refusal, setRefusal] = useState<PrintRefusal | null>(null);
  const [worked, setWorked] = useState<Dish | null>(start.worked);
  const [asks, setAsks] = useState(0);
  const [jumps, setJumps] = useState(0);
  const [told, setTold] = useState<string | null>(null);
  const [heard, setHeard] = useState<Heard>(
    page.arrives ? { words: null, lands: ['title'] } : nothing,
  );
  const [place] = useState(places);
  const list = useRef<ListHandle>(null);
  const dishes = useRef<HeldHandle>(null);
  const opener = useRef<string | null>(null);
  /** The dish Show update was pressed on: where Got it goes back to. */
  const origin = useRef<Dish | null>(null);
  const { now, reading } = run;
  const change = (next: (now: Now) => Now) => setRun((was) => ({ ...was, now: next(was.now) }));
  const view = viewOf(now, speech.i18n.t);

  useEffect(() => {
    const timer = setInterval(
      () =>
        setRun((was) => {
          const next = passes(was.now, clock());

          return next === was.now ? was : { ...was, now: next };
        }),
      1000,
    );

    return () => clearInterval(timer);
  }, [clock]);

  const asked = Object.entries(now.stock)
    .filter(([, stock]) => stock !== 'unconfirmed')
    .map(([dish, stock]) => `${dish}.${stock}`)
    .join();
  useEffect(() => {
    if (asked === '') return;
    const timers = asked
      .split(',')
      .map((one) =>
        setTimeout(
          () => setRun((was) => ({ ...was, now: answered(was.now, one.split('.')[0] as Dish) })),
          ANSWERS_MS,
        ),
      );

    return () => timers.forEach(clearTimeout);
  }, [asked]);

  const due =
    reading === 'read'
      ? dueToPrint(
          now.printing,
          printable({ ...view, here: view.here.map(({ tray }) => tray) }),
          now.record,
        )
          .map(({ id }) => id)
          .join()
      : '';
  useEffect(() => {
    if (due === '') return;
    const trays = due.split(',');
    const timer = setTimeout(
      () =>
        setRun((was) => ({
          ...was,
          now: {
            ...was.now,
            record: sent(tried(was.now.record, trays), trays, was.now.at),
          },
        })),
      ANSWERS_MS,
    );

    return () => clearTimeout(timer);
  }, [due]);

  const [arrivals] = useState(() => trayArrivals<StationTray>());
  const here = view.here.map(({ tray }) => tray);
  const shown = reading === 'read' ? now.stations.join() : null;
  useEffect(() => {
    if (shown == null) return arrivals.forget();
    arrivals.show(shown, here, (tray, said) =>
      readOut(t('station.arrived', { table: tray.table, count: tray.plates }), {
        onSaid: said,
        last: true,
      }),
    );
  });
  useEffect(() => () => arrivals.forget(), [arrivals]);

  useEffect(() => {
    const node = heard.lands.map(place.at).find((one) => one != null) ?? null;
    const { words } = heard;
    if (node == null) return words == null ? undefined : readOut(words, {});
    if (words == null) return void moveFocusBack(node);

    return moveThenSay(words, () => moveFocusBack(node));
  }, [heard, place]);

  const nameOf = (dish: Dish) => {
    const line = view.left.find((one) => one.key === dish);

    return line == null ? '' : dishName(speech, line);
  };
  const on = (dish: Dish, next: (now: Now) => Now, says: Heard = nothing) => {
    setWorked(dish);
    change((was) => next({ ...was, at: clock() }));
    setHeard(says);
  };
  const closeQuestion = (next: (now: Now) => Now) => {
    const dish = now.question?.dish;
    setAsks((was) => was + 1);
    change((was) => next({ ...was, at: clock() }));
    setHeard({ words: null, lands: dish == null ? [] : [`runOut.${dish}`, `dish.${dish}`] });
  };
  const open = (which: Sheet) => {
    opener.current = `tool.${which}`;
    setRefusal(null);
    setSheet(which);
  };
  const close = () => {
    setSheet(null);
    setHeard({ words: null, lands: [opener.current ?? 'title', 'title'] });
  };

  const acts: StationActs = {
    back: page.leave,
    elsewhere: (what) => setTold(`${what} is not part of this demo.`),
    retry: () => {
      setRun({ ...run, reading: 'read' });
      setHeard({ words: null, lands: ['title'] });
    },
    open,
    close,
    openStation: (id) => {
      setSheet(null);
      setWorked(null);
      setRun((was) => ({ ...was, reading: 'read', now: openStation(was.now, id) }));
      setHeard({ words: null, lands: ['title'] });
      list.current?.toTop();
    },
    openTimes: (dish) => on(dish, (was) => openTimes(was, dish)),
    mark: (dish, to, readyIn = null) => {
      const next = mark(now, dish, to, readyIn);
      const line = viewOf(next, speech.i18n.t).left.find((one) => one.key === dish);
      on(dish, (was) => mark(was, dish, to, readyIn), {
        words: spoken([
          nameOf(dish),
          t(to === 'ready' ? 'service.item.ready' : 'service.item.preparing'),
          line == null ? null : (dishLine(speech, line)?.replaceAll(' · ', ', ') ?? null),
          next.kept.length > now.kept.length && t('service.waitingToSend'),
        ]),
        lands: [],
      });
    },
    undo: (dish) =>
      on(dish, (was) => undo(was, dish), {
        words: spoken([
          t('service.floor.undone'),
          undo(now, dish).kept.length > now.kept.length && t('service.waitingToSend'),
        ]),
        lands: [`dish.${dish}`],
      }),
    askRunOut: (dish) => on(dish, (was) => askRunOut(was, dish)),
    keepDish: () => closeQuestion(keepDish),
    runOut: () => closeQuestion(runOut),
    markAvailable: (dish) =>
      on(
        dish,
        (was) => markAvailable(was, dish),
        now.held == null
          ? {
              words: spoken([nameOf(dish), t('service.item.ready')]),
              lands: [`dish.${dish}`],
            }
          : nothing,
      ),
    checkAgain: (dish) => on(dish, (was) => checkAgain(was, dish)),
    putAway: (dish) =>
      on(dish, (was) => putAway(was, dish), { words: null, lands: [`dish.${dish}`] }),
    showUpdate: (dish) => {
      const line = place.at(`box.${dish}`) as Parameters<HeldHandle['show']>[2];
      origin.current = dish;
      dishes.current?.remember(`dish.${dish}`);
      dishes.current?.show('section.left', UNDER, line);
      setJumps((was) => was + 1);
      setHeard({ words: null, lands: [`box.${dish}`] });
    },
    gotIt: () => {
      const from = origin.current;
      origin.current = null;
      if (from != null) dishes.current?.goBack();
      setJumps((was) => was + 1);
      change(gotIt);
      setHeard({
        words: null,
        lands: from == null ? ['section.left'] : [`dish.${from}`, 'section.left'],
      });
    },
    which: (which) => change((was) => ({ ...was, which })),
    print: (trays) => {
      setSheet(null);
      change((was) => printed({ ...was, at: clock() }, trays));
      setTold('The system’s print options are not part of this demo.');
      if (sheet != null) setHeard({ words: null, lands: ['tool.tickets', 'title'] });
    },
    roll: (roll) => change((was) => ({ ...was, printing: { ...was.printing, roll } })),
    printNew: (to) => {
      setRefusal(to ? run.refuses : null);
      if (to && run.refuses === 'pickerClosed') return;
      const access = run.refuses === 'networkRefused' ? 'refused' : 'allowed';
      change((was) => ({
        ...was,
        printing: to
          ? switchedOn(was.printing, was.printing.printer ?? PRINTER, access, clock())
          : { ...was.printing, auto: false, autoSince: null },
      }));
    },
  };

  const covered = sheet != null || now.question != null;
  const closes = useRef<() => void>(close);
  useEffect(() => {
    closes.current = now.question != null ? acts.keepDish : close;
  });
  useEffect(() => {
    if (!covered) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closes.current();

      return true;
    });

    return () => back.remove();
  }, [covered]);

  // A dish run out elsewhere takes its open times with it, and a screen reader that was on them goes to what says so; from anywhere else it stays where it is.
  const took = Object.entries(now.notes).find(([, note]) => note?.kind === 'ranOut')?.[0] ?? null;
  const wasTaken = useRef<string | null>(null);
  useEffect(() => {
    if (took != null && took !== wasTaken.current && took === worked)
      setHeard({ words: null, lands: [`note.${took}`, `dish.${took}`] });
    wasTaken.current = took;
  }, [took, worked]);

  const [listed, ...rest] = run.turns;
  const world = listed ?? (reading === 'read' ? turnAfter(now) : null);
  const turn = () => {
    if (world == null) return;
    setRun((was) => ({
      ...was,
      now: world.does({ ...was.now, at: clock() }),
      turns: rest,
      reading: world.reading ?? was.reading,
    }));
  };
  const untold = useCallback(() => setTold(null), []);
  const question = now.question;

  return (
    <Landing.Provider value={place.refOf}>
      <View style={styles.whole}>
        <View style={styles.whole} {...hiddenBehind(covered)}>
          <StationPage
            {...{ now, view, reading, worked, acts, asks, jumps, list, dishes }}
            startAt={start.startAt}
            control={
              world != null && (
                <Pressable
                  onPress={turn}
                  style={({ pressed }) => [
                    styles.control,
                    phone && styles.controlLow,
                    pressed && styles.dim,
                  ]}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Demo only: ${world.says}`}
                  testID="station.demo.turn"
                >
                  <Words
                    size={12}
                    weight="semibold"
                    ink={tokens.colorInkSecondary}
                    maxFontSizeMultiplier={1}
                  >
                    {world.says}
                  </Words>
                </Pressable>
              )
            }
          />
        </View>
        {sheet === 'stations' && <StationsSheet {...{ now, acts }} />}
        {sheet === 'tickets' && <TicketsSheet {...{ now, acts, here }} />}
        {sheet === 'printing' && <PrintingSheet {...{ now, acts, refusal }} />}
        {question != null && (
          <RunOutDialog
            {...question}
            needs={view.left.find((one) => one.key === question.dish)?.toDish ?? 0}
            acts={acts}
          />
        )}
        {told != null && (
          <StageToast
            words={told}
            onUndo={null}
            onClose={untold}
            onHeight={() => undefined}
            bottom={40}
            wide={!phone}
          />
        )}
      </View>
    </Landing.Provider>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
  control: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    borderColor: tokens.colorInkTertiary,
    backgroundColor: tokens.colorCard,
  },
  controlLow: { minHeight: 26 },
  dim: { opacity: 0.4 },
});
