import { describe, expect, it, vi } from 'vitest';

import {
  type EnterpriseAsk,
  type EnterpriseAskAnswer,
  enterpriseAskPress,
  lockStepOf,
} from './enterpriseAsk.ts';

describe('lockStepOf (sc-72241)', () => {
  it('gives an owner Contact on the web and the line in the app', () => {
    expect(lockStepOf({ billing: true, manages: true }, 'web')).toBe('contact');
    expect(lockStepOf({ billing: true, manages: true }, 'app')).toBe('appLine');
  });

  it('gives an admin Ask an owner on both clients, and a member nothing', () => {
    expect(lockStepOf({ billing: false, manages: true }, 'web')).toBe('ask');
    expect(lockStepOf({ billing: false, manages: true }, 'app')).toBe('ask');
    expect(lockStepOf({ billing: false, manages: false }, 'app')).toBeNull();
  });
});

describe('enterpriseAskPress (sc-72241)', () => {
  function pressing(...answers: (() => Promise<EnterpriseAskAnswer>)[]) {
    const shown: EnterpriseAsk[] = [];
    const send = vi.fn(() =>
      (answers.shift() ?? (() => new Promise<EnterpriseAskAnswer>(() => undefined)))(),
    );
    const press = enterpriseAskPress((ask) => shown.push(ask));

    return {
      shown,
      send,
      press: async () => {
        press('org_1', 'audit_log', send);
        await Promise.resolve();
        await Promise.resolve();
      },
    };
  }

  it('says sent with the owners it went to, and sends nothing on a second press', async () => {
    const ask = pressing(() => Promise.resolve({ sent: true, owners: 2 }));

    await ask.press();
    await ask.press();

    expect(ask.send).toHaveBeenCalledTimes(1);
    expect(ask.send).toHaveBeenCalledWith('org_1', 'audit_log');
    expect(ask.shown).toEqual([{ now: 'sending' }, { now: 'sent', owners: 2 }]);
  });

  it('says asked when the owners were asked in the last 24 hours', async () => {
    const ask = pressing(() => Promise.resolve({ sent: false, owners: 1 }));

    await ask.press();

    expect(ask.shown.at(-1)).toEqual({ now: 'asked', owners: 1 });
  });

  it('leaves the button after a failure or nobody to email, so it can be pressed again', async () => {
    const ask = pressing(
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve({ sent: false, owners: 0 }),
      () => Promise.resolve({ sent: true, owners: 1 }),
    );

    await ask.press();
    expect(ask.shown.at(-1)).toEqual({ now: 'notSent' });
    await ask.press();
    expect(ask.shown.at(-1)).toEqual({ now: 'notSent' });
    await ask.press();
    expect(ask.shown.at(-1)).toEqual({ now: 'sent', owners: 1 });
  });

  it('sends nothing while a send is under way', async () => {
    const ask = pressing();

    await ask.press();
    await ask.press();

    expect(ask.send).toHaveBeenCalledTimes(1);
  });
});
