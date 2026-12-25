import { Glyph } from './Glyph.tsx';

export function BillingRenewalNotice({ line, target }: { line: string; target?: string }) {
  return (
    <p className="cp-said" tabIndex={target == null ? undefined : -1} data-renewing={target}>
      <Glyph name="clock" size={18} weight={2.2} className="cp-said-icon" />
      {line}
    </p>
  );
}
