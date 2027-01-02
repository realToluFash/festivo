import { type CalendarMonth, monthOfDay, shiftMonth } from '@soirely/domain';
import { useRef, useState } from 'react';
import type { GestureResponderEvent } from 'react-native';

import { type Point, type Size, movedBy, weeksIn } from '../../kit/datePicker.ts';

/** The month iOS’s calendar shows, followed by what is chosen and pressed in it: iOS does not say which it is. */
export function useMonthInView(opensOn: string, locale: string, calendar: Size) {
  const [month, setMonth] = useState(() => monthOfDay(opensOn));
  const [wheels, setWheels] = useState(false);
  const touch = useRef<{ at: Point; page: Point; when: number; month: CalendarMonth } | null>(null);

  return {
    weeks: weeksIn(month, locale),
    /** The month and the year are being chosen on wheels, in the place of the weeks. */
    wheels,
    toDay: (day: string) => setMonth(monthOfDay(day)),
    touches: {
      onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
        const { locationX, locationY, pageX, pageY, timestamp } = nativeEvent;
        touch.current = {
          at: { x: locationX, y: locationY },
          page: { x: pageX, y: pageY },
          when: timestamp,
          month,
        };
      },
      onTouchEnd: ({ nativeEvent }: GestureResponderEvent) => {
        const began = touch.current;
        touch.current = null;
        if (began == null) return;
        const { at, page, when } = began;
        const to = { x: at.x + nativeEvent.pageX - page.x, y: at.y + nativeEvent.pageY - page.y };
        const by = movedBy(at, to, nativeEvent.timestamp - when, calendar);
        if (by === 'wheels') setWheels((on) => !on);
        else if (by !== 0 && !wheels) setMonth(shiftMonth(began.month, by));
      },
      onTouchCancel: () => {
        touch.current = null;
      },
    },
  };
}
