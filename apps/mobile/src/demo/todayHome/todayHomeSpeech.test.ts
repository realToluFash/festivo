import { describe, expect, it } from 'vitest';

import { openEvening, wedding } from './todayHomeSample.ts';
import {
  type Language,
  type StoryKey,
  datesOf,
  dayInTwo,
  hourAt,
  longDay,
  shortDay,
  shortWeekday,
  speechIn,
  whenAt,
} from './todayHomeSpeech.ts';

const LANGUAGES: readonly Language[] = ['en', 'es', 'fr', 'pt'];
const TODAY = '2026-10-24';

const inEach = (say: (speech: ReturnType<typeof speechIn>) => string) =>
  LANGUAGES.map((language) => say(speechIn(language)));

describe('the words Today says (sc-203809)', () => {
  it('counts what is due, for one and for several', () => {
    const counted = (key: StoryKey, count: number) => inEach(({ story }) => story(key, { count }));

    expect(counted('count.overdue', 1)).toEqual([
      '1 overdue',
      '1 atrasada',
      '1 en retard',
      '1 em atraso',
    ]);
    expect(counted('count.overdue', 2)[1]).toBe('2 atrasadas');
    expect(counted('count.soon', 2)[2]).toBe('2 dans les 7 prochains jours');
  });

  it('puts the article an hour of one takes before it', () => {
    const about = (at: string) =>
      inEach((speech) => speech.story('about', hourAt(at, 'Europe/London', speech)));

    expect(about('2026-11-05T20:42:00Z').slice(1)).toEqual([
      'hacia las 20:42',
      'vers 20:42',
      'por volta das 20:42',
    ]);
    expect(about('2026-11-05T01:15:00Z').slice(1)).toEqual([
      'hacia la 01:15',
      'vers 01:15',
      'por volta da 01:15',
    ]);
  });

  it('writes a day as the reader’s language does', () => {
    expect(inEach((speech) => longDay(TODAY, speech))).toEqual([
      'Saturday 24 October',
      'sábado, 24 de octubre',
      'samedi 24 octobre',
      'sábado, 24 de outubro',
    ]);
    expect(inEach((speech) => shortDay('2027-01-09', TODAY, speech))[0]).toBe('Sat 9 Jan 2027');
    expect(inEach((speech) => dayInTwo(TODAY, speech).join(' '))).toEqual([
      'Sat 24 Oct',
      'sáb 24 oct',
      'sam. 24 oct.',
      'sáb 24/10',
    ]);
    expect(inEach((speech) => shortWeekday(TODAY, speech))).toEqual(['Sat', 'sáb', 'sam', 'sáb']);
  });

  it('says the days an event lasts, or its one day', () => {
    const { startsAt, endsAt, zone } = wedding();

    expect(datesOf({ startsAt, endsAt, zone }, TODAY, speechIn('en'))).toBe('Thu 5 to Sat 7 Nov');
    expect(datesOf(openEvening(), TODAY, speechIn('en'))).toBe('Sat 14 Nov');
  });

  it('gives a cue on another day its day', () => {
    const now = new Date('2026-11-05T23:40:00Z');
    const when = (days: number) =>
      whenAt('2026-11-06T00:15:00Z', { zone: 'Europe/London', days, now }, speechIn('en'));

    expect([when(0), when(1), when(3)]).toEqual(['00:15', 'Tomorrow, 00:15', 'Sun 8 Nov, 00:15']);
  });

  it('leaves no value unfilled in what a reader hears', () => {
    const values = {
      event: 'Ireti at 40',
      title: 'Speeches',
      until: 'until 19:00',
      over: '8 min over',
      when: '19:30',
      status: 'On time',
      time: '19:30',
      owner: 'Automatic',
      organisation: 'Ire Events',
    };
    const heard: StoryKey[] = [
      'passedSaid',
      'passedAutomaticSaid',
      'nowUntilSaid',
      'nowOverSaid',
      'nowSaid',
      'nextSaid',
      'nextUnder',
      'whenAndHow',
      'noEventsLine',
    ];

    for (const key of heard)
      for (const line of inEach(({ story }) => story(key, values)))
        expect(line).not.toMatch(/\{\{|todayDemo/);
  });
});
