import { endMovedLine } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import type { Picking } from '../../components/MomentPick.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import type { Wall } from '../events/startOffsets.ts';
import { PickBox } from '../replyBy/PickBox.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { ErrorLine, HelpLine } from '../writeToGuests/WriteParts.tsx';
import { Group, LabelRow, MomentBoxes, MovedLine, PartCard } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { timesIn, zoneShown } from './partLines.ts';
import { type Draft, type Moment, type Moved, settledIn, startsAt, wallAt } from './partRules.ts';
import { said } from './partWords.ts';

const ID = 'demo.editPart.dates';

export interface ZoneAsked {
  value: string;
  /** Searched for already. */
  typed?: string | undefined;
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
  zoneTyped,
  replyMoves,
  ended,
  onMoment,
  onZone,
}: FormProps & {
  left?: DatesLeft | undefined;
  /** The list of zones opens with the form, with this searched for. */
  zoneTyped?: string | undefined;
  /** Reply by is not before this start, and saving moves it. */
  replyMoves: string | null;
  ended: boolean;
  onMoment: (picking: Picking, from: Opener) => void;
  onZone: (asked: ZoneAsked, from: Opener) => void;
}) {
  const { t, locale } = speech;
  const [{ endMoved, changed }, setLeft] = useState(left);
  const startDate = useRef<ViewInstance>(null);
  const startTime = useRef<ViewInstance>(null);
  const endDate = useRef<ViewInstance>(null);
  const endTime = useRef<ViewInstance>(null);
  const zoneBox = useRef<ViewInstance>(null);
  const error = errorAt('ends');
  const changedTo = (moment: Moment) => {
    const time = changed[moment];

    return time == null ? null : said(speech, 'changedTo', { time });
  };
  const startChanged = changedTo('starts');
  const endChanged = changedTo('ends');
  useReadOut(startChanged);
  useReadOut(replyMoves);
  useReadOut(endChanged ?? endMoved);
  useReadOut(error);

  const takeStart = (next: Wall) => {
    const moved = startsAt(draft, next, locale);
    onDraft(moved.draft);
    setLeft(leftBy(speech, draft, moved));
  };
  const takeEnd = (next: Wall) => {
    const moved = settledIn({ ...draft, endDate: next.date, endTime: next.time }, ['ends'], locale);
    onDraft(moved.draft);
    setLeft({ endMoved: null, changed: moved.changed });
  };
  const pick = (moment: Moment, mode: Picking['mode'], from: Opener) =>
    onMoment(
      {
        title: timesIn(speech, draft.zone),
        mode,
        field: wallAt(draft, moment),
        take: moment === 'starts' ? takeStart : takeEnd,
      },
      from,
    );
  const askZone = (typed?: string) =>
    onZone(
      {
        value: draft.zone,
        typed,
        start: wallAt(draft, 'starts'),
        onPick: (zone) => {
          const moved = settledIn({ ...draft, zone }, ['starts', 'ends'], locale);
          onDraft(moved.draft);
          setLeft((last) => ({ ...last, changed: moved.changed }));
        },
      },
      zoneBox,
    );
  useEffect(() => {
    if (zoneTyped != null) askZone(zoneTyped);
    // Only as the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const boxes = { hold, sent, show, speech };
  const zone = zoneShown(speech, draft);

  return (
    <PartCard dim={ended} testID={ID}>
      <Group>
        <LabelRow label={t('eventForm.starts')} required reads speech={speech} />
        <MomentBoxes
          {...boxes}
          field="starts"
          label={t('eventForm.starts')}
          at={wallAt(draft, 'starts')}
          dateBox={startDate}
          timeBox={startTime}
          onDate={() => pick('starts', 'date', startDate)}
          onTime={() => pick('starts', 'time', startTime)}
          testID={`${ID}.starts`}
        />
        {startChanged != null && <MovedLine words={startChanged} testID={`${ID}.starts.changed`} />}
        {replyMoves != null && <MovedLine words={replyMoves} testID={`${ID}.replyMoves`} />}
      </Group>
      <Group>
        <LabelRow label={t('eventForm.ends')} required reads speech={speech} />
        <MomentBoxes
          {...boxes}
          field="ends"
          label={t('eventForm.ends')}
          at={wallAt(draft, 'ends')}
          error={error}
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
      <Group>
        <LabelRow label={t('eventForm.timeZone')} speech={speech} />
        <PickBox
          ref={zoneBox}
          says={`${t('eventForm.timeZone')}, ${zone}`}
          shown={zone}
          hint={t('eventForm.timeZone')}
          glyph="down"
          off={hold !== 'none'}
          greys={hold === 'held'}
          onPress={() => askZone()}
          testID={`${ID}.zone`}
        />
        <HelpLine words={timesIn(speech, draft.zone)} testID={`${ID}.timesIn`} />
      </Group>
    </PartCard>
  );
}
