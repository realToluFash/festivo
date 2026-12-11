import { describe, expect, it } from 'vitest';

import { NAV_AREAS } from '../../../components/eventSideAreas.ts';
import { answerBlocks, areaOf, spokenText } from './assistantAnswer.ts';
import { durationWords, retryAfterMs } from './assistantConversation.ts';

const SCOPE = {
  eventId: 'e1',
  areas: NAV_AREAS.filter((area) => area !== 'budget'),
  origin: 'https://app.soirely.test',
};

describe("the assistant's answers (sc-3982)", () => {
  it('keeps paragraphs and lists, and nothing else formatted', () => {
    expect(
      answerBlocks('Three tables have room:\n- Table 4\n- Table 7\n\n**That** is all.', SCOPE),
    ).toEqual([
      { kind: 'para', parts: [{ kind: 'text', text: 'Three tables have room:' }] },
      {
        kind: 'list',
        items: [[{ kind: 'text', text: 'Table 4' }], [{ kind: 'text', text: 'Table 7' }]],
      },
      { kind: 'para', parts: [{ kind: 'text', text: '**That** is all.' }] },
    ]);
  });

  it('links only to an area of this event that the navigation shows', () => {
    expect(answerBlocks('Add tables in [Seating](/app/events/e1/seating).', SCOPE)).toEqual([
      {
        kind: 'para',
        parts: [
          { kind: 'text', text: 'Add tables in ' },
          { kind: 'area', area: 'seating', text: 'Seating' },
          { kind: 'text', text: '.' },
        ],
      },
    ]);
    expect(areaOf('https://app.soirely.test/app/events/e1', SCOPE)).toBe('overview');
    expect(areaOf('/app/events/e1/budget', SCOPE)).toBeNull();
    expect(areaOf('/app/events/e2/seating', SCOPE)).toBeNull();
    expect(areaOf('https://example.com/app/events/e1/seating', SCOPE)).toBeNull();
    expect(areaOf('javascript:alert(1)', SCOPE)).toBeNull();
  });

  it('shows a link elsewhere as its words, an image as its alt text, and HTML as written', () => {
    const [block] = answerBlocks(
      'See [a link](https://example.com) and ![a picture](https://example.com/p.png) and <b>bold</b>',
      SCOPE,
    );

    expect(block).toEqual({
      kind: 'para',
      parts: [{ kind: 'text', text: 'See a link and a picture and <b>bold</b>' }],
    });
  });

  it('reads a guest reference as its name, or as a guest the person cannot see', () => {
    const blocks = answerBlocks('g7 and g12 have a nut allergy; egg7 is not a guest.', SCOPE);

    expect(blocks[0]).toEqual({
      kind: 'para',
      parts: [
        { kind: 'guest', ref: 'g7' },
        { kind: 'text', text: ' and ' },
        { kind: 'guest', ref: 'g12' },
        { kind: 'text', text: ' have a nut allergy; egg7 is not a guest.' },
      ],
    });
    expect(spokenText(blocks, { g7: 'Lucas Moreau' }, 'a guest you can’t see')).toBe(
      'Lucas Moreau and a guest you can’t see have a nut allergy; egg7 is not a guest.',
    );
  });

  it('writes Working’s duration in the locale’s own short unit', () => {
    expect(durationWords(4, 'en-GB')).toBe('4 secs');
    expect(durationWords(4.9, 'fr')).toMatch(/^4\s?s$/u);
    expect(durationWords(4, 'en-GB')).not.toBe('4s');
  });

  it('reads Retry-After as seconds or as a date', () => {
    expect(retryAfterMs('6')).toBe(6000);
    expect(retryAfterMs(null)).toBe(0);
    expect(retryAfterMs(new Date(10_000).toUTCString(), 4000)).toBe(6000);
  });
});
