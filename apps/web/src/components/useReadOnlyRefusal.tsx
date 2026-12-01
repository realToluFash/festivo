import { type ReadOnlyMetAt, type ReadOnlyRefusal, readOnlyRefusalOf } from '@soirely/domain';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSession } from '../session.ts';

import { ReadOnlyRefusalDialog } from './BillingStatus.tsx';

/** A `billing_read_only` refusal met at `at`: `refuse` opens it and answers whether it did, and the way back calls `onBack` after closing. */
export function useReadOnlyRefusal(
  at: ReadOnlyMetAt,
  onBack?: () => void,
): { refuse: (error: unknown) => boolean; dialog: ReactNode } {
  const { t } = useTranslation();
  const session = useSession();
  const [refusal, setRefusal] = useState<ReadOnlyRefusal | null>(null);

  const refuse = (error: unknown): boolean => {
    const next = readOnlyRefusalOf(error, at, t, session.organisation?.name ?? '');
    if (next != null) setRefusal(next);

    return next != null;
  };

  const dialog =
    refusal == null ? null : (
      <ReadOnlyRefusalDialog
        refusal={refusal}
        onBack={() => {
          setRefusal(null);
          onBack?.();
        }}
      />
    );

  return { refuse, dialog };
}
