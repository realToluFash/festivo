import type { InvoiceStatus } from '@soirely/api-client';

import { Glyph } from '../../../components/Glyph.tsx';

const STATUS_GLYPH = {
  due: 'clock',
  failed: 'warn',
  refunded: 'undo',
  cancelled: 'slash',
} as const;

export function InvoiceStatusWord({ status, label }: { status: InvoiceStatus; label: string }) {
  return (
    <span className={`ti-status is-${status}`}>
      {status === 'paid' ? (
        <span className="ti-tick" aria-hidden="true">
          <Glyph name="tick" size={11} weight={3} />
        </span>
      ) : (
        <Glyph name={STATUS_GLYPH[status]} size={16} weight={2.3} />
      )}
      {label}
    </span>
  );
}
