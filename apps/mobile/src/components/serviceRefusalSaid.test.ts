import { ApiError, refusalSaid } from '@soirely/api-client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const tab = readFileSync(join('src', 'components', 'ServiceTab.tsx'), 'utf8');

const ended = {
  type: 'https://soirely.com/errors/service_ended',
  title: 'Conflict',
  status: 409,
  detail: 'Service has ended. Nothing more fires.',
};

describe('a refused fire is read out in the server’s words (sc-4009)', () => {
  it('says every refusal the Service tab catches through refusalSaid', () => {
    const caught = tab.match(
      /catch \(error\) \{\s+said\(refusalSaid\(error, t\('service\.run\.failed'\)\)\);/gu,
    );

    expect(tab.match(/catch \(error\)/gu)?.length).toBeGreaterThan(0);
    expect(caught?.length).toBe(tab.match(/catch \(error\)/gu)?.length);
  });

  it('reads the fire’s refusal in its own words, and the tab’s own when the server failed', () => {
    const refused = new ApiError(ended, new Response(JSON.stringify(ended), { status: 409 }));
    const failed = new ApiError(
      { ...ended, status: 500, detail: 'Internal error.' },
      new Response('{}', { status: 500 }),
    );

    expect(refusalSaid(refused, 'Service could not be loaded.')).toBe(
      'Service has ended. Nothing more fires.',
    );
    expect(refusalSaid(failed, 'Service could not be loaded.')).toBe(
      'Service could not be loaded.',
    );
  });
});
