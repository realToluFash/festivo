import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type FlatListInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import { type ListProps, useStartsAt } from './GuestListPhone.tsx';
import { type Capabilities, type Found, foldOpen } from './guestListRules.ts';
import { holdingOf, scrollsOf } from './holds.ts';
import { useReturnsToRow } from './returnsToRow.ts';
import { type Shape, guessedAt, rowHeightsOf } from './rowHeights.ts';
import { useLanding } from './useLanding.ts';
import { useTurnKeepsRow } from './useTurnKeepsRow.tsx';

export const LIST_TOP = tokens.spaceSm;

/** What the iPad's table and its rows at larger text share: how the long list is laid out, opened, and held in its place. */
export function useTabletList(
  props: ListProps,
  upright: boolean,
  shapeOf: (row: Found, open: boolean, caps: Capabilities) => Shape,
  /** How much of the top is covered once the list is scrolled. */
  room: RefObject<number>,
  /** As much of it as is there already while the list's own head is. */
  headed: () => number,
  /** Whether Find a guest stands over the list once it is scrolled. */
  fieldPinned: boolean,
) {
  const { view, caps, pressed } = props;
  const list = useRef<FlatListInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const [y] = useState(() => new Animated.Value(0));
  const scale = useTextScale();
  const frame = useRef<ViewInstance>(null);
  const target = useRef<ViewInstance | null>(null);
  const tall = useRef(0);
  const [returning] = useState(holdingOf);

  const [scrolled] = useState(() => {
    const offset = { current: 0 };
    const scrolls = scrollsOf();

    return {
      offset,
      scrolls,
      /** A list mounted anew is already at its top, so it sends no scroll to say so. */
      atTop: () => {
        offset.current = 0;
        y.setValue(0);
      },
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: false,
        listener: ({ nativeEvent }: { nativeEvent: { contentOffset: { y: number } } }) => {
          offset.current = nativeEvent.contentOffset.y;
        },
      }),
    };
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
    fieldPinned ? null : field,
  );
  const shaped = useMemo(
    () =>
      view.rows.map((row) => {
        const { shape, guess } = shapeOf(row, foldOpen(row, view.choice, pressed), caps);

        return { key: row.guest.id, shape, guess: guessedAt(guess, scale) };
      }),
    [view, pressed, caps, scale, shapeOf],
  );
  const [heights] = useState(() => rowHeightsOf(LIST_TOP));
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
  const landing = useLanding(list, placing, headed);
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
    heights,
    shaped,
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
