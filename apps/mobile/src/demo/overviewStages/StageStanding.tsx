import { wallDay } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { type RefObject, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { ViewInstance } from 'react-native';

import { onceSendingSaid, useAnnounce, useSendingWords } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  moveKeysBack,
  moveTabletKeys,
  screenReaderHolds,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { FilledNotice } from '../addingGuests/AddingGuestsFilled.tsx';
import { EVENTS_STORY } from '../eventsHome/eventsHomeStory.ts';
import { speechIn } from '../replyBy/replyByWords.ts';
import { dayWords } from './overviewStagesRules.ts';
import { type BarStart, type StageSample, type Told, staged } from './overviewStagesSample.ts';
import { type Visit, firstOf, keepVisit, kept, visitNow } from './overviewStagesVisit.ts';
import { useHeldSpot } from './useHeldSpot.tsx';

const { t } = speechIn('en');
const RESUMING_MS = 1200;
const RESUMING = t('eventPause.resuming');
const NOT_RESUMED: BarStart = { words: t('eventPause.resumeFailed'), move: null, since: null };

export interface Resume {
  busy: boolean;
  press: () => void;
  buttonRef: RefObject<ViewInstance | null>;
  onKeys: (on: boolean) => void;
}

interface On {
  reader: boolean;
  keys: boolean;
}

const NOWHERE: On = { reader: false, keys: false };
const onNothing = () => Promise.resolve(NOWHERE);
/** What was on the front page's Resume as the last answer came, read while the button was still there. */
let onResume: () => Promise<On> = onNothing;
let wasOn = NOWHERE;

/** The events asked to resume and not answered yet, each as its visit began: the answer to one visit's is not given to another's. */
let asked: ReadonlySet<Told> = new Set();
const listeners = new Set<() => void>();

function keepAsked(next: ReadonlySet<Told>): void {
  asked = next;
  listeners.forEach((heard) => heard());
}

function onAsked(heard: () => void): () => void {
  listeners.add(heard);

  return () => listeners.delete(heard);
}

function begunOf(id: string): Told | null {
  const seen = visitNow().events[id];

  return seen == null ? null : firstOf(seen);
}

function isAsked(id: string): boolean {
  const begun = begunOf(id);

  return begun != null && asked.has(begun);
}

/** The answer is kept in the visit as it lands, whichever page is in front by then. */
async function askToResume(id: string): Promise<void> {
  const begun = begunOf(id);
  if (begun == null || asked.has(begun)) return;
  keepAsked(new Set([...asked, begun]));
  await new Promise((answered) => setTimeout(answered, RESUMING_MS));
  await onceSendingSaid(RESUMING);
  wasOn = await onResume();
  if (begunOf(id) === begun) keepVisit(answeredIn(visitNow(), id));
  keepAsked(new Set([...asked].filter((one) => one !== begun)));
}

function answeredIn(visit: Visit, id: string): Visit {
  const seen = visit.events[id];
  if (seen == null) return visit;
  const { told, resumeFails: fails = 0 } = seen;

  return kept(
    visit,
    id,
    fails > 0
      ? { resumeFails: fails - 1, bar: NOT_RESUMED }
      : { told: { ...told, event: { ...told.event, status: 'live' } } },
  );
}

/** Resume takes effect as it is pressed, with no question (sc-3586). The cover then says Live, which a screen reader is taken to if it was on Resume, and told of where it is if it was not. */
export function useResume(
  id: string,
  setTold: (change: (told: Told) => Told) => void,
  setBar: (bar: BarStart | null) => void,
) {
  const busy = useSyncExternalStore(onAsked, () => isAsked(id));
  const wasBusy = useRef(busy);
  const inFront = useRef(true);
  const statusRef = useRef<ViewInstance | null>(null);
  const keys = useRef(false);
  const { page, button, around, held, spot } = useHeldSpot();
  const announce = useAnnounce();
  useSendingWords(busy ? RESUMING : undefined);

  useFocusEffect(
    useCallback(() => {
      const on = async () => ({
        reader: await screenReaderHolds(button.current),
        keys: keys.current,
      });
      inFront.current = true;
      onResume = on;

      return () => {
        inFront.current = false;
        if (onResume === on) onResume = onNothing;
      };
    }, [button]),
  );

  useEffect(() => {
    const answered = wasBusy.current && !busy;
    wasBusy.current = busy;
    const seen = visitNow().events[id];
    if (busy) spot.hold();
    else if (answered && seen?.told.event.status !== 'paused') spot.giveWay();
    else if (answered) spot.drop();
    if (!answered || !inFront.current || seen == null) return undefined;
    setTold(() => seen.told);
    setBar(seen.bar);
    if (seen.told.event.status === 'paused') return undefined;
    const { reader, keys: keyed } = wasOn;
    const [stands] = staged(seen.told).pills;
    if (!reader && stands != null) announce(stands.word);
    const settled = setTimeout(() => {
      if (!inFront.current) return;
      if (reader) moveKeysBack(statusRef.current);
      else if (keyed) moveTabletKeys(statusRef.current);
    }, SETTLED_MS);

    return () => clearTimeout(settled);
  }, [announce, busy, id, setBar, setTold, spot]);

  const press = () => {
    setBar(null);
    void askToResume(id);
  };

  const onKeys = useCallback((on: boolean) => {
    keys.current = on;
  }, []);

  return {
    resume: { busy, press, buttonRef: button, onKeys } satisfies Resume,
    statusRef,
    held: { page, around, over: held },
  };
}

/** What a pause or a call-off means for guests, under the cover that says which it is. */
export function StageStanding({ event, resume }: { event: StageSample; resume: Resume }) {
  const phone = useShell().layout === 'phone';
  if (event.standing == null) return null;
  if (event.standing === 'calledOff') {
    const date = dayWords(wallDay(event.event.concludedAt ?? event.now, event.zone));

    return (
      <FilledNotice
        kind="calledOff"
        lines={[{ words: t('eventEnd.calledOffNotice', { date }) }]}
        place="ends"
        testID="demo.overviewStages.calledOff"
      />
    );
  }

  const label = t('eventPause.resume');

  return (
    <FilledNotice
      kind="paused"
      lines={[{ words: EVENTS_STORY.en.paused }]}
      action={
        event.reader.edits
          ? {
              label: resume.busy ? RESUMING : label,
              said: label,
              busy: resume.busy,
              onPress: resume.press,
              onFocus: () => resume.onKeys(true),
              onBlur: () => resume.onKeys(false),
              testID: 'demo.overviewStages.resume',
            }
          : undefined
      }
      actionRef={resume.buttonRef}
      place={phone ? 'ends' : 'beside'}
      testID="demo.overviewStages.paused"
    />
  );
}
