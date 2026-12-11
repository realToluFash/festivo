import { type ReactNode, useState } from 'react';
import { Platform } from 'react-native';

import { type BackSizing } from '../layout/focusedHeader.ts';
import { phoneTopFrom } from './bellTop.ts';
import { MeasuredWords } from './Title.tsx';

export interface PhoneTop {
  measure: ReactNode;
  back: { sizing: BackSizing; size: number };
  markAt: number;
  under: boolean;
  pending: boolean;
  onRoom: (width: number) => void;
}

/** The phone bell screen's top (sc-107962): Back and Mark all read each whole, sharing the row only where both fit on one line, else Mark all read goes under the title. Back has the whole row, and neither steps down for the other. */
export function usePhoneTop(
  scale: number,
  titleAt: number,
  place: string,
  label: string,
): PhoneTop {
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const keep = (size: number) => (text: string, width: number) => {
    const key = `${size}|${text}`;
    setWidths((now) => (now[key] === width ? now : { ...now, [key]: width }));
  };
  const { sizing, backAt, markStart, pieces, markAt, under, pending } = phoneTopFrom(
    scale,
    titleAt,
    room,
    place,
    label,
    (size, text) => widths[`${size}|${text}`],
    Platform.OS,
  );

  return {
    measure: (
      <>
        <MeasuredWords
          words={[place]}
          size={sizing.full}
          weight="semibold"
          allowFontScaling={false}
          onWidth={keep(sizing.full)}
        />
        <MeasuredWords
          words={pieces}
          size={markStart}
          weight="semibold"
          allowFontScaling={false}
          onWidth={keep(markStart)}
        />
        <MeasuredWords
          words={[label]}
          size={markAt}
          weight="semibold"
          allowFontScaling={false}
          onWidth={keep(markAt)}
        />
      </>
    ),
    back: { sizing, size: backAt },
    markAt,
    under,
    pending,
    onRoom: (width) => setRoom((now) => (now === width ? now : width)),
  };
}
