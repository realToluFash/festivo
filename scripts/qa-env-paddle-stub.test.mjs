import { describe, expect, it } from 'vitest';

import { parsePaddleStub } from './qa-env.mjs';

describe('the Paddle stub for a plan purchase', () => {
  it('buys no plan unless it is started with an organisation', () => {
    expect(parsePaddleStub([])).toBeNull();
  });

  it('takes the organisation, plan and interval it is started with', () => {
    expect(parsePaddleStub(['ORG=Acme', 'PLAN=solo', 'INTERVAL=year'])).toMatchObject({
      organisation: 'Acme',
      plan: 'solo',
      interval: 'year',
    });
  });
});
