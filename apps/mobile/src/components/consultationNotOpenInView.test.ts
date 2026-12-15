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
  it('scrolls the page to its top, so the back, the name and the status show above the line', () => {
    expect(screen).toContain(
      '{refused != null && <NotOpenNotice words={refused} titleRef={titleRef} />}',
    );
    expect(notice).toContain('const scroll = useContext(ScreenScroll);');
    expect(notice).toContain('scroll?.ref.current?.scrollTo({ y: 0, animated: true });');
  });

  it('moves screen reader focus to the title once the scroll has settled', () => {
    expect(notice).toContain(
      'setTimeout(() => moveScreenReaderFocus(titleRef.current), SETTLED_MS)',
    );
  });

  it("draws the line as the demo's notice", () => {
    const drawn = /<EventNotice tone="broken" words=\{[^}]+\} \/>/u;
    const demo = readFileSync(join('src', 'demo', 'enquiries', 'Consultations.tsx'), 'utf8');

    expect(notice).toMatch(drawn);
    expect(screen).toContain("reloadSaying(t('enquiries.consultations.notOpen'));");
    expect(demo).toMatch(new RegExp(`\\{notOpen && ${drawn.source}\\}`, 'u'));
  });
});
