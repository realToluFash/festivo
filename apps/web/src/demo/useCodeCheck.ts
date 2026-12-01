import { useState } from 'react';

import { SAMPLE, TRIES, codeLine } from './rules.ts';

export type DeadCode = 'expired' | 'exhausted';

export const DEAD_TITLE: Record<DeadCode, string> = {
  expired: 'That code has expired',
  exhausted: 'Too many wrong tries',
};

export const EXHAUSTED = 'That code no longer works. Send a new one to carry on.';

const WRONG_CODE = '482193';

/** sc-62's code step, written once: the opening's seed, the wrong tries against TRIES, and the code that died. */
export function useCodeCheck(
  opening: string,
  { from, wrong, limited = true }: { from: string; wrong: string; limited?: boolean },
) {
  const seed =
    { wrong: WRONG_CODE, short: WRONG_CODE.slice(0, 4), right: SAMPLE.code }[opening] ?? '';
  const [code, setCode] = useState(seed);
  const [line, setLine] = useState<string | null>(
    opening === 'wrong' ? wrong : opening === 'short' ? codeLine(seed, from) : null,
  );
  const [dead, setDead] = useState<DeadCode | null>(
    opening === 'expired' || opening === 'exhausted' ? opening : null,
  );
  const [wrongs, setWrongs] = useState(opening === 'wrong' ? 1 : 0);

  return {
    code,
    line,
    dead,
    type(typed: string): void {
      if (typed === code) return;

      setCode(typed);
      if (line === wrong) setLine(null);
    },
    fill(pasted: string): void {
      setCode(pasted);
      setLine(null);
    },
    refused(): boolean {
      const refusal = codeLine(code, from);
      setLine(refusal);

      return refusal != null;
    },
    right: (): boolean => code === SAMPLE.code,
    wrongTry(): boolean {
      if (limited && wrongs + 1 >= TRIES) {
        setDead('exhausted');
        return false;
      }

      setWrongs(wrongs + 1);
      setLine(wrong);
      return true;
    },
    expire: (): void => setDead('expired'),
    renew(): void {
      setDead(null);
      setCode('');
      setLine(null);
      setWrongs(0);
    },
  };
}
