import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const source = read('FormLayers.tsx');
const layer = source.slice(
  source.indexOf('export function SheetLayer('),
  source.indexOf('export function SheetBody('),
);

describe("Android's Back over a sheet drawn on a page closes only the sheet (sc-151339)", () => {
  it('runs the sheet’s own close, ahead of the screen beneath', () => {
    expect(layer).toContain('useSystemBack(true, onClose);');
  });

  it('does nothing while an enquiry is being deleted, as a tap outside does nothing', () => {
    expect(read('EnquiryErased.tsx')).toContain(
      '<SheetLayer onClose={busy ? () => undefined : race ? onCloseRace : onKeep}',
    );
  });

  it("closes Add walk-in as its Close does, and Check-in's pages stay", () => {
    expect(read('CheckInView.tsx')).toContain(
      "<SheetLayer onClose={closeWalkIn} label={t('checkIn.close')}>",
    );
  });

  it('closes an open Time zone list over Book a consultation before the sheet', () => {
    expect(read('EnquiryConsultations.tsx')).toContain(
      'useSystemBack(zonesOpen && !docked, () => setZonesOpen(false));',
    );
  });
});
