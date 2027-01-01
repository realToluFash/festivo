import { type QueueMove, queueFocusAfter } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { moveThenSay, readOut } from '../../components/ReadOut.tsx';
import { moveFocusBack, screenReaderHolds } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import type { HeldHandle } from '../kitchenStation/HeldList.tsx';
import { hiddenBehind } from '../layerHooks.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Landing } from '../serviceNext/NextKit.tsx';
import type { ListHandle } from '../serviceNext/NextList.tsx';
import { hourOf } from '../serviceNext/nextWords.ts';
import { places } from '../serviceNext/places.ts';
import { useCoverStatusBar } from '../Welcome.tsx';
import { SpeechProvider, useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import type { Course } from './leadEvening.ts';
import { LeadLayers, coversPage } from './LeadLayers.tsx';
import {
  type Now,
  type Open,
  answer,
  askOne,
  available,
  build,
  changeFire,
  checkAgain,
  choose,
  chooseAll,
  close,
  fireSuggested,
  give,
  isGoing,
  isOnline,
  leaveBuild,
  move,
  notYet,
  openFire,
  passes,
  pause,
  pick,
  read,
  readsNow,
  save,
  sendStep,
  shownOf,
  sortBy,
  stepsOf,
  threshold,
  tick,
} from './leadNow.ts';
import { LeadPage, type Reads } from './LeadPage.tsx';
import type { LeadActs } from './leadScreen.ts';
import { type StateKey, startOf, turnAfter } from './leadStates.ts';
import { dishWord } from './leadWords.ts';
import {
  boardOf,
  dishName,
  floorOf,
  goingOf,
  nameOfCourse,
  nameOfTable,
  panelOf,
  roomOf,
} from './leadWorld.ts';

/** How long the stand-in for the server takes to answer, and to be read. */
const ANSWERS_MS = 1100;
const READS_MS = 1400;
const EVENT = 'Adaeze & Tunde’s wedding';

/** The floor lead's service on a sample evening, with the team, the kitchen, the connection and the server standing in. */
export function ServiceLeadDemo({ state, language }: { state: StateKey; language: Language }) {
  return (
    <SpeechProvider language={language}>
      <FloorLead state={state} />
    </SpeechProvider>
  );
}

/** The evening's own time, which goes on by itself and can be moved on. */
function clockFrom(at: string) {
  let behind = Date.now() - Date.parse(at);

  return {
    clock: () => new Date(Date.now() - behind).toISOString(),
    skipTo: (then: string) => {
      behind = Math.min(behind, Date.now() - Date.parse(then));
    },
  };
}

interface Heard {
  words: string | null;
  /** The first of these that stands there takes a screen reader's focus. */
  lands: readonly string[];
}

const nothing: Heard = { words: null, lands: [] };
const STEPS = ['step', 'step.second'] as const;

/** Goes up by one with each change of `what`. */
function useChanges(what: string): number {
  const [seen, setSeen] = useState({ what, count: 0 });
  if (seen.what === what) return seen.count;
  const next = { what, count: seen.count + 1 };
  setSeen(next);

  return next.count;
}

const nameOfOpen = (open: Open | null) =>
  open == null
    ? ''
    : [open.kind, open.kind === 'runOut' ? JSON.stringify(open.over) : ''].join('.');

function FloorLead({ state }: { state: StateKey }) {
  useCoverStatusBar('dark', false);
  const speech = useSpeech();
  const { t } = speech;
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const [start] = useState(() => startOf(state));
  const [run, setRun] = useState(start);
  const [told, setTold] = useState<string | null>(null);
  const [heard, setHeard] = useState<Heard>(nothing);
  const [place] = useState(places);
  const list = useRef<ListHandle>(null);
  const parts = useRef<HeldHandle>(null);
  const opener = useRef<string>('title');
  const [{ clock, skipTo }] = useState(() => clockFrom(start.now.at));
  const { now, reading } = run;
  const change = useCallback(
    (next: (now: Now) => Now) => setRun((was) => ({ ...was, now: next(was.now) })),
    [],
  );

  useEffect(() => {
    const timer = setInterval(() => change((was) => passes(was, clock())), 1000);

    return () => clearInterval(timer);
  }, [clock, change]);

  /** A control that goes while a screen reader is on it hands its focus to the first of `lands`. */
  const moveOnFrom = useCallback(
    (from: readonly string[], lands: readonly string[]) =>
      void Promise.all(from.map((key) => screenReaderHolds(place.at(key)))).then((holds) => {
        if (holds.some(Boolean)) setHeard({ words: null, lands });
      }),
    [place],
  );

  const { sent } = now;
  const reads = readsNow(now);
  useEffect(() => {
    if (sent?.stage !== 'sent') return;
    const timer = setTimeout(() => {
      moveOnFrom(['cue', 'cue.later'], [...STEPS, 'title']);
      change((was) => {
        if (isGoing(was)) setHeard({ words: null, lands: [...STEPS, 'title'] });

        return answer(was, clock());
      });
    }, ANSWERS_MS);

    return () => clearTimeout(timer);
  }, [sent, change, clock, moveOnFrom]);
  useEffect(() => {
    if (!reads) return;
    const timer = setTimeout(() => {
      moveOnFrom(STEPS, [...STEPS, 'title']);
      change(read);
    }, READS_MS);

    return () => clearTimeout(timer);
  }, [sent, reads, change, moveOnFrom]);

  useEffect(() => {
    const node = heard.lands.map(place.at).find((one) => one != null) ?? null;
    const { words } = heard;
    if (node == null) return words == null ? undefined : readOut(words, {});
    if (words == null) return void moveFocusBack(node);

    return moveThenSay(words, () => moveFocusBack(node));
  }, [heard, place]);

  const world = shownOf(now);
  const asOf = now.offlineSince ?? now.at;
  const shown: Reads = {
    room: roomOf(world),
    going: goingOf(world, asOf),
    floor: floorOf(world, asOf),
    board: boardOf(world),
    event: EVENT,
    manage: world.manage,
  };
  const panel = panelOf(world);
  const view = world.manage ? now.view : now.view === 'list' ? 'list' : 'plan';
  const first = world.phase === 'on' ? shown.going.sections[0] : shown.board.sections[0];
  const section = shown.board.sections.find(({ id }) => id === (now.section ?? first?.id)) ?? null;
  const covered = coversPage(now.open, layout);

  const steps = useChanges(
    [Object.values(stepsOf(now)).join(), sent?.stage ?? '', isOnline(now)].join('|'),
  );
  const opened = nameOfOpen(covered ? now.open : null);
  const opens = useChanges(opened);
  const choices = useChanges(
    [
      panel?.waiting.map(({ guestId, askedAt }) => `${guestId}.${askedAt ?? ''}`).join(),
      panel?.changed.map(({ guestId }) => guestId).join(),
      JSON.stringify(panel?.standing ?? null),
      opened,
    ].join('|'),
  );

  const open = (from: string, what: Open) => {
    opener.current = from;
    change((was) => ({ ...was, open: what, failed: null }));
  };
  const say = (words: string | null, ...lands: string[]) => setHeard({ words, lands });
  const online = isOnline(now);
  const elsewhere = (what: string) => setTold(`${what} is not part of this demo.`);

  const acts: LeadActs = {
    back: goBack,
    retry: () => {
      setRun((was) => ({ ...was, reading: 'read' }));
      say(null, 'title');
    },
    tab: elsewhere,
    start: () => change((was) => sendStep(was, 'start')),
    openFire: () => {
      opener.current = 'step';
      change(openFire);
    },
    changeFire: (to) => change((was) => changeFire(was, to)),
    tick: (table) => change((was) => tick(was, table)),
    fire: () => {
      const next = sendStep(now, 'fire');
      change((was) => sendStep(was, 'fire'));
      if (next.open?.kind === 'fire' && next.open.error) say(null, 'fire.refused');
    },
    ask: (step) => open('step.second', { kind: 'confirm', step }),
    confirm: () => {
      if (now.open?.kind !== 'confirm') return;
      const { step } = now.open;
      change((was) => sendStep(was, step));
    },
    checkAgain: () => {
      change(checkAgain);
      say(null, ...STEPS);
    },
    fireNow: () => change(fireSuggested),
    notYet: () => {
      const at = clock();
      const until = notYet(now, at).server.suggests?.heldUntil;
      change((was) => notYet(was, at));
      say(until == null ? null : t('service.run.saidHeld', { time: hourOf(until) }), ...STEPS);
    },
    notNow: () => {
      change((was) => ({ ...was, server: { ...was.server, prompt: false } }));
      say(t('service.run.saidPromptDismissed'), ...STEPS);
    },
    thresholds: () => change((was) => ({ ...was, thresholds: !was.thresholds })),
    threshold: (course: Course, by) => {
      const next = threshold(now, course, by);
      change((was) => threshold(was, course, by));
      say(
        t('service.run.thresholdSaid', {
          course: nameOfCourse(course),
          percent: next.server.suggestAt[course],
        }),
      );
    },
    view: (to) => change((was) => ({ ...was, view: to, open: null })),
    sort: (key) => change((was) => sortBy(was, key)),
    section: (id) => {
      opener.current = `section.${id}`;
      change((was) => ({
        ...leaveBuild(was),
        section: id,
        open: phone ? { kind: 'queue' } : was.open,
      }));
    },
    alert: (alert) => {
      const from = `alert.${alert.id}`;
      if (alert.kind === 'paused') return open(from, { kind: 'give', tray: alert.tray });
      if (alert.kind === 'runOut') return open(from, { kind: 'runOut', over: null });
      if (!('table' in alert)) return elsewhere(t('service.room.alerts.team'));
      if (phone) return setTold(`${nameOfTable(alert.table)} opens on Floor, another demo.`);
      opener.current = from;
      change((was) => ({
        ...was,
        view: was.view === 'going' ? 'plan' : was.view,
        open: { kind: 'table', table: alert.table },
      }));
    },
    pause: (id) => {
      const tray = shown.going.sections
        .flatMap(({ waiters, id: at }) =>
          waiters.flatMap(({ name, trays }) => trays.map((one) => ({ ...one, name, at }))),
        )
        .find((one) => one.id === id);
      change((was) => pause(was, id, clock()));
      if (tray != null && online)
        say(
          t('service.going.saidPaused', { name: tray.name, table: nameOfTable(tray.table) }),
          `section.${tray.at}`,
        );
    },
    give: (to) => {
      if (now.open?.kind !== 'give') return;
      const { tray } = now.open;
      const next = give(now, tray, to).server.trays.find(({ id }) => id === tray);
      change((was) => give(was, tray, to));
      if (online && next != null)
        say(
          t('service.going.saidGiven', { table: nameOfTable(next.table), name: next.waiter.name }),
          'alerts',
          'title',
        );
    },
    move: (id, table, to) => {
      const next = move(now, id, table, to);
      const tables = next.server.queues[id]?.places ?? [];
      const at = tables.indexOf(table);
      const control = queueFocusAfter(to, at, tables.length);
      change((was) => move(was, id, table, to));
      if (online)
        say(
          t('service.queue.saidMoved', {
            table: nameOfTable(table),
            at: at + 1,
            count: tables.length,
          }),
          `move.${control ?? ('down' satisfies QueueMove)}.${table}`,
        );
    },
    build: (id) => {
      change((was) => build(was, id));
      say(null, 'queue');
    },
    pick: (table) => change((was) => pick(was, table)),
    leaveBuild: () => {
      change(leaveBuild);
      say(null, 'build', 'queue');
    },
    save: () => {
      const next = save(now);
      const saved = section != null && next.queue.build == null && next.queue.notice == null;
      const nextTable = section == null ? undefined : next.server.queues[section.id]?.places[0];
      change(save);
      say(
        saved
          ? t('service.queue.saidSaved', {
              section: section.name,
              table: nameOfTable(nextTable ?? ''),
            })
          : null,
        ...(next.queue.build == null ? ['build', 'queue'] : []),
      );
    },
    openRunOut: () => open('runOut.row', { kind: 'runOut', over: null }),
    askAll: (choice) => open(opener.current, { kind: 'runOut', over: { kind: 'all', choice } }),
    chooseAll: () => {
      if (now.open?.kind !== 'runOut' || now.open.over?.kind !== 'all') return;
      const { choice } = now.open.over;
      change((was) => chooseAll(was, choice, clock()));
      say(null, 'available');
    },
    openGuest: (guest) => open(opener.current, { kind: 'runOut', over: { kind: 'one', guest } }),
    choose: (dish) => {
      if (now.open?.kind !== 'runOut' || now.open.over?.kind !== 'one') return;
      const { guest } = now.open.over;
      const name = panel?.waiting
        .concat(panel.changed as never)
        .find(({ guestId }) => guestId === guest)?.name;
      change((was) => choose(was, guest, dish, clock()));
      if (online)
        say(
          t(dish == null ? 'service.going.runOut.saidWithout' : 'service.going.runOut.saidNow', {
            name: name ?? '',
            item: dishWord(speech, dish == null ? (panel?.item.name ?? null) : dishName(dish)),
          }),
          `choose.${guest}`,
          'available',
        );
    },
    askOne: (guest) => {
      change((was) => askOne(was, guest, clock()));
      say(t('service.going.runOut.asking'), `choose.${guest}`);
    },
    available: () => {
      change(available);
      if (online)
        say(
          t('service.going.runOut.saidAvailable', {
            item: dishWord(speech, panel?.item.name ?? null),
          }),
          opener.current,
          'alerts',
          'title',
        );
    },
    table: (key) => open(`table.${key}`, { kind: 'table', table: key }),
    requests: (key) => setTold(`${nameOfTable(key)}’s requests open on Floor, another demo.`),
    close: () => {
      const over = now.open?.kind === 'runOut' ? now.open.over : null;
      change(close);
      if (isGoing(now)) return;
      say(
        null,
        ...(over == null
          ? [opener.current, 'alerts', 'title']
          : [over.kind === 'one' ? `choose.${over.guest}` : 'available']),
      );
    },
  };

  const closes = useRef(acts.close);
  useEffect(() => {
    closes.current = acts.close;
  });
  const leaves = now.open != null && (covered || now.open.kind === 'table');
  useEffect(() => {
    if (!leaves) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closes.current();

      return true;
    });

    return () => back.remove();
  }, [leaves]);

  const [next, ...rest] = run.turns;
  const turn = next ?? (reading === 'read' ? turnAfter(now) : null);
  const takeTurn = () => {
    if (turn == null) return;
    const at = clock();
    const then = turn.does({ ...now, at });
    skipTo(then.at);
    setRun({ ...run, now: then, turns: rest, reading: turn.reading ?? reading });
  };
  const untold = useCallback(() => setTold(null), []);

  return (
    <Landing.Provider value={place.refOf}>
      <View style={styles.whole}>
        <View style={styles.whole} {...hiddenBehind(covered)}>
          <LeadPage
            {...{ now, reading, view, section, acts, steps, list, parts }}
            reads={shown}
            asks={opens}
            startAt={!phone && start.startAt === 'thresholds' ? null : start.startAt}
            control={
              turn != null && (
                <Pressable
                  onPress={takeTurn}
                  style={({ pressed }) => [
                    styles.control,
                    phone && styles.controlLow,
                    pressed && styles.dim,
                  ]}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Demo only: ${turn.says}`}
                  testID="lead.demo.turn"
                >
                  <Words
                    size={12}
                    weight="semibold"
                    ink={tokens.colorInkSecondary}
                    maxFontSizeMultiplier={1}
                  >
                    {turn.says}
                  </Words>
                </Pressable>
              )
            }
          />
        </View>
        <LeadLayers {...{ now, panel, section, acts, choices }} reads={shown} asked={opens} />
        {told != null && (
          <StageToast
            words={told}
            onUndo={null}
            onClose={untold}
            onHeight={() => undefined}
            bottom={phone ? 96 : 100}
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
