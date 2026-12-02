import { serverClock } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';

const RING = 2 * Math.PI * 12.5;
const SECONDS = 10;

export function secondsLeft(sendsAt: string, now: Date): number {
  return Math.min(SECONDS, Math.max(0, Math.ceil((Date.parse(sendsAt) - now.getTime()) / 1000)));
}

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

/** The ten seconds on the message (sc-3963, the demo's Countdown): 5 and 0 are said by the page, 10 by Send. */
export function Countdown({
  sendsAt,
  say,
  onShown,
  onCancel,
  onOver,
}: {
  sendsAt: string;
  say: (words: string) => void;
  onShown: () => void;
  onCancel: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation();
  const [left, setLeft] = useState(() => secondsLeft(sendsAt, serverClock.now()));
  const said = useRef(left);
  const over = useRef(onOver);
  const cancel = useRef(onCancel);

  useEffect(() => {
    over.current = onOver;
    cancel.current = onCancel;
  });

  useEffect(onShown, [onShown]);

  useEffect(() => {
    const keys = (key: KeyboardEvent) => {
      if (key.key.toLowerCase() !== 'z' || !(key.metaKey || key.ctrlKey)) return;
      key.preventDefault();
      cancel.current();
    };
    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setLeft(secondsLeft(sendsAt, serverClock.now())), 250);

    return () => window.clearInterval(id);
  }, [sendsAt]);

  useEffect(() => {
    if (left <= 5 && said.current > 5) say(t('eventMessages.sendingIn', { count: 5 }));
    said.current = left;
    if (left === 0) over.current();
  }, [left, say, t]);

  return (
    <div className="mg-countdown">
      <span className="mg-clock" aria-hidden="true">
        <svg viewBox="0 0 28 28" width={28} height={28}>
          <circle className="mg-clock-track" cx={14} cy={14} r={12.5} />
          <circle
            className="mg-clock-sweep"
            cx={14}
            cy={14}
            r={12.5}
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - left / SECONDS)}
            transform="rotate(-90 14 14)"
          />
        </svg>
        <span className="mg-clock-n">{left}</span>
      </span>
      <span className="mg-countdown-words" aria-hidden="true">
        {t('eventMessages.sendingIn', { count: left })}
      </span>
      <button
        type="button"
        className="desk-text"
        data-focus="cancel"
        aria-keyshortcuts="Meta+Z Control+Z"
        onClick={onCancel}
      >
        <Glyph name="undo" size={17} weight={2.3} />
        {t('eventMessages.cancel')}
      </button>
    </div>
  );
}
