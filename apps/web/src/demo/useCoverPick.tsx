import { COVER_TYPES, coverFileRefusal } from '@soirely/domain';
import { useRef, useState } from 'react';

import { EVENT_WORDS as W } from './events.ts';

const COVER_ACCEPT = [...COVER_TYPES, '.heic', '.heif'].join(',');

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

/** Upload's file chooser and its check of type and size, so every cover picks a photo the same way; a small one is taken, and only said to look blurry (sc-203585). */
export function useCoverPick(
  onChosen: (file: File, size: Size | null, url: string | null) => void,
  refused: string | null = null,
) {
  const [refusal, setRefusal] = useState<string | null>(refused);
  const file = useRef<HTMLInputElement>(null);

  const chosen = async (files: FileList | null) => {
    const one = files?.[0];
    if (file.current != null) file.current.value = '';
    if (one == null) return;

    const refusing = coverFileRefusal(one);
    if (refusing != null) return setRefusal(refusing === 'size' ? W.refusedSize : W.refusedType);

    const size = await sizeOf(one);
    setRefusal(null);
    onChosen(one, size, size == null ? null : URL.createObjectURL(one));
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
