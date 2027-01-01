import { useState } from 'react';

import {
  type Space,
  footOf,
  isFound,
  roomIn,
  searchOf,
  tried,
  widthOf,
  widthsFor,
} from './makeLiveQuestionRules.ts';

/** How wide the question is, and where it ends: found by laying it out, wider while it does not fit. It is not shown until then, and `still` keeps its foot where it was. */
export function useQuestionSize({
  space,
  phone,
  larger,
  word,
  says,
  still,
}: {
  space: Space;
  phone: boolean;
  larger: boolean;
  /** Its widest word, or null until that has been measured. */
  word: number | null;
  says: string;
  still: boolean;
}) {
  const widths = widthsFor({ across: space.across, word: word ?? 0, phone, larger });
  const place = `${space.across}|${space.down}|${space.top}`;
  const key = `${place}|${widths.join()}|${says}`;
  const [found, setFound] = useState({ key, place, search: searchOf(widths) });
  const [laid, setLaid] = useState<{ says: string; width: number; high: number } | null>(null);
  const [rests, setRests] = useState<{ place: string; high: number } | null>(null);

  const highAt = (width: number) =>
    laid?.says === says && laid.width === width ? laid.high : null;
  const last =
    found.key === key
      ? found.search
      : searchOf(widths, found.place === place ? widthOf(found.search) : 0);
  const seen = word == null ? null : highAt(widthOf(last));
  const search = seen == null ? last : tried(last, seen <= roomIn(space));
  if (found.key !== key || found.search !== search) setFound({ key, place, search });

  const width = widthOf(search);
  const high = word != null && isFound(search) ? highAt(width) : null;
  if (high != null && (rests?.place !== place || (!still && rests.high !== high)))
    setRests({ place, high });

  return {
    width,
    shown: rests?.place === place,
    foot: footOf(rests?.high ?? 0, space),
    onSized: (across: number, tall: number) => {
      if (Math.abs(across - width) <= 1) setLaid({ says, width, high: tall });
    },
  };
}
