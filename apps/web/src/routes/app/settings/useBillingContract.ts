import { type BillingContract } from '@soirely/api-client';
import { useEffect, useState } from 'react';

import { api } from '../../../api.ts';

/** The running contract and its invoices, read once the plan says it is invoiced; null until then, or when the read fails. */
export function useBillingContract(
  organisationId: string,
  invoiced: boolean,
): BillingContract | null {
  const [contract, setContract] = useState<BillingContract | null>(null);

  useEffect(() => {
    if (!invoiced) return;
    let live = true;
    api.billingContract(organisationId).then(
      (value) => {
        if (live) setContract(value);
      },
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, [organisationId, invoiced]);

  return invoiced ? contract : null;
}
