import { describe, expect, it } from 'vitest';

import {
  AD,
  ALLOWANCE,
  ADA_ANSWER,
  ADA_NOTES,
  ASSIST_PAGES,
  ASSIST_STATES,
  type DraftNote,
  type Values,
  assistFor,
  charged,
  costLine,
  delivered,
  drafting,
  accepted,
  edited,
  movedFields,
  noteDate,
  notesSent,
  openingOf,
  proposalsFrom,
  quoteFound,
  sourceLine,
  spent,
  stillProposed,
  stripped,
  valuesOf,
} from './assistantDraft.ts';
import { fillingOf } from './enquiryToEvent.ts';
import { CURRENCY_CHOICES } from './events.ts';

const OFFERED = CURRENCY_CHOICES.map(([code]) => code);
const ADA: Values = valuesOf(fillingOf('currency-from-budget', OFFERED).typed);
const NOTE: DraftNote = {
  id: 'n1',
  author: 'Kemi Ojo',
  at: '2026-11-17T08:20:00Z',
  text: 'Ada rang: they’ve moved it to the 19th.\nCall her on +44 20 7946 0958 or ada@example.com.',
};

describe('the notes the assistant reads (sc-31233)', () => {
  it('sends whole notes, newest first, and stops at the first that passes 24,000', () => {
    const { sent, unread } = notesSent(ADA_NOTES);

    expect(sent.map((one) => one.id)).toEqual(['a7', 'a6', 'a5', 'a4', 'a3']);
    expect(unread).toBe(2);
  });

  it('sends every note under the cap, and none when the newest alone passes it', () => {
    expect(notesSent([NOTE], 1_000).unread).toBe(0);
    expect(notesSent([NOTE], 10)).toEqual({ sent: [], unread: 1 });
  });

  it('sends notes totalling exactly 24,000, and stops at one character more', () => {
    const note = (id: string, length: number): DraftNote => ({
      ...NOTE,
      id,
      text: 'x'.repeat(length),
    });

    expect(notesSent([note('n1', 12_000), note('n2', 12_000)]).unread).toBe(0);
    expect(notesSent([note('n1', 12_000), note('n2', 12_001)]).unread).toBe(1);
  });

  it('never sends a phone number or an email address', () => {
    expect(stripped(NOTE.text)).not.toMatch(/7946|example\.com/);
  });
});

describe('what Soirely keeps of the answer', () => {
  it('keeps Ada’s six changes, and drops the type the form already has', () => {
    const kept = proposalsFrom(ADA_ANSWER, notesSent(ADA_NOTES).sent, ADA);

    expect(kept.map((one) => one.field)).toEqual([
      'name',
      'host',
      'start',
      'end',
      'venueName',
      'timeZone',
    ]);
    expect(kept.find((one) => one.field === 'start')?.value).toEqual({
      date: '2027-06-19',
      time: '14:00',
    });
  });

  it('drops a quote no sent note holds, one over 200 characters, and an unread note’s', () => {
    const sent = notesSent(ADA_NOTES).sent;
    const answer = (quote: string, noteId: string) => ({
      proposals: [{ field: 'venueName' as const, value: 'The Orangery', quote, noteId }],
      settle: [],
    });

    expect(proposalsFrom(answer('The Orangery is booked', 'a5'), sent, ADA)).toEqual([]);
    expect(proposalsFrom(answer('x'.repeat(201), 'a5'), sent, ADA)).toEqual([]);
    expect(proposalsFrom(answer('First call.', 'a1'), sent, ADA)).toEqual([]);
  });

  it('drops a zone or a type off the list, a day that does not exist, and an end before its start', () => {
    const one = (field: 'timeZone' | 'type' | 'start' | 'end', value: unknown) => ({
      proposals: [{ field, value: value as string, quote: null, noteId: null }],
      settle: [],
    });

    expect(proposalsFrom(one('timeZone', 'Mars/Olympus'), [], ADA)).toEqual([]);
    expect(proposalsFrom(one('type', 'rave'), [], ADA)).toEqual([]);
    expect(proposalsFrom(one('start', { date: '2027-02-30', time: '' }), [], ADA)).toEqual([]);
    expect(proposalsFrom(one('end', { date: '2027-06-01', time: '' }), [], ADA)).toEqual([]);
  });

  it('cuts a long name, venue or host at a whole grapheme cluster', () => {
    const cut = (field: 'name' | 'venueName' | 'host', value: string) =>
      proposalsFrom(
        { proposals: [{ field, value, quote: null, noteId: null }], settle: [] },
        [],
        ADA,
      )[0]?.value;
    const family = '👩‍👩‍👧';
    const accented = 'e\u0301';

    expect(cut('name', `${'a'.repeat(119)}${family}b`)).toBe(`${'a'.repeat(119)}${family}`);
    expect(cut('venueName', `${'a'.repeat(119)}${accented}z`)).toBe(
      `${'a'.repeat(119)}${accented}`,
    );
    expect(cut('host', `${'a'.repeat(59)}🇳🇬b`)).toBe(`${'a'.repeat(59)}🇳🇬`);
  });

  it('finds a quote word for word across line breaks', () => {
    expect(quoteFound('moved it to the 19th. Call her', NOTE.text)).toBe(true);
    expect(quoteFound('moved it to the 20th', NOTE.text)).toBe(false);
  });
});

