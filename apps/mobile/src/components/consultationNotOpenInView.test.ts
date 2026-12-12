import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const screen = read('EnquiryScreen.tsx');
const notice = screen.slice(
  screen.indexOf('function NotOpenNotice('),
  screen.indexOf('function EnquiryLoaded('),
);

describe('a booking refused from an out-of-date page says so in view (sc-31228)', () => {
  it('scrolls the page to the line as it appears and moves screen reader focus to the title', () => {
    expect(screen).toContain('{notOpen && <NotOpenNotice titleRef={titleRef} />}');
    expect(notice).toContain('const { shown } = useBroughtIntoView(titleRef);');
    expect(notice).toMatch(/<View ref=\{shown\}>\s+<Notice/u);
    expect(notice).toContain("t('enquiries.consultations.notOpen')");
  });
});
