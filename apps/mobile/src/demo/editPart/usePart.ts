import { useEffect, useRef, useState } from 'react';

import {
  ANSWERS_IN,
  FRESH,
  type Flow,
  type Latest,
  type Refusal,
  type Server,
  answered,
  mayAnswer,
  read,
} from './partFlow.ts';
import type { Part } from './partRules.ts';

/** One part's saves, over an event that answers as its state has it. One press sends one request. */
export function usePart({
  part,
  server,
  start,
  onRefused,
  onLatest,
}: {
  part: Part | 'replyBy';
  server: Server;
  start?: Partial<Flow> | undefined;
  onRefused: (refusal: Refusal) => void;
  onLatest: (latest: Exclude<Latest, 'notRead'>) => void;
}) {
  const [flow, setFlow] = useState<Flow>({ ...FRESH, ...start });
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);

  const later = (then: () => void) => {
    waiting.current = setTimeout(() => {
      waiting.current = undefined;
      then();
    }, ANSWERS_IN);
  };
  const stop = () => {
    clearTimeout(waiting.current);
    waiting.current = undefined;
  };

  return {
    flow,
    send: (onSaved: () => void) => {
      if (waiting.current !== undefined) return;
      setFlow({ ...FRESH, waits: 'save' });
      later(() => {
        const next = server.saves[0] ?? 'saved';
        const answer = mayAnswer(part, next) ? (server.saves.shift() ?? 'saved') : 'saved';
        if (answer === 'saved') {
          onSaved();
          return;
        }
        onRefused(answer);
        setFlow((now) => answered(now, answer));
      });
    },
    readLatest: () => {
      if (waiting.current !== undefined) return;
      setFlow((now) => ({ ...now, waits: 'latest', notRead: false }));
      later(() => {
        const latest = server.reads.shift() ?? 'moved';
        setFlow((now) => read(now, latest));
        if (latest !== 'notRead') onLatest(latest);
      });
    },
    /** Leaving does not wait for a version that would only be thrown away. */
    stopReading: () => {
      stop();
      setFlow((now) => ({ ...now, waits: null }));
    },
  };
}
