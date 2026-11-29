import { type ReactNode, useState } from 'react';

import { type BackSizing, backWordSize, pillWidth } from '../layout/focusedHeader.ts';
import { piecesIn } from '../layout/textSize.ts';
import { BELL_MARK_ALL, markAllSize, markAllUnder, phoneBack } from './bellTop.ts';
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
  const sizing = phoneBack(scale, titleAt);
  const markStart = BELL_MARK_ALL * scale;
  const pieces = piecesIn([label]);
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const at = (size: number, text: string) => widths[`${size}|${text}`];
  const keep = (size: number) => (text: string, width: number) => {
    const key = `${size}|${text}`;
    setWidths((now) => (now[key] === width ? now : { ...now, [key]: width }));
  };
  const word = at(sizing.full, place);
  const pieceWidths = pieces.map((piece) => at(markStart, piece));
  const widest = pieceWidths.every((width) => width != null)
    ? Math.max(...pieceWidths.map((width) => width ?? 0))
    : null;
  const markAt = widest == null || room === 0 ? markStart : markAllSize(scale, widest, room);
  const markWidth = at(markAt, label);
  const size = word == null || room === 0 ? sizing.full : backWordSize(sizing, word, room);
  const pending = room === 0 || word == null || widest == null || markWidth == null;
  const under =
    !pending && markAllUnder({ room, heading: pillWidth(sizing, word, size), markAll: markWidth });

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
    back: { sizing, size },
    markAt,
    under,
    pending,
    onRoom: (width) => setRoom((now) => (now === width ? now : width)),
  };
}
