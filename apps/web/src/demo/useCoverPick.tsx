import {
  COVER_TYPES,
  type CoverRefusal,
  coverDimensionsRefusal,
  coverFileRefusal,
} from '@soirely/domain';
import { useRef, useState } from 'react';

import { EVENT_WORDS as W } from './events.ts';

const COVER_ACCEPT = [...COVER_TYPES, '.heic', '.heif'].join(',');
const PICK_REFUSED: Record<CoverRefusal, string> = {
  type: W.refusedType,
  size: W.refusedSize,
  dimensions: W.refusedDimensions,
};

interface Size {
  width: number;
  height: number;
}

function sizeOf(file: File): Promise<Size | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const done = (size: Size | null) => {
      URL.revokeObjectURL(url);
      resolve(size);
    };

    image.onload = () => done({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => done(null);
    image.src = url;
  });
}

/** Upload's file chooser and its check of type, size and dimensions, so every cover picks a photo the same way. */
export function useCoverPick(
  onChosen: (file: File, size: Size | null, url: string | null) => void,
  refused: string | null = null,
  /** sc-203585: a photo under 1200 × 675 is taken, and only said to look blurry. */
  takesSmall = false,
) {
  const [refusal, setRefusal] = useState<string | null>(refused);
  const file = useRef<HTMLInputElement>(null);

  const chosen = async (files: FileList | null) => {
    const one = files?.[0];
    if (file.current != null) file.current.value = '';
    if (one == null) return;

    const size = coverFileRefusal(one) == null ? await sizeOf(one) : null;
    const refusing = coverFileRefusal(one) ?? (takesSmall ? null : coverDimensionsRefusal(size));
    if (refusing != null) return setRefusal(PICK_REFUSED[refusing]);

    setRefusal(null);
    onChosen(one, size, takesSmall && size != null ? URL.createObjectURL(one) : null);
  };

  const input = (
    <input
      ref={file}
      type="file"
      className="desk-unseen"
      accept={COVER_ACCEPT}
      tabIndex={-1}
      aria-hidden="true"
      onChange={(change) => void chosen(change.target.files)}
    />
  );

  return { input, pick: () => file.current?.click(), refusal, setRefusal };
}
