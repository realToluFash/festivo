import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const guests = readFileSync(join('src', 'components', 'EventGuests.tsx'), 'utf8');

describe('Tab reaches Show all after the last guest on Android (sc-218994)', () => {
  it("draws a group's heading, rows and Show all inside WrittenOrder", () => {
    expect(guests).toMatch(
      /<WrittenOrder\s[^>]*collapsable=\{false\}[^>]*>\s*<GroupHead(?:(?!<\/WrittenOrder>).)*<RowList(?:(?!<\/WrittenOrder>).)*guests\.showAll\.(?:(?!<\/WrittenOrder>).)*<\/WrittenOrder>/su,
    );
  });

  it('draws a filtered or searched list inside WrittenOrder', () => {
    expect(guests).toMatch(
      /view\.kind === 'rows' \? \(\s*<WrittenOrder\s[^>]*collapsable=\{false\}[^>]*>(?:(?!<\/WrittenOrder>).)*<RowList items=\{view\.rows\.map(?:(?!<\/WrittenOrder>).)*<\/WrittenOrder>/su,
    );
  });
});
