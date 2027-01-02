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

describe('a refused control shows the server’s words where it was pressed (sc-4009)', () => {
  it('sends every refusal the Service tab catches to the refusal card or, for a cue, the read-out', () => {
    const catches = tab.match(/catch \(error\) \{\s+[^\n]+/gu) ?? [];

    expect(catches.length).toBeGreaterThan(0);
    for (const caught of catches) {
      expect(caught).toMatch(/refuse\(error, |if \(at != null\) refuse\(error, /u);
    }
  });

  it('words the card from the server through refusalSaid, and puts nothing more in the read-out', () => {
    const refuse = tab.slice(tab.indexOf('function refuse('), tab.indexOf('async function send('));

    expect(refuse).toContain("line: refusalSaid(error, t('service.run.failed'))");
    expect(refuse).not.toContain('said(');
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
