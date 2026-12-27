import { describe, expect, it } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { sharingOf } from './shareTables.ts';
import { checkWidth, unsureBeside } from './steadyShare.ts';

const widths = { title: 200, check: 130, checking: 180, act: 220 };
const needs = 200 + tokens.spaceLg + 180 + tokens.spaceSm + 220;

describe('the unconfirmed card (sc-213753)', () => {
  it('keeps the actions beside the words only while the title has its line', () => {
    expect(unsureBeside(widths, needs)).toBe(true);
    expect(unsureBeside(widths, needs - 1)).toBe(false);
  });

  it('counts the wider of the two labels, whichever it is', () => {
    const swapped = { ...widths, check: 180, checking: 130 };
    expect(unsureBeside(swapped, needs)).toBe(true);
    expect(unsureBeside(swapped, needs - 1)).toBe(false);
    expect(checkWidth(swapped, needs)).toBe(checkWidth(widths, needs));
  });

  it('puts the actions below until every part is measured', () => {
    expect(unsureBeside({ ...widths, act: undefined }, 5000)).toBe(false);
    expect(checkWidth({ ...widths, checking: undefined }, 5000)).toBeNull();
  });

  it('never makes Check status wider than its row', () => {
    expect(checkWidth(widths, 150)).toBe(150);
  });

  it('has a checking state that holds, beside each unconfirmed one', () => {
    for (const lng of ['', 'Es', 'Pt'] as const) {
      expect(sharingOf(`shareUnsure${lng}`)).toMatchObject({ stage: 'unsure', held: false });
      expect(sharingOf(`shareChecking${lng}`)).toMatchObject({ stage: 'checking', held: true });
    }
  });
});
