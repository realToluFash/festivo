import { describe, expect, it } from 'vitest';

import { cancelRefusal } from './cancelRefusal.ts';
import { ApiError, ApiUnreachableError } from './problem.ts';

const problem = (status: number, state?: 'sent' | 'cancelled') =>
  new ApiError({ type: 'about:blank', title: '', status, ...(state == null ? {} : { state }) });

describe('a Cancel in the ten seconds that was not answered yes (sc-134174)', () => {
  it('is the connection when Soirely could not be reached', () => {
    expect(cancelRefusal(new ApiUnreachableError())).toBe('offline');
  });

  it('went when Soirely answers that the message has gone', () => {
    expect(cancelRefusal(problem(409, 'sent'))).toBe('went');
    expect(cancelRefusal(problem(409))).toBe('went');
  });

  it('is stopped after all when an earlier Cancel reached Soirely and its answer was lost', () => {
    expect(cancelRefusal(problem(404))).toBe('cancelled');
    expect(cancelRefusal(problem(409, 'cancelled'))).toBe('cancelled');
  });

  it('is try again for any other refusal', () => {
    expect(cancelRefusal(problem(500))).toBe('retry');
    expect(cancelRefusal(problem(403))).toBe('retry');
    expect(cancelRefusal(new Error('Unexpected reply'))).toBe('retry');
  });
});