describe('the form at each state', () => {
  it('follows the latest note, quotes it and says how many', () => {
    const { assist, values } = openingOf('proposed', ADA, 'Ada Okafor');

    expect(values.start).toEqual({ date: '2027-06-19', time: '14:00' });
    expect(assist.said).toBe('6 fields proposed.');
    expect(assist.unread).toBe(2);
    expect(sourceLine(assist.proposals.start?.source ?? 'enquiry', 'en-US')).toBe(
      'From the note written yesterday: “they’ve moved it to the 19th, same venue. Ceremony at 14:00 in the garden”',
    );
    expect(sourceLine(assist.proposals.timeZone?.source ?? 'enquiry', 'en-US')).toBe(
      'From the enquiry',
    );
  });

  it('puts a dismissed field back to sc-31232’s value and leaves three to decide', () => {
    const { assist, values, asking } = openingOf('accepted-dismissed', ADA, 'Ada Okafor');

    expect(values.start).toEqual({ date: '2027-06-12', time: '' });
    expect(assist.marks).toMatchObject({
      venueName: 'accepted',
      start: 'dismissed',
      host: 'edited',
    });
    expect(stillProposed(assist)).toEqual(['name', 'end', 'timeZone']);
    expect(asking).toBe(false);
    expect(openingOf('confirm', ADA, 'Ada Okafor').asking).toBe(true);
  });

  it('counts Ends as changed when moving Starts moves it, and leaves it when it stays', () => {
    const moved = { ...ADA, start: { date: '2027-06-20', time: '14:00' } };

    expect(movedFields(ADA, { ...moved, end: { date: '2027-06-20', time: '23:00' } })).toEqual([
      'start',
      'end',
    ]);
    expect(movedFields(ADA, { ...moved, end: ADA.end })).toEqual(['start']);
  });

  it('keeps what the person accepted or changed when it drafts again', () => {
    const first = delivered(drafting(assistFor(ADA), 'Ada Okafor'), ADA, ADA_ANSWER, ADA_NOTES);
    const kept = edited(accepted(first.assist, 'venueName'), 'name');
    const mine = { ...first.values, name: 'Okafor wedding' };
    const again = delivered(drafting(kept, 'Ada Okafor'), mine, ADA_ANSWER, ADA_NOTES);

    expect(again.values.name).toBe('Okafor wedding');
    expect(again.assist.marks.name).toBe('edited');
    expect(again.assist.marks.venueName).toBe('accepted');
    expect(again.assist.drafts).toBe(2);
  });

  it('keeps a value typed while the draft is out', () => {
    const out = edited(drafting(assistFor(ADA), 'Ada Okafor'), 'venueName');
    const mine = { ...ADA, venueName: 'Palácio de Seteais' };
    const done = delivered(out, mine, ADA_ANSWER, ADA_NOTES);

    expect(done.values.venueName).toBe('Palácio de Seteais');
    expect(done.assist.marks.venueName).toBe('edited');
  });

  it('proposes from the enquiry alone when it has no notes, and says nothing when nothing changes', () => {
    const lucia = valuesOf(fillingOf('lead-none', OFFERED).typed);
    const bisi = valuesOf(fillingOf('filled', OFFERED).typed);
    const none = openingOf('no-notes', lucia, 'Lucía Fernández').assist;

    expect(none.said).toBe('1 field proposed.');
    expect(none.proposals.timeZone?.source).toBe('enquiry');
    expect(none.unread).toBe(0);
    expect(openingOf('nothing', bisi, 'Bisi Adebayo').assist.said).toBe(AD.nothing);
  });

  it('keeps sc-31232’s values when the draft fails, and loses the button when switched off', () => {
    const failed = openingOf('failed', ADA, 'Ada Okafor');

    expect(failed.values).toEqual(ADA);
    expect(failed.assist.phase).toBe('failed');
    expect(openingOf('failed-off', ADA, 'Ada Okafor').assist.phase).toBe('off');
  });
});

