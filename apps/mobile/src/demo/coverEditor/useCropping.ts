import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { useFocusBack } from '../../components/Sheet.tsx';
import type { PartActions } from './CoverPart.tsx';
import {
  type Flow,
  OPENS_MS,
  type PhotoKey,
  SLOW_OPENS_MS,
  SLOW_UPLOAD_MS,
  UPLOAD_MS,
  adjusting,
  chose,
  coloured,
  describedAs,
  guestsMayOpen,
  opened,
  picked,
  removed,
  showsStale,
  uploadAnswer,
  uploadAnswered,
} from './coverEditorRules.ts';

type Change = (next: (flow: Flow) => Flow) => void;

/** What the Cover photo card's buttons do, over stand-ins for the photo library and the server. */
export function useCropping({
  flow,
  change,
  hands,
  slowly = null,
  keysBack = false,
}: {
  flow: Flow;
  change: Change;
  hands: PhotoKey;
  /** The first of its kind takes long enough to be looked at. */
  slowly?: 'opening' | 'uploading' | null;
  keysBack?: boolean;
}) {
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const slow = useRef(true);
  const latest = useRef(change);
  useLayoutEffect(() => {
    latest.current = change;
  });
  const later = (run: () => void, after: number) => {
    timers.current.push(setTimeout(run, after));
  };

  useEffect(() => {
    const all = timers.current;

    return () => all.forEach(clearTimeout);
  }, []);

  const opening = flow.editor?.opening === true;
  useEffect(() => {
    if (!opening) return;
    const after = slow.current && slowly === 'opening' ? SLOW_OPENS_MS : OPENS_MS;
    slow.current = false;
    later(() => latest.current(opened), after);
  }, [opening, slowly]);

  // The stand-in upload is never taken back: an attempt Cancel abandoned still answers, and the rules ignore it.
  const sending = flow.editor?.sending ?? null;
  useEffect(() => {
    if (sending == null) return;
    const after = slow.current && slowly === 'uploading' ? SLOW_UPLOAD_MS : UPLOAD_MS;
    slow.current = false;
    later(
      () =>
        latest.current((now) => {
          if (now.editor?.sending !== sending) return uploadAnswered(now, sending, 'uploaded');
          const { answer, flow: owed } = uploadAnswer(now);

          return uploadAnswered(owed, sending, answer);
        }),
      after,
    );
  }, [sending, slowly]);

  const chooseRef = useRef<ViewInstance>(null);
  const replaceRef = useRef<ViewInstance>(null);
  const adjustRef = useRef<ViewInstance>(null);
  const [replacing, setReplacing] = useState(false);
  const cropFrom = flow.editor?.from;
  useFocusBack(
    cropFrom === 'pick',
    replacing && showsStale(flow) ? replaceRef : chooseRef,
    keysBack,
  );
  useFocusBack(cropFrom === 'adjust', adjustRef, keysBack);

  const choose = (replaces: boolean) => {
    putKeysAway();
    setReplacing(replaces);
    change((now) => picked(now, hands, true));
  };
  const actions: PartActions = {
    onChoice: (choice) => {
      putKeysAway();
      change((now) => chose(now, choice));
    },
    onSwatch: (swatch) => change((now) => coloured(now, swatch)),
    onUpload: () => choose(false),
    onReplace: () => choose(true),
    onAdjust: () => {
      putKeysAway();
      change(adjusting);
    },
    onRemove: () => {
      putKeysAway();
      change(removed);
    },
    onDescribe: (typed) => change((now) => describedAs(now, typed)),
    onGuests: (on) => change((now) => guestsMayOpen(now, on)),
  };

  return { actions, chooseRef, replaceRef, adjustRef };
}
