import { ApiError, ApiUnreachableError, type GuestMessageDetails } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { afterRefusal, overAfter, readAsStopped } from './notCancelled.ts';

const problem = (status: number, state?: 'sent' | 'cancelled') =>
  new ApiError({ type: 'about:blank', title: '', status, ...(state == null ? {} : { state }) });
const read = (state: string) => ({ id: 'm_1', state }) as unknown as GuestMessageDetails;

describe('a Cancel in the ten seconds that did not stop the message (sc-134174)', () => {
  it('says to check the connection when it does not reach Soirely, Cancel still there to press', () => {
    expect(afterRefusal(null, 'm_1', new ApiUnreachableError(), false)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'offline', tries: 1 },
    });
  });

  it('counts each failed Cancel, so the same words are said again', () => {
    const first = { id: 'm_1', line: 'offline' as const, tries: 1 };

    expect(afterRefusal(first, 'm_1', new ApiUnreachableError(), false)).toEqual({
      stopped: false,
      missed: { ...first, tries: 2 },
    });
  });

  it('says it went when Soirely answers that it has gone', () => {
    expect(afterRefusal(null, 'm_1', problem(409, 'sent'), false)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
  });

  it('says try again in a moment for any other refusal', () => {
    expect(afterRefusal(null, 'm_1', problem(500), false)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'retry', tries: 1 },
    });
  });

  it('ends as a Cancel that worked when an earlier one had stopped it after all', () => {
    expect(afterRefusal(null, 'm_1', problem(404), false)).toEqual({ stopped: true });
    expect(afterRefusal(null, 'm_1', problem(409, 'cancelled'), false)).toEqual({ stopped: true });
  });

  it('says it went, never to check the connection, when its wait ends once the countdown has run out (sc-151896)', () => {
    expect(afterRefusal(null, 'm_1', new ApiUnreachableError(), true)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
    expect(afterRefusal(null, 'm_1', problem(500), true)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'went', tries: 1 },
    });
  });

  it('keeps the connection line, Cancel still there to press, when its wait ends with seconds left (sc-151896)', () => {
    expect(afterRefusal(null, 'm_1', new ApiUnreachableError(), false)).toEqual({
      stopped: false,
      missed: { id: 'm_1', line: 'offline', tries: 1 },
    });
  });

  it('turns the line into It went when the countdown reaches 0, and leaves another message’s alone', () => {
    const missed = { id: 'm_1', line: 'offline' as const, tries: 1 };

    expect(overAfter(missed, 'm_1')).toEqual({ ...missed, line: 'went' });
    expect(overAfter(missed, 'm_2')).toBe(missed);
  });

  it('reads a message as stopped after all when Soirely has it Scheduled again or no longer has it', () => {
    expect(readAsStopped(read('scheduled'))).toBe(true);
    expect(readAsStopped(read('cancelled'))).toBe(true);
    expect(readAsStopped(problem(404))).toBe(true);
    expect(readAsStopped(read('sent'))).toBe(false);
    expect(readAsStopped(read('countdown'))).toBe(false);
    expect(readAsStopped(new ApiUnreachableError())).toBe(false);
  });
});