describe('words', () => {
  it('says one and many apart', () => {
    expect(AD.fieldsProposed(1)).toBe('1 field proposed.');
    expect(AD.notesRead(1, 1)).toBe(
      'The assistant read the newest note. 1 older note wasn’t read.',
    );
    expect(AD.notesRead(5, 2)).toBe(
      'The assistant read the 5 newest notes. 2 older notes weren’t read.',
    );
    expect(AD.askTitle(1)).toBe('1 field is still a proposal.');
    expect(AD.check(3)).toBe('Check them');
  });

  it('writes a note’s date as the enquiry’s Notes does, inside a sentence', () => {
    expect(noteDate('2026-11-17T08:20:00Z', 'en-US')).toBe('yesterday');
    expect(noteDate('2026-11-12T10:30:00Z', 'en-US')).toBe('6 days ago');
  });

  it('links every state from the demo’s home, each once', () => {
    const links = ASSIST_PAGES.flatMap((page) => page.states.map((one) => one.to));

    expect(new Set(links).size).toBe(links.length);
    for (const one of ASSIST_STATES)
      expect(links).toContain(`/demo/events/new?from=enquiry&state=${one}`);
  });
});

describe('what a draft will take, before it is pressed (sc-31233, sc-3989)', () => {
  it('counts the included drafts left while there are any, then the credits', () => {
    expect(costLine(ALLOWANCE.included, 'en-US')).toBe('12 of 100 included drafts left this month');
    expect(costLine(ALLOWANCE.credits, 'en-US')).toBe(
      'A draft costs 13 credits · 240 credits left',
    );
    expect(costLine({ total: 100, included: 0, credits: 1240 }, 'en-US')).toBe(
      'A draft costs 13 credits · 1,240 credits left',
    );
  });

  it('takes the singular where its count is one', () => {
    expect(costLine({ total: 1, included: 1, credits: 0 }, 'en-US')).toBe(
      '1 of 1 included draft left this month',
    );
    expect(AD.costs(1, '1', true)).toBe('A draft costs 1 credit · 1 credit left');
  });

  it('says nothing on a plan whose included drafts have no cap', () => {
    expect(costLine(ALLOWANCE.uncapped, 'en-US')).toBeNull();
    expect(charged(ALLOWANCE.uncapped)).toEqual(ALLOWANCE.uncapped);
  });

  it('reads the numbers again after each delivered draft, so Draft again says what is left now', () => {
    const once = delivered(drafting(assistFor(ADA), 'Ada Okafor'), ADA, ADA_ANSWER, ADA_NOTES);

    expect(costLine(once.assist.allowance, 'en-US')).toBe(
      '11 of 100 included drafts left this month',
    );
    const paid = delivered(
      drafting(assistFor(ADA, ALLOWANCE.credits), 'Ada Okafor'),
      ADA,
      { proposals: [], settle: [] },
      ADA_NOTES,
    );
    expect(costLine(paid.assist.allowance, 'en-US')).toBe(
      'A draft costs 13 credits · 227 credits left',
    );
  });

  it('is spent once no included draft is left and the credits do not cover one', () => {
    expect(spent({ total: 100, included: 0, credits: 12 })).toBe(true);
    expect(spent({ total: 100, included: 0, credits: 13 })).toBe(false);
    expect(spent(ALLOWANCE.uncapped)).toBe(false);
  });

  it('opens each line’s state with its numbers', () => {
    expect(openingOf('ready-credits', ADA, 'Ada Okafor').assist.allowance).toEqual(
      ALLOWANCE.credits,
    );
    expect(openingOf('ready-uncapped', ADA, 'Ada Okafor').assist.allowance).toEqual(
      ALLOWANCE.uncapped,
    );
  });
});
