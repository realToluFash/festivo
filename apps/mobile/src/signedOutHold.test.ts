import { describe, expect, it } from 'vitest';

import { signedOutHold } from './signedOutHold.ts';

function counting() {
  const redirects: string[] = [];
  const hold = signedOutHold(() => redirects.push('/sign-in?signedOut=1'));

  return { hold, redirects };
}

describe('the signed-out redirect at launch', () => {
  it('records a sign-out during the hold, and does not redirect', async () => {
    const { hold, redirects } = counting();

    const answer = await hold.during(async () => {
      hold.onSignedOut();
      throw new Error('401');
    });

    expect(answer).toMatchObject({ ended: true });
    expect('error' in answer).toBe(true);
    expect(redirects).toEqual([]);
  });

  it('redirects a sign-out once the hold is over', async () => {
    const { hold, redirects } = counting();

    await hold.during(async () => 'signed in');
    hold.onSignedOut();

    expect(redirects).toEqual(['/sign-in?signedOut=1']);
  });

  it('is released when the work rejects', async () => {
    const { hold, redirects } = counting();

    await hold.during(async () => {
      throw new Error('unreachable');
    });
    hold.onSignedOut();

    expect(redirects).toEqual(['/sign-in?signedOut=1']);
  });

  it('reports no ended session when none was found', async () => {
    const { hold } = counting();

    await expect(hold.during(async () => 'signed in')).resolves.toEqual({
      value: 'signed in',
      ended: false,
    });
  });

  it('gives launch a session ended before it asked, with its reason (sc-151702)', async () => {
    const reasons: unknown[] = [];
    const hold = signedOutHold((why) => reasons.push(why));
    const why = { type: 'https://soirely.com/errors/session_timed_out', title: 'No.', status: 401 };

    hold.onSignedOut(why);
    const answer = await hold.during(async () => {
      throw new Error('401');
    });

    expect(answer).toMatchObject({ ended: true, why });
    expect(reasons).toEqual([why]);
  });

  it('gives launch that early end once, and nothing after launch', async () => {
    const { hold } = counting();

    hold.onSignedOut();
    await hold.during(async () => 'launch');
    hold.onSignedOut();

    await expect(hold.during(async () => 'later')).resolves.toEqual({
      value: 'later',
      ended: false,
    });
  });

  it('does not keep an end once the navigator is up, when launch never asked (sc-151702)', async () => {
    const { hold, redirects } = counting();

    hold.ready();
    hold.onSignedOut();

    expect(redirects).toEqual(['/sign-in?signedOut=1']);
    await expect(hold.during(async () => 'later')).resolves.toEqual({
      value: 'later',
      ended: false,
    });
  });

  it('gives a later launch the early end when only the navigator came between', async () => {
    const { hold } = counting();

    hold.onSignedOut();
    hold.ready();

    await expect(hold.during(async () => 'launch')).resolves.toMatchObject({ ended: true });
  });

  it('drops an early end once someone signs in, or a later end redirects', async () => {
    const signedIn = counting();
    signedIn.hold.onSignedOut();
    signedIn.hold.onSignedIn();

    const endedAgain = counting();
    endedAgain.hold.onSignedOut();
    endedAgain.hold.ready();
    endedAgain.hold.onSignedOut();

    for (const { hold } of [signedIn, endedAgain]) {
      await expect(hold.during(async () => 'later')).resolves.toEqual({
        value: 'later',
        ended: false,
      });
    }
  });

  it('keeps the API’s reason, at launch and after it (sc-69)', async () => {
    const reasons: unknown[] = [];
    const hold = signedOutHold((why) => reasons.push(why));
    const why = { type: 'https://soirely.com/errors/session_timed_out', title: 'No.', status: 401 };

    const answer = await hold.during(async () => {
      hold.onSignedOut(why);
      throw new Error('401');
    });
    hold.onSignedOut(why);

    expect(answer).toMatchObject({ ended: true, why });
    expect(reasons).toEqual([why]);
  });
});
