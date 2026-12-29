import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { FlatListInstance, ViewInstance } from 'react-native';

import type { Placing } from './GuestListPhone.tsx';

/** What is over the notices a list opens with, and what has to be seen of them. */
export interface Landing {
  notice: RefObject<ViewInstance | null>;
  /** The last of it that has to be in view as the list opens. */
  through: RefObject<ViewInstance | null>;
}

/** Brings a notice to the list's top, and only where the list as it opens would hide some of it. Gives back what stops it. */
export type Lands = (landing: Landing, then: () => void) => () => void;

/** Scrolls as far as it takes to have all of a notice's button clear of the list's ends, wherever the list has been taken since it opened. Gives back what stops it. */
export type Reveals = (landing: Landing) => () => void;

const DRAWS_MS = 350;
const SETTLES_MS = 160;
const LOOKS = 4;
const CLEAR = 8;

export function useLanding(
  list: RefObject<FlatListInstance | null>,
  { frame, offset, foot, scrolls }: Placing,
  /** How much of the top stays covered while the list's own head is there. */
  covered: () => number,
  /** How much of its foot is seen only through a fade. */
  fades = 0,
): { lands: Lands; reveals: Reveals; onTouched: () => void } {
  const touched = useRef(false);
  const over = useRef(covered);
  useEffect(() => {
    over.current = covered;
  });
  const onTouched = useCallback(() => {
    touched.current = true;
  }, []);
  const lands = useCallback<Lands>(
    ({ notice, through }, then) => {
      let wait: ReturnType<typeof setTimeout>;
      let looks = 0;
      let hidden = false;
      const look = () => {
        looks += 1;
        if (touched.current) return;
        if (looks > LOOKS) {
          then();

          return;
        }
        wait = setTimeout(look, SETTLES_MS);
        notice.current?.measureInWindow((_x, top) =>
          through.current?.measureInWindow((_throughX, throughTop, _throughWide, throughTall) =>
            frame.current?.measureInWindow((_frameX, frameTop, _frameWide, frameTall) => {
              const start = frameTop + over.current();
              if (looks === 1)
                hidden = top < start || throughTop + throughTall > frameTop + frameTall - foot;
              const by = top - CLEAR - start;
              if (!hidden || touched.current || Math.abs(by) < 1) return;
              scrolls.asked();
              list.current?.scrollToOffset({
                offset: Math.max(0, offset.current + by),
                animated: false,
              });
            }),
          ),
        );
      };
      wait = setTimeout(look, DRAWS_MS);

      return () => clearTimeout(wait);
    },
    [foot, frame, list, offset, scrolls],
  );
  const reveals = useCallback<Reveals>(
    ({ notice, through }) => {
      const wait = setTimeout(
        () =>
          notice.current?.measureInWindow((_x, top) =>
            through.current?.measureInWindow((_throughX, throughTop, _throughWide, throughTall) =>
              frame.current?.measureInWindow((_frameX, frameTop, _frameWide, frameTall) => {
                const under =
                  throughTop + throughTall + CLEAR - (frameTop + frameTall - Math.max(foot, fades));
                const start = frameTop + over.current() + CLEAR;
                const by =
                  under > 0 ? under : throughTop < start ? Math.max(top - start, under) : 0;
                if (by === 0) return;
                scrolls.asked();
                list.current?.scrollToOffset({
                  offset: Math.max(0, offset.current + by),
                  animated: false,
                });
              }),
            ),
          ),
        SETTLES_MS,
      );

      return () => clearTimeout(wait);
    },
    [fades, foot, frame, list, offset, scrolls],
  );

  return { lands, reveals, onTouched };
}
