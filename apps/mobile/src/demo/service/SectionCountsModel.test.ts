import { describe, expect, it } from 'vitest';

import { type Section, sectionOrder } from './HowItsGoingModel.ts';
import { countsQueue, countsSummary, hasDue } from './SectionCountsModel.ts';

const COURSES = ['Mains', 'Dessert'] as const;
const named = (course: (typeof COURSES)[number], id: Section['id']) =>
  countsSummary(course).sections.find((x) => x.id === id);

describe('Sections’ counts when nobody is due (sc-223966)', () => {
  it('adds each course up, in the order the API sends the sections', () => {
    for (const course of COURSES) {
      const s = countsSummary(course);
      const c = s.course;
      expect(c.onTray + c.kitchen + c.toServe + c.served).toBe(c.due);
      expect(s.sections.reduce((n, x) => n + x.due, 0)).toBe(c.due);
      expect([...s.sections].sort(sectionOrder)).toEqual(s.sections);
    }
  });

  it('keeps the counts at 0 of 8 and at 8 of 8, and drops them once nobody there is due', () => {
    expect(named('Mains', 'A')).toMatchObject({ served: 8, due: 8, leftEach: 0 });
    expect(named('Mains', 'D')).toMatchObject({ served: 0, due: 8 });
    const shown = (course: (typeof COURSES)[number]) =>
      countsSummary(course)
        .sections.filter(hasDue)
        .map((x) => x.id);
    expect(shown('Mains')).toEqual(['C', 'B', 'D', 'A']);
    expect(shown('Dessert')).toEqual(['B', 'D']);
  });

  it('has the queues say what the card says', () => {
    for (const course of COURSES) {
      const q = countsQueue(course);
      for (const sec of countsSummary(course).sections) {
        const places = q.queues[sec.id].map((name) => q.places[name]);
        expect(places.reduce((n, p) => n + (p?.total ?? 0), 0)).toBe(sec.due);
        expect(places.reduce((n, p) => n + (p?.served ?? 0), 0)).toBe(sec.served);
      }
    }
  });

  it('keeps the section shown and its order when the room moves to Dessert', () => {
    const before = { ...countsQueue('Mains'), selected: 'E' as const };
    const after = countsQueue('Dessert', before);
    expect(after.selected).toBe('E');
    expect(after.queues).toEqual(before.queues);
  });
});
