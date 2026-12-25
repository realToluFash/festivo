import {
  COUNTDOWN_SECONDS,
  type Counting,
  countdownDeadline,
  countdownGone,
  countdownReads,
  countdownShows,
  serverClock,
} from '@soirely/domain';
import { ApiError } from '@soirely/api-client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { api } from '../../../api.ts';
import { gate } from './messagesGate.ts';

const RING = 2 * Math.PI * 12.5;

/** The server's time, ticking while `ticking` holds: a list row's "Sending in 8…" follows its message's ten seconds. */
export function useNow(ticking: boolean): Date {
  const [now, setNow] = useState(() => serverClock.now());

  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setNow(serverClock.now()), 250);

    return () => window.clearInterval(id);
  }, [ticking]);

  return now;
}

/** The ten seconds on the message (sc-3963, the demo's Countdown): 5 and 0 are said by the page, 10 by Send. They run from when it shows, which tells Soirely so (sc-134137). At 0 it tells the page whether its Cancel had focus, which goes with it (sc-147622). */
export function Countdown({
  eventId,
  message,
  newest,
  say,
  onShown,
  onCancel,
  onOver,
  onGoneWithFocus,
}: {
  eventId: string;
  message: Counting;
  /** The newest of the messages counting: Cmd/Ctrl+Z cancels it, and focus after Send lands on its Cancel. */
  newest: boolean;
  say: (words: string) => void;
  onShown: () => void;
  onCancel: () => void;
  onOver: (until: string | null, hadFocus: boolean) => void;
  /** It went before this device's 0, with focus on its Cancel (sc-147622). */
  onGoneWithFocus: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [left, setLeft] = useState(() => {
    countdownShows(message);

    return countdownReads(message);
  });
  const said = useRef(left);
  const over = useRef(onOver);
  const cancel = useRef(onCancel);
  const counting = useRef(message);
  const button = useRef<HTMLButtonElement>(null);
  const gone = useRef(onGoneWithFocus);
  const ended = useRef(false);
  const { id } = message;

  useEffect(() => {
    gone.current = onGoneWithFocus;
    over.current = onOver;
    cancel.current = onCancel;
    counting.current = message;
  });

  useEffect(onShown, [onShown]);

  useEffect(() => {
    gate
      .write(() => api.startGuestMessageCountdown(eventId, id))
      .catch((error: unknown) => {
        if (!(error instanceof ApiError && error.status === 409)) return;
        countdownGone(counting.current);
        setLeft(countdownReads(counting.current));
      });
  }, [eventId, id]);

  useEffect(() => {
    if (!newest) return;
    const keys = (key: KeyboardEvent) => {
      if (key.key.toLowerCase() !== 'z' || !(key.metaKey || key.ctrlKey)) return;
      key.preventDefault();
      cancel.current();
    };
    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [newest]);

  // Before the button leaves the page, while it still holds the focus.
  useLayoutEffect(() => {
    const cancelButton = button.current;

    return () => {
      if (!ended.current && cancelButton != null && document.activeElement === cancelButton)
        gone.current(id);
    };
  }, [id]);

  useEffect(() => {
    const timer = window.setInterval(() => setLeft(countdownReads(counting.current)), 250);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (left <= 5 && said.current > 5) say(t('eventMessages.sendingIn', { count: 5 }));
    said.current = left;
    if (left !== 0) return;
    ended.current = true;
    over.current(
      countdownDeadline(counting.current),
      button.current != null && document.activeElement === button.current,
    );
  }, [left, say, t]);

  return (
    <div className="mg-countdown" data-newest-end={newest ? '' : undefined}>
      <span className="mg-clock" aria-hidden="true">
        <svg viewBox="0 0 28 28" width={28} height={28}>
          <circle className="mg-clock-track" cx={14} cy={14} r={12.5} />
          <circle
            className="mg-clock-sweep"
            cx={14}
            cy={14}
            r={12.5}
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - left / COUNTDOWN_SECONDS)}
            transform="rotate(-90 14 14)"
          />
        </svg>
        <span className="mg-clock-n">{left}</span>
      </span>
      <span className="mg-countdown-words" aria-hidden="true">
        {t('eventMessages.sendingIn', { count: left })}
      </span>
      <button
        ref={button}
        type="button"
        className="desk-text"
        data-focus={newest ? 'cancel' : undefined}
        aria-keyshortcuts="Meta+Z Control+Z"
        onClick={onCancel}
      >
        <Glyph name="undo" size={17} weight={2.3} />
        {t('eventMessages.cancel')}
      </button>
    </div>
  );
}
