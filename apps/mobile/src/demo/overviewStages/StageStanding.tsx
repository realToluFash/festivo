import { wallDay } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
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
import { keepVisit, kept, visitNow } from './overviewStagesVisit.ts';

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

/** Resume takes effect as it is pressed, with no question (sc-3586). The cover then says Live, and a screen reader is taken to it, which says so once. */
export function useResume(
  id: string,
  setTold: (change: (told: Told) => Told) => void,
  setBar: (bar: BarStart | null) => void,
): Resume & { statusRef: { current: ViewInstance | null }; aimedAtResume: () => boolean } {
  const [busy, setBusy] = useState(false);
  const [resumed, setResumed] = useState(false);
  const statusRef = useRef<ViewInstance | null>(null);
  const landedAt = useRef(-Infinity);
  useSendingWords(busy ? RESUMING : undefined);

  useEffect(() => {
    if (!busy) return undefined;
    let here = true;
    const answered = setTimeout(() => {
      void onceSendingSaid(RESUMING).then(() => {
        if (!here) return;
        const fails = visitNow().events[id]?.resumeFails ?? 0;
        setBusy(false);
        if (fails > 0) {
          keepVisit(kept(visitNow(), id, { resumeFails: fails - 1 }));
          setBar(NOT_RESUMED);
        } else {
          setTold((told) => ({ ...told, event: { ...told.event, status: 'live' } }));
          setResumed(true);
          landedAt.current = Date.now();
        }
      });
    }, RESUMING_MS);

    return () => {
      here = false;
      clearTimeout(answered);
    };
  }, [busy, id, setBar, setTold]);

  useEffect(() => {
    if (!resumed) return undefined;
    const settled = setTimeout(() => moveKeysBack(statusRef.current), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [resumed]);

  const press = () => {
    setBar(null);
    setBusy(true);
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
