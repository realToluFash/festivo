import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const part = (file: string, name: string) => {
  const whole = source(file);
  const start = whole.indexOf(`function ${name}(`);

  return whole.slice(start, whole.indexOf('\n}\n', start));
};

describe('the calendar has the whole window to fit in (sc-221460)', () => {
  it('opens over the Hours sheet, which waits behind it, and not inside its form', () => {
    expect(source('StaffHoursScreen.tsx')).toMatch(/<Sheet\s[^<]*over=\{[^<]*<PickerLayer/u);
    expect(part('StaffHoursScreen.tsx', 'CorrectForm')).not.toContain('<PickerLayer');
    expect(part('Sheet.tsx', 'SheetFrame')).toMatch(
      /accessibilityElementsHidden=\{covered\}[\s\S]+<\/Animated\.View>\s+<\/View>\s+\{over\}\s+<\/View>\s+<\/Modal>/u,
    );
  });

  it('opens over an enquiry’s whole frame, and not inside the consultation’s scrolling form', () => {
    const enquiry = source('EnquiryScreen.tsx');

    expect(source('EnquiryConsultations.tsx')).not.toContain('<PickerLayer');
    expect(enquiry).toMatch(/\{layout === 'phone' && picker\}\s+<\/OverPhoneFrame>/u);
    expect(enquiry).toMatch(
      /layout !== 'phone' && picker !== false && <OverFrame>\{picker\}<\/OverFrame>/u,
    );
  });
});

describe('a calendar whose form a link closed (sc-221460)', () => {
  it.each([
    ['StaffHoursScreen.tsx', /setOpen\(\{ key:/gu, 1],
    ['EnquiryScreen.tsx', /setBooking\(\{ change/gu, 2],
  ] as const)('is not there when the form opens again: %s', (file, opens, times) => {
    const screen = source(file);

    expect(screen.match(opens)).toHaveLength(times);
    expect(
      screen.match(/setPicking\(null\);\s+(?:setOpen\(\{ key:|setBooking\(\{ change)/gu),
    ).toHaveLength(times);
  });
});

describe('the words over and under the calendar (sc-221460)', () => {
  it.each([
    ['NewEvent.tsx', 2],
    ['EventPartEdits.tsx', 2],
  ])('are the city’s time over a date of %s, and the clock’s title as it was', (file, titles) => {
    const form = source(file);

    expect(form.match(/\.\.\.titleOver\(mode, t\('eventForm\.(?:starts|ends)'\)\)/gu)).toHaveLength(
      titles,
    );
    expect(form).toMatch(
      /mode === 'date' \? overDate\(none\) : \{ title: t\('eventForm\.timesIn'/u,
    );
  });

  it.each(['MakeDoorCode.tsx', 'EventsSearch.tsx'])(
    'are the field’s own where it leaves out the year: %s',
    (file) => {
      expect(source(file)).toMatch(/year=\{false\}/u);
      expect(source(file)).toContain('written: (day) => formatWallDay(day, locale),');
    },
  );
});

it('holds the page’s swipe back through its frame, which gives back its own setting', () => {
  expect(source('AppFrame.tsx')).toContain(
    'followSwipeBack((held) => navigation.setOptions({ gestureEnabled: stackSwipe && !held }))',
  );
});
