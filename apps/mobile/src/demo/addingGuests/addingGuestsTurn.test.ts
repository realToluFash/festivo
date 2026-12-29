import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const FOLDER = join('src', 'demo', 'addingGuests');
const read = (file: string) => readFileSync(join(FOLDER, file), 'utf8');

describe('a tablet turned while guests are being added keeps what is open and typed (sc-201723)', () => {
  const screen = read('AddingGuestsScreen.tsx');
  const drawn = readdirSync(FOLDER).filter((file) => file.endsWith('.tsx'));

  it('lays every sheet beside the list, whose frame changes when the tablet is turned', () => {
    const list = screen.search(/<Guests\b[^]*?\/>\s*<\/GuestSpeech>\s*<\/Behind>/u);
    const sheets = [
      'AddGuestForm',
      'ChoosePeople',
      'Review',
      'NumberSheet',
      'LeaveAsk',
      'PickerStandIn',
    ];

    expect(list).toBeGreaterThan(0);
    for (const sheet of sheets) expect(screen.indexOf(`<${sheet}`), sheet).toBeGreaterThan(list);
  });

  it.each(drawn)('%s draws one tree for every layout', (file) => {
    expect(read(file)).not.toMatch(
      /(?:\bphone|\bbeside|\blandscape|layout [!=]== '\w+') (?:\?\s*\(?|&&\s*\(?)\s*</u,
    );
  });

  it('holds each card of Add guest in one place, in one column or two', () => {
    const form = read('AddingGuestsForm.tsx');

    for (const card of [
      'WhoCard',
      'WaysCard',
      'ContactCard',
      'NeedsCard',
      'CompanionsCard',
      'PrivateNote',
    ])
      expect(form.split(`<${card}`), card).toHaveLength(2);
  });
});
