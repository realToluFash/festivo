import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { repeatedTap } from '../guestList/repeatedTap.ts';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { useCoverStatusBar } from '../Welcome.tsx';
import { SpeechProvider, useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import { erasedWords, offlineWords } from './ScanCodeHead.tsx';
import { type Acts, ScanCodeScreen } from './ScanCodeScreen.tsx';
import { type Door, checkIn, gotIt, next, readsOn, undo } from './scanCodeFlow.ts';
import { partyOf, saidOfOpen } from './scanCodeRows.ts';
import { GUESTS, NOBODYS, codeOf } from './scanCodeSample.ts';
import { ROUND, type StateKey, type Step, startOf, stepped, stepsLeft } from './scanCodeStates.ts';

const CONTROL: Record<Step['do'], string> = {
  read: 'Next code',
  offline: 'Go offline',
  online: 'Back online',
  answer: 'Refuse one',
  list: 'List arrives',
  camera: 'Camera ready',
};

/** The scanner at an event's door, on sample guests, with the camera, the connection and the server standing in. */
export function ScanCodeDemo({ state, language }: { state: StateKey; language: Language }) {
  return (
    <SpeechProvider language={language}>
      <Scanner state={state} />
    </SpeechProvider>
  );
}

const codeSeen = (door: Door, upcoming: string) =>
  door.open == null
    ? upcoming
    : door.open.kind === 'notOnList'
      ? NOBODYS
      : (door.list?.guests.find(
          (guest) => door.open?.kind === 'guest' && guest.id === door.open.guestId,
        )?.code ?? NOBODYS);

function Scanner({ state }: { state: StateKey }) {
  useCoverStatusBar('light', false);
  const speech = useSpeech();
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const { bottom } = useSafeAreaInsets();
  const [tap] = useState(repeatedTap);
  const [{ door, steps: listed, round }, setRun] = useState(() => ({
    ...startOf(state),
    round: 0,
  }));
  const [told, setTold] = useState<string | null>(null);
  const [said, setSaid] = useState(() => ({
    words:
      saidOfOpen(door, speech) ?? (door.erased > 0 ? heardErased(door) : offlineWords(t, door)),
  }));
  useReadOut(said.words, { answer: said });

  function heardErased(now: Door) {
    const { title, line } = erasedWords(t, now.erased);

    return `${title}. ${line}`;
  }

  /** What a press does: nothing, while it is the rest of a tap that began before this was here. */
  const press = (to: (door: Door) => Door, words: string | null = null) => {
    if (tap.goesOn()) return;
    setRun((run) => ({ ...run, door: to(run.door) }));
    if (words != null) setSaid({ words });
  };
  const elsewhere = (what: string) => {
    if (!tap.goesOn()) setTold(`${what} is not part of this demo.`);
  };
  const nameOf = (id: string) =>
    partyOf(door, speech)?.rows.find((row) => row.id === id)?.name ?? '';
  const acts: Acts = {
    back: goBack,
    leave: () => router.replace('/demo/events' as Href),
    search: () => elsewhere(t('checkIn.searchByName')),
    settings: () => elsewhere(t('checkIn.scan.openSettings')),
    gotIt: () => {
      tap.began();
      setRun((run) => ({ ...run, door: gotIt(run.door) }));
    },
    next: (scan) => press((now) => next(now, scan), t('checkIn.scan.pointAtCode')),
    checkIn: (scan, id) =>
      press((now) => checkIn(now, scan, id), t('checkIn.arrivedName', { name: nameOf(id) })),
    undo: (scan, id) => press((now) => undo(now, scan, id), t('checkIn.undone')),
  };

  const steps = stepsLeft(door, listed);
  const ahead = [...steps, ...ROUND.slice(round % ROUND.length), ...ROUND];
  const [upcoming] = ahead;
  const nextRead = ahead.find((step) => step.do === 'read');
  const canStep =
    upcoming != null &&
    door.ended == null &&
    (steps.length > 0 || (door.camera === 'ready' && door.list != null));
  const waits = upcoming?.do === 'read' && !readsOn(door);
  const step = () => {
    if (upcoming == null || waits) return;
    const now = stepped(door, upcoming);
    tap.began();
    setRun({
      door: now,
      steps: steps.slice(1),
      round: steps.length > 0 ? round : round + 1,
    });
    setSaid({ words: heardOf(now) });
  };
  const heardOf = (now: Door): string | null => {
    if (now.erased > door.erased) return heardErased(now);
    if (now.offlineSince != null && door.offlineSince == null) return offlineWords(t, now);

    return saidOfOpen(now, speech) ?? t('checkIn.scan.pointAtCode');
  };

  return (
    <View style={styles.whole}>
      <ScanCodeScreen
        door={door}
        code={codeSeen(door, nextRead?.do === 'read' ? nextRead.code : codeOf(GUESTS.musa))}
        acts={acts}
        control={
          canStep && (
            <Pressable
              onPress={step}
              disabled={waits}
              style={({ pressed }) => [styles.control, (pressed || waits) && styles.dim]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Demo only: ${CONTROL[upcoming.do]}`}
              accessibilityState={{ disabled: waits }}
              testID="scan.demo.next"
            >
              <Words
                size={12}
                weight="semibold"
                ink={tokens.colorInkOnDark}
                maxFontSizeMultiplier={1}
              >
                {CONTROL[upcoming.do]}
              </Words>
            </Pressable>
          )
        }
      />
      {told != null && (
        <StageToast
          words={told}
          onUndo={null}
          onClose={() => setTold(null)}
          onHeight={() => undefined}
          bottom={Math.max(bottom, 20)}
          wide={!phone}
        />
      )}
    </View>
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
    borderColor: 'rgba(255,255,255,0.7)',
  },
  dim: { opacity: 0.4 },
});
