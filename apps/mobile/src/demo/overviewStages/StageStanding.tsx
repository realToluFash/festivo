import { wallDay } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { ViewInstance } from 'react-native';

import { onceSendingSaid, useSendingWords } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveKeysBack } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { FilledNotice } from '../addingGuests/AddingGuestsFilled.tsx';
import { EVENTS_STORY } from '../eventsHome/eventsHomeStory.ts';
import { speechIn } from '../replyBy/replyByWords.ts';
import { dayWords } from './overviewStagesRules.ts';
import type { BarStart, StageSample, Told } from './overviewStagesSample.ts';
import { type Visit, firstOf, keepVisit, kept, visitNow } from './overviewStagesVisit.ts';

const { t } = speechIn('en');
const RESUMING_MS = 1200;
/** A tap this soon after Resume lands, or after another such tap, was aimed at where Resume was. */
const AIMED_MS = 700;
const RESUMING = t('eventPause.resuming');
const NOT_RESUMED: BarStart = { words: t('eventPause.resumeFailed'), move: null, since: null };

export interface Resume {
  busy: boolean;
  press: () => void;
}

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

/** Resume takes effect as it is pressed, with no question (sc-3586). The cover then says Live, and a screen reader still on the page is taken to it, which says so once. */
export function useResume(
  id: string,
  setTold: (change: (told: Told) => Told) => void,
  setBar: (bar: BarStart | null) => void,
): Resume & { statusRef: { current: ViewInstance | null }; aimedAtResume: () => boolean } {
  const busy = useSyncExternalStore(onAsked, () => isAsked(id));
  const wasBusy = useRef(busy);
  const inFront = useRef(true);
  const statusRef = useRef<ViewInstance | null>(null);
  const landedAt = useRef(-Infinity);
  useSendingWords(busy ? RESUMING : undefined);

  useFocusEffect(
    useCallback(() => {
      inFront.current = true;

      return () => {
        inFront.current = false;
      };
    }, []),
  );

  useEffect(() => {
    const answered = wasBusy.current && !busy;
    wasBusy.current = busy;
    const seen = visitNow().events[id];
    if (!answered || !inFront.current || seen == null) return undefined;
    setTold(() => seen.told);
    setBar(seen.bar);
    if (seen.told.event.status === 'paused') return undefined;
    landedAt.current = Date.now();
    const settled = setTimeout(() => {
      if (inFront.current) moveKeysBack(statusRef.current);
    }, SETTLED_MS);

    return () => clearTimeout(settled);
  }, [busy, id, setBar, setTold]);

  const press = () => {
    setBar(null);
    void askToResume(id);
  };

  const aimedAtResume = () => {
    const aimed = Date.now() - landedAt.current < AIMED_MS;
    if (aimed) landedAt.current = Date.now();

    return aimed;
  };

  return { busy, press, statusRef, aimedAtResume };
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
              testID: 'demo.overviewStages.resume',
            }
          : undefined
      }
      place={phone ? 'ends' : 'beside'}
      testID="demo.overviewStages.paused"
    />
  );
}
