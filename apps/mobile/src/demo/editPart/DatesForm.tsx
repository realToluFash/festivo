import { endMovedLine } from '@soirely/domain';
import {
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { dateTitle } from '../../kit/dateTitle.ts';
import { useLinkedPress } from '../datePicker/linkOpens.ts';
import type { Picking } from '../datePicker/MomentPick.tsx';
import type { Wall } from '../events/startOffsets.ts';
import { PickBox } from '../replyBy/PickBox.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { ErrorLine, HelpLine } from '../writeToGuests/WriteParts.tsx';
import {
  Group,
  LabelRow,
  MomentBoxes,
  MovedLine,
  PartCard,
  requiredWord,
  sentTo,
  useSentToBox,
} from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { fieldCity, timesIn, zoneShown } from './partLines.ts';
import { type Draft, type Moment, type Moved, settledIn, startsAt, wallAt } from './partRules.ts';
import { said } from './partWords.ts';

const ID = 'demo.editPart.dates';

export interface ZoneAsked {
  value: string;
  start: Wall;
  onPick: (zone: string) => void;
}

/** What the last change did to the other fields, said where it did it. */
export interface DatesLeft {
  endMoved: string | null;
  changed: Moved['changed'];
}

export const NOTHING_LEFT: DatesLeft = { endMoved: null, changed: {} };

export const leftBy = ({ t, locale }: Speech, was: Draft, moved: Moved): DatesLeft => ({
  endMoved: endMovedLine(was, moved.draft, locale, t),
  changed: moved.changed,
});

type Opener = RefObject<ViewInstance | null>;

/** On a new event, as one card of several: the time zone has a card of its own, and nothing is chosen yet. */
export interface AmongCards {
  heading: ReactNode;
  today: string;
  /** Kept by the form, as the other card's time zone changes it too. */
  left: readonly [DatesLeft, Dispatch<SetStateAction<DatesLeft>>];
}

/** The start carries the end with it, and says so. */
export function DatesForm({
  draft,
  onDraft,
  errorAt,
  hold,
  sent,
  show,
  speech,
  left = NOTHING_LEFT,
  opensAt,
  replyMoves,
  ended,
  onMoment,
  onZone,
  among,
}: FormProps & {
  left?: DatesLeft | undefined;
  /** What opens with the form. */
  opensAt?: 'zone' | 'startTime' | undefined;
  /** Reply by is not before this start, and saving moves it. */
  replyMoves: string | null;
  ended: boolean;
  onMoment: (picking: Picking, from: Opener) => void;
  onZone: (asked: ZoneAsked, from: Opener) => void;
  among?: AmongCards;
}) {
  const { t, locale } = speech;
  const own = useState(left);
  const [{ endMoved, changed }, setLeft] = among?.left ?? own;
  const [endChosen, setEndChosen] = useState(draft.endTime !== '');
  const startDate = useRef<ViewInstance>(null);
  const startTime = useRef<ViewInstance>(null);
  const endDate = useRef<ViewInstance>(null);
  const endTime = useRef<ViewInstance>(null);
  const zoneBox = useRef<ViewInstance>(null);
  const startError = errorAt('starts');
  const error = errorAt('ends');
  const starts = wallAt(draft, 'starts');
  const ends = wallAt(draft, 'ends');
  const changedTo = (moment: Moment) => {
    const time = changed[moment];

    return time == null ? null : said(speech, 'changedTo', { time });
  };
  const startChanged = changedTo('starts');
  const endChanged = changedTo('ends');
  useReadOut(startChanged);
  useReadOut(replyMoves);
  useReadOut(endChanged ?? endMoved);
  useReadOut(among == null ? error : null);

  const takeStart = (next: Wall) => {
    const moved = startsAt(draft, next, locale, endChosen);
    onDraft(moved.draft);
    setLeft(leftBy(speech, draft, moved));
  };
  const takeEnd = (next: Wall) => {
    const moved = settledIn({ ...draft, endDate: next.date, endTime: next.time }, ['ends'], locale);
    onDraft(moved.draft);
    setEndChosen(true);
    setLeft({ endMoved: null, changed: moved.changed });
  };
  /** A day chosen alone leaves its time not chosen. */
  const opensOn = (mode: Picking['mode']): Wall => ({
    date: starts.date || (among?.today ?? ''),
    time: mode === 'time' ? starts.time : '',
  });
  const pick = (moment: Moment, mode: Picking['mode'], from: Opener) =>
    onMoment(
      {
        title:
          mode === 'date'
            ? dateTitle(t, {
                city: fieldCity(speech, draft.zone),
                zone: draft.zone,
                locale,
                none: t(moment === 'starts' ? 'eventForm.starts' : 'eventForm.ends'),
              })
            : (timesIn(speech, draft.zone) ??
              t(moment === 'starts' ? 'eventForm.starts' : 'eventForm.ends')),
        mode,
        field: moment === 'starts' ? starts : ends,
        opensOn: opensOn(mode),
        take: moment === 'starts' ? takeStart : takeEnd,
      },
      from,
    );
  useLinkedPress(() => pick('starts', 'date', startDate));
  const askZone = () =>
    onZone(
      {
        value: draft.zone,
        start: starts,
        onPick: (zone) => {
          const moved = settledIn({ ...draft, zone }, ['starts', 'ends'], locale);
          onDraft(moved.draft);
          setLeft((last) => ({ ...last, changed: moved.changed }));
        },
      },
      zoneBox,
    );
  useEffect(() => {
    if (opensAt === 'zone') askZone();
    if (opensAt === 'startTime') pick('starts', 'time', startTime);
    // Only as the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const boxes = { hold, sent, show, speech };
  const wrongIn = ({ date, time }: Wall) =>
    date === '' || time === ''
      ? { date: date === '', time: time === '' }
      : { date: true, time: ends.date === starts.date };

  return (
    <PartCard dim={ended} heading={among?.heading} testID={ID}>
      <Group field="starts">
        <LabelRow label={t('eventForm.starts')} required reads speech={speech} />
        <MomentBoxes
          {...boxes}
          field="starts"
          label={t('eventForm.starts')}
          at={starts}
          error={startError}
          {...(among != null && { wrong: wrongIn(starts) })}
          dateBox={startDate}
          timeBox={startTime}
          onDate={() => pick('starts', 'date', startDate)}
          onTime={() => pick('starts', 'time', startTime)}
          testID={`${ID}.starts`}
        />
        {startError != null && <ErrorLine words={startError} testID={`${ID}.starts.error`} />}
        {startChanged != null && <MovedLine words={startChanged} testID={`${ID}.starts.changed`} />}
        {replyMoves != null && <MovedLine words={replyMoves} testID={`${ID}.replyMoves`} />}
      </Group>
      <Group field="ends">
        <LabelRow label={t('eventForm.ends')} required reads speech={speech} />
        <MomentBoxes
          {...boxes}
          field="ends"
          label={t('eventForm.ends')}
          at={ends}
          error={error}
          {...(among != null && { wrong: wrongIn(ends) })}
          dateBox={endDate}
          timeBox={endTime}
          onDate={() => pick('ends', 'date', endDate)}
          onTime={() => pick('ends', 'time', endTime)}
          testID={`${ID}.ends`}
        />
        {endChanged != null && <MovedLine words={endChanged} testID={`${ID}.ends.changed`} />}
        {error != null ? (
          <ErrorLine words={error} testID={`${ID}.ends.error`} />
        ) : endMoved != null ? (
          <MovedLine words={endMoved} testID={`${ID}.ends.moved`} />
        ) : (
          !ended && endChanged == null && <HelpLine words={t('eventForm.endsHint')} />
        )}
      </Group>
      {among == null && (
        <ZoneGroup
          ref={zoneBox}
          draft={draft}
          errorAt={errorAt}
          hold={hold}
          onPress={askZone}
          sent={sent}
          show={show}
          speech={speech}
          testID={ID}
        />
      )}
    </PartCard>
  );
}

export function ZoneGroup({
  ref,
  required = false,
  draft,
  errorAt,
  hold,
  onPress,
  sent,
  show,
  speech,
  testID,
}: Pick<FormProps, 'draft' | 'errorAt' | 'hold' | 'sent' | 'show' | 'speech'> & {
  ref: Opener;
  required?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const label = speech.t('eventForm.timeZone');
  const named = required ? `${label}, ${requiredWord(speech)}` : label;
  const zone = zoneShown(speech, draft);
  const times = timesIn(speech, draft.zone);
  const error = errorAt('timeZone');
  useSentToBox(sentTo(sent, 'timeZone'), ref, show);

  return (
    <Group field="timeZone">
      <LabelRow label={label} required={required} speech={speech} />
      <PickBox
        ref={ref}
        says={`${named}, ${zone || speech.t('eventForm.notChosen')}`}
        shown={zone || null}
        hint={label}
        glyph="down"
        error={error}
        off={hold !== 'none'}
        greys={hold === 'held'}
        onPress={onPress}
        testID={`${testID}.zone`}
      />
      {error != null ? (
        <ErrorLine words={error} testID={`${testID}.zone.error`} />
      ) : (
        times != null && <HelpLine words={times} testID={`${testID}.timesIn`} />
      )}
    </Group>
  );
}
