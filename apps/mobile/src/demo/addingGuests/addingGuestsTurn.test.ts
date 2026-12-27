import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const FOLDER = join('src', 'demo', 'addingGuests');
const read = (file: string) => readFileSync(join(FOLDER, file), 'utf8');

describe('a tablet turned while guests are being added keeps what is open and typed (sc-201723)', () => {
  const screen = read('AddingGuestsScreen.tsx');
  const drawn = readdirSync(FOLDER).filter((file) => file.endsWith('.tsx'));

  it('lays every sheet beside the list, whose frame changes when the tablet is turned', () => {
    const list = screen.search(/<GuestListPage\b[^]*?\/>\s*<\/View>/u);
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

  it('holds the fields, needs and note of Add guest in one place, in one column or two', () => {
    const form = read('AddingGuestsForm.tsx');

    expect(form.match(/<NeedsCard \/>/gu)).toHaveLength(1);
    expect(form.match(/<PrivateNote\b/gu)).toHaveLength(1);
    expect(form.match(/\{who\}/gu)).toHaveLength(1);
  });
});
