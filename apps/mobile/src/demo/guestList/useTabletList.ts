import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type FlatListInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { useBandPlace, useKeptAsBandGoes } from '../BandPlace.tsx';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import { useEventKept } from './EventKept.tsx';
import { type ListProps, useStartsAt } from './GuestListPhone.tsx';
import { type Capabilities, type Found, foldOpen } from './guestListRules.ts';
import { holdingOf, scrollsOf } from './holds.ts';
import { useReturnsToRow } from './returnsToRow.ts';
import { type Shape, closedRow, guessedAt, rowHeightsOf } from './rowHeights.ts';
import { useLanding } from './useLanding.ts';
import { useRowTall } from './useRowTall.ts';
import { useTurnKeepsRow } from './useTurnKeepsRow.tsx';

export const LIST_TOP = tokens.spaceSm;

/** What the iPad's table and its rows at larger text share: how the long list is laid out, opened, and held in its place. */
export function useTabletList(
  props: ListProps,
  upright: boolean,
  shapeOf: (row: Found, open: boolean, caps: Capabilities) => Shape,
  over: {
    /** What stands over the event's line. */
    above: number;
    /** What stays under it once the list is scrolled. */
    controls: number;
    /** As much of that as is not there yet while the list's own head is. */
    late?: number;
    /** Whether Find a guest is in it. */
    field: boolean;
  },
) {
  const { view, caps, pressed } = props;
  const list = useRef<FlatListInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const [y] = useState(() => new Animated.Value(0));
  const scale = useTextScale();
  const frame = useRef<ViewInstance>(null);
  const target = useRef<ViewInstance | null>(null);
  const tall = useRef(0);
  const shaped = useMemo(
    () =>
      view.rows.map((row) => {
        const { shape, guess } = shapeOf(row, foldOpen(row, view.choice, pressed), caps);

        return { key: row.guest.id, shape, guess: guessedAt(guess, scale) };
      }),
    [view, pressed, caps, scale, shapeOf],
  );
  const [heights] = useState(() => rowHeightsOf(LIST_TOP));
  const first = view.rows.find((row) => !foldOpen(row, view.choice, pressed)) ?? view.rows[0];
  const firstRow = useRowTall(
    heights,
    first && closedRow(first.guest.id, shapeOf(first, false, caps), scale),
    scale,
  );
  const { above, controls, late = 0 } = over;
  const kept = useEventKept(props.event, { above, controls, row: firstRow.tall });
  const covered = kept.tall + controls;
  const room = useRef(controls);
  useEffect(() => {
    room.current = covered;
  }, [covered]);
  const [returning] = useState(holdingOf);

  const [scrolled] = useState(() => {
    const offset = { current: 0 };
    const scrolls = scrollsOf();

    return {
      offset,
      scrolls,
      /** A list mounted anew is already where it opens, so it sends no scroll to say so. */
      mountsAt: (at: number) => {
        offset.current = at;
        y.setValue(at);
      },
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: false,
        listener: ({ nativeEvent }: { nativeEvent: { contentOffset: { y: number } } }) => {
          offset.current = nativeEvent.contentOffset.y;
        },
      }),
    };
  });
  useKeptAsBandGoes(useBandPlace(null), scrolled.offset, (offset) => {
    scrolled.scrolls.asked();
    list.current?.scrollToOffset({ offset, animated: false });
  });
  const placing = useMemo(
    () => ({
      frame,
      target,
      offset: scrolled.offset,
      room,
      tall,
      scrolls: scrolled.scrolls,
      returning,
      foot: tokens.space6xl,
    }),
    [returning, room, scrolled],
  );
  const [opensAt] = useState(() => {
    const index = props.startAtEnd ? view.rows.length - 1 : props.startAt;

    return { index, key: index == null ? null : (view.rows[index]?.guest.id ?? null) };
  });
  const starts = useStartsAt(
    list,
    placing,
    opensAt.index,
    props.startAtEnd,
    props.resets,
    over.field ? null : field,
  );
  const {
    Cell,
    onTouched: turnTouched,
    under,
  } = useTurnKeepsRow(list, placing, y, upright, scale, starts.letsGo);
  const { row: back, onTouched: backTouched } = useReturnsToRow(
    list,
    placing,
    props,
    () => {
      starts.onTouched();
      turnTouched();
    },
    (guest) => view.rows.findIndex((row) => row.guest.id === guest),
    field,
  );
  const landing = useLanding(list, placing, () => covered - late);
  const onTouched = () => {
    starts.onTouched();
    turnTouched();
    backTouched();
    landing.onTouched();
  };
  useEffect(() => {
    const heard = y.addListener(({ value }) => {
      if (scrolled.scrolls.heard()) onTouched();
      const at = under() ?? heights.at(shaped, value + room.current);
      props.onPlace(at == null ? null : (shaped[at]?.key ?? null));
    });

    return () => y.removeListener(heard);
  });
  const narrowedAt = useRef(props.resets);
  useEffect(() => {
    if (narrowedAt.current === props.resets) return;
    narrowedAt.current = props.resets;
    turnTouched();
  }, [props.resets, turnTouched]);

  return {
    list,
    field,
    y,
    scale,
    frame,
    target,
    headed: heights.headed,
    layout: (index: number) => heights.layout(shaped, index),
    onRow: (index: number, { height, width }: { height: number; width: number }) => {
      const row = shaped[index];
      if (row != null) heights.measured(row, height, width, scale);
      firstRow.onMeasured();
    },
    kept,
    room,
    opensAt,
    scrolled,
    Cell,
    back,
    lands: landing.lands,
    reveals: landing.reveals,
    onTouched,
    onSized: (_wide: number, height: number) => {
      tall.current = height;
    },
  };
}
