import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');

describe("Android's Back over a panel docked beside a page closes only the panel (sc-164969)", () => {
  it('closes Add walk-in as its Close does, and Check-in stays', () => {
    expect(read('CheckInView.tsx')).toContain(
      "useSystemBack(kind === 'tabletLandscape' && walkIn != null, () => setWalkIn(null));",
    );
  });

  it("closes the enquiry's docked panel as the sheet it would be on a phone closes", () => {
    const screen = read('EnquiryScreen.tsx');
    expect(screen).toContain('useSystemBack(docked && closePanel != null, () => closePanel?.());');
    expect(screen).toContain(
      "<SheetLayer onClose={() => setBooking(null)} label={t('enquiries.consultations.cancel')}>",
    );
    expect(screen).toContain(
      "<SheetLayer onClose={() => setTelling(null)} label={t('enquiries.tell.close')}>",
    );
    expect(screen).toContain(
      "<SheetLayer onClose={() => setClosing(false)} label={t('enquiries.page.keepOpen')}>",
    );
  });

  it('closes an open Time zone list before the docked Book a consultation', () => {
    const form = read('EnquiryConsultations.tsx');
    expect(form).toContain('useSystemBack(zonesOpen, () => setZonesOpen(false));');
    expect(form).not.toContain('docked');
  });
});
