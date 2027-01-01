import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { moveThenSay, readOut } from '../../components/ReadOut.tsx';
import { type ScreenReaderTarget, moveFocusBack } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { Pressable } from '../pressedRow.tsx';
import { useCoverStatusBar } from '../Welcome.tsx';
import { SpeechProvider, useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import { Landing } from './NextKit.tsx';
import type { ListHandle } from './NextList.tsx';
import { NextPage } from './NextPage.tsx';
import type { NextActs } from './nextActs.ts';
import { type Pressed, landsOn, placeOf, wordsAfter } from './nextLanding.ts';
import {
  type Now,
  allServed,
  answer,
  askKey,
  bringAfter,
  carryOn,
  check,
  choose,
  closeAsk,
  declineRequest,
  doneRequest,
  goOn,
  keepRequest,
  mark,
  openAsk,
  openSendBack,
  openStopAt,
  passes,
  pause,
  perTrip,
  pressedAt,
  sendBack,
  setDown,
  start,
  startDecline,
  takeOff,
  takeRequest,
  takeToTable,
  tick,
  undo,
  viewNow,
  writeReason,
} from './nextNow.ts';
import { type StateKey, type World, startOf, turnAfter, turned } from './nextStates.ts';
import { pausedWords } from './TrayCard.tsx';

const CONTROL: Record<World, string> = {
  pause: 'Lead pauses',
  carryOn: 'Lead carries on',
  ready: 'Plantain ready',
  offline: 'Go offline',
  online: 'Back online',
  leadChooses: 'Lead chooses',
  undoOver: 'Undo runs out',
  loaded: 'Floor loads',
  loadFails: 'Does not load',
};

/** The waiter's Next on a sample evening, with the kitchen, the floor lead, the connection and the server standing in. */
export function ServiceNextDemo({ state, language }: { state: StateKey; language: Language }) {
  return (
    <SpeechProvider language={language}>
      <Waiter state={state} />
    </SpeechProvider>
  );
}

/** Everything a screen reader can be sent to, by its name; each name's ref stays the same. */
function places() {
  const nodes = new Map<string, ScreenReaderTarget>();
  const refs = new Map<string, (node: ScreenReaderTarget | null) => void>();

  return {
    refOf: (key: string) => {
      const known = refs.get(key);
      if (known != null) return known;
      const ref = (node: ScreenReaderTarget | null) => {
        if (node == null) nodes.delete(key);
        else nodes.set(key, node);
      };
      refs.set(key, ref);

      return ref;
    },
    at: (key: string) => nodes.get(key) ?? null,
  };
}

interface Heard {
  words: string | null;
  lands: string | null;
  /** Another thing has the tray's place, and is shown from its top. */
  top: boolean;
}

function Waiter({ state }: { state: StateKey }) {
  useCoverStatusBar('dark', false);
  const speech = useSpeech();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const [run, setRun] = useState(() => startOf(state));
  const [told, setTold] = useState<string | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const [place] = useState(places);
  const list = useRef<ListHandle>(null);
  const [clock] = useState(() => {
    const [began, from] = [Date.now(), Date.parse(run.now.at)];

    return () => new Date(from + Date.now() - began).toISOString();
  });
  const { now, reading } = run;

  // The minute on the page, and the end of the two minutes a step can be taken back in.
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

  useEffect(() => {
    if (heard == null) return;
    if (heard.top) list.current?.toTop();
    const node = heard.lands == null ? null : place.at(heard.lands);
    const { words } = heard;
    if (node == null) return words == null ? undefined : readOut(words, {});
    if (words == null) return void moveFocusBack(node);

    return moveThenSay(words, () => moveFocusBack(node));
  }, [heard, place]);

  const press = (change: (now: Now) => Now, pressed: Pressed) => {
    const was = pressedAt(now, clock());
    const next = change(was);
    setRun({ ...run, now: next, lost: null });
    setHeard({
      words: wordsAfter(speech, was, next, pressed),
      lands: landsOn(was, next, pressed),
      top: placeOf(was) !== placeOf(next),
    });
  };
  const acts: NextActs = {
    back: goBack,
    elsewhere: (what) => setTold(`${what} is not part of this demo.`),
    retry: () => {
      setRun({ ...run, reading: 'read' });
      setHeard({ words: null, lands: 'title', top: true });
    },
    closeMoved: () => {
      setRun({ ...run, moved: null });
      setHeard({ words: null, lands: 'title', top: false });
    },
    start: () => press(start, { on: 'start' }),
    perTrip: (by) => press((was) => perTrip(was, by), { on: 'perTrip' }),
    mark: (plate, item, to) =>
      press((was) => mark(was, plate, item, to), { on: 'mark', plate, item }),
    bringAfter: (plate, item) =>
      press((was) => bringAfter(was, plate, item), { on: 'bringAfter', plate, item }),
    takeOff: (plate) => press((was) => takeOff(was, plate), { on: 'takeOff', plate }),
    openStop: (stop) => press((was) => openStopAt(was, stop), { on: 'openStop' }),
    check: () => press(check, { on: 'check' }),
    take: () => press(takeToTable, { on: 'take' }),
    setDown: () => press(setDown, { on: 'setDown' }),
    tick: (plate) => press((was) => tick(was, plate), { on: 'tick' }),
    allServed: () => press(allServed, { on: 'allServed' }),
    openSendBack: (plate) =>
      press(
        (was) => openSendBack(was, plate),
        plate == null
          ? { on: 'closeSendBack', plate: now.sendingBack ?? '' }
          : { on: 'openSendBack', plate },
      ),
    sendBack: (plate, reason) => press((was) => sendBack(was, plate, reason), { on: 'sendBack' }),
    pause: () => press(pause, { on: 'pause' }),
    carryOn: () => press(carryOn, { on: 'carryOn' }),
    choose: (plate, choice) => press((was) => choose(was, plate, choice), { on: 'choose' }),
    goOn: () => press(goOn, { on: 'goOn' }),
    undo: () => press(undo, { on: 'undo' }),
    takeRequest: (request) =>
      press((was) => takeRequest(was, request), { on: 'takeRequest', request }),
    doneRequest: (request) =>
      press((was) => doneRequest(was, request), { on: 'doneRequest', request }),
    startDecline: (request) =>
      press((was) => startDecline(was, request), { on: 'startDecline', request }),
    keepRequest: () =>
      press(keepRequest, { on: 'keepRequest', request: now.declining?.request ?? '' }),
    writeReason: (reason) => setRun({ ...run, now: writeReason(now, reason) }),
    decline: () => press(declineRequest, { on: 'decline' }),
    openAsk: (ask) => {
      // Upright the question closes where it was opened; beside the list it stays.
      if (now.ask == null || now.ask.key !== askKey(ask))
        press((was) => openAsk(was, ask), { on: 'openAsk' });
      else if (layout === 'portrait') acts.closeAsk();
    },
    closeAsk: () => press(closeAsk, { on: 'closeAsk' }),
    answer: (guest, choice) => press((was) => answer(was, guest, choice), { on: 'answer', guest }),
  };

  const asking = phone && now.ask != null;
  const closes = useRef(acts.closeAsk);
  useEffect(() => {
    closes.current = acts.closeAsk;
  });
  useEffect(() => {
    if (!asking) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closes.current();

      return true;
    });

    return () => back.remove();
  }, [asking]);

  const [listed, ...rest] = run.turns;
  const world = listed ?? turnAfter(run);
  const turn = () => {
    if (world == null) return;
    const was = pressedAt(now, clock());
    const next = turned(was, world);
    setRun({
      ...run,
      now: next,
      turns: rest,
      reading: world === 'loaded' ? 'read' : world === 'loadFails' ? 'failed' : reading,
    });
    const { tray } = viewNow(next);
    const paused = tray == null ? null : pausedWords(speech, tray);
    setHeard({
      words:
        world === 'pause'
          ? paused
          : world === 'carryOn'
            ? speech.t('service.next.step.carryOn')
            : null,
      lands: null,
      top: false,
    });
  };
  const elsewhere = useCallback(() => setTold(null), []);

  return (
    <Landing.Provider value={place.refOf}>
      <View style={styles.whole}>
        <NextPage
          {...{ now, reading, acts, list }}
          lost={run.lost}
          moved={run.moved}
          control={
            world != null && (
              <Pressable
                onPress={turn}
                style={({ pressed }) => [styles.control, pressed && styles.dim]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Demo only: ${CONTROL[world]}`}
                testID="next.demo.turn"
              >
                <Words
                  size={12}
                  weight="semibold"
                  ink={tokens.colorInkSecondary}
                  maxFontSizeMultiplier={1}
                >
                  {CONTROL[world]}
                </Words>
              </Pressable>
            )
          }
        />
        {told != null && (
          <StageToast
            words={told}
            onUndo={null}
            onClose={elsewhere}
            onHeight={() => undefined}
            bottom={104}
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
  },
  dim: { opacity: 0.4 },
});
