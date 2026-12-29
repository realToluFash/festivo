import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { messageWire } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { SORTED } from './guestListSample.ts';
import { longListAt } from './longList.ts';
import { story as onPage, speechIn as pageSpeechIn } from '../guestPage/guestPageWords.ts';
import { shownSample } from '../overviewStages/overviewStagesSample.ts';
import { begunAt, relisted } from '../overviewStages/overviewStagesVisit.ts';
import { NOT_REPLIED, factsOf, flowIn } from '../writeToGuests/writeForEvent.ts';
import { cityTimeLine, laterDate, noticeWords } from '../writeToGuests/writeLines.ts';
import { paragraphsFor } from '../writeToGuests/writePreviewed.ts';
import { speechIn } from '../writeToGuests/writeWords.ts';

const THE_WEDDINGS = /Adaeze|\bTunde\b|Ashcombe|Wrenfield/u;
const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
const STAGES = ['draft', 'planning', 'day'] as const;

describe('the list of 1,000 is a wedding of its own (sc-190518)', () => {
  it.each(STAGES)(
    'has its own name, hosts and venue in its frame and at Make live: %s',
    (stage) => {
      for (const member of ['manager', 'viewer', 'noMessages'] as const) {
        const { told } = longListAt(stage, member);
        expect(JSON.stringify([told.event, shownSample(told)])).not.toMatch(THE_WEDDINGS);
        expect(told.event.name).toBe('Tola & Seun’s wedding');
        expect(told.event.venue?.name).toBe('Larkspur Hall');
      }
    },
  );

  it.each(LANGUAGES)('is the event its guests are written to about: %s', (language) => {
    const seen = longListAt('planning', 'manager');
    const { id, name } = seen.told.event;
    const flow = flowIn(relisted(begunAt(seen), id, SORTED), id, NOT_REPLIED);
    const [first] = flow.people;
    if (first == null) throw new Error('the long list has nobody on it');
    const facts = factsOf(seen.told, flow.people);
    const speech = speechIn(language, facts);
    const person = { ...first, language };
    const wire = messageWire(
      (['event', 'hosts', 'date', 'greeting'] as const).map((token) => ({ kind: 'token', token })),
    );
    const preview = paragraphsFor(person, wire, facts)
      .flat()
      .map((run) => run.text)
      .join('');
    const said = [
      onPage(pageSpeechIn(language).t, 'newLink', { event: name }),
      ...Object.values(noticeWords(speech, first.name, 'Ire Events')),
      preview,
      laterDate(speech, facts.startsAt),
      cityTimeLine(speech),
    ].join(' ');

    expect(preview).toContain(name);
    expect(said).not.toMatch(THE_WEDDINGS);
  });

  it('leaves no word of the other wedding in the three demos, but for two guests who share a name', () => {
    const left = ['guestList', 'guestPage', 'addingGuests'].flatMap((folder) => {
      const at = join(import.meta.dirname, '..', folder);

      return readdirSync(at)
        .filter((file) => !file.includes('.test.'))
        .filter((file) => THE_WEDDINGS.test(readFileSync(join(at, file), 'utf8')));
    });

    expect(left).toEqual(['guestListSample.ts']);
    expect(SORTED.filter((guest) => /Adaeze|Ashcombe/u.test(guest.name))).toEqual([]);
  });
});
