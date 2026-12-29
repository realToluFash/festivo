import { type ReactNode, useLayoutEffect, useRef } from 'react';

import type { DraftField } from '@soirely/domain';
import type { EnquiryDraft } from './useEnquiryDraft.tsx';

/** A field with its proposal under it, its control described by the proposal's mark and source. */
export function Proposable({
  assistant,
  field,
  children,
  className,
  controls,
  told = false,
}: {
  assistant: EnquiryDraft | null;
  field: DraftField;
  children: ReactNode;
  className?: string;
  /** The controls the proposal describes, when the slot holds more than its field. */
  controls?: () => readonly (HTMLElement | null | undefined)[];
  /** The field passes `assistant.describedBy` through its own `told`. */
  told?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const describedBy = assistant?.describedBy(field) ?? null;
  const ours = assistant?.stripIds(field) ?? [];

  /** Every commit: the kit's Select, host and venue fields take no extra ids, and the ids they set themselves change with their errors. */
  useLayoutEffect(() => {
    if (told || ours.length === 0) return;
    const described = (
      controls?.() ?? [
        ...(box.current?.querySelectorAll<HTMLElement>('input, select, textarea') ?? []),
      ]
    ).filter((one): one is HTMLElement => one != null);
    described.forEach((one) => {
      const own = (one.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .filter((id) => id !== '' && !ours.includes(id));
      const all = [...own, ...(describedBy == null ? [] : [describedBy])].join(' ');
      if (all === '') one.removeAttribute('aria-describedby');
      else one.setAttribute('aria-describedby', all);
    });
  });

  if (assistant == null) return <>{children}</>;

  return (
    <div ref={box} className={['ad-slot', className ?? ''].join(' ')}>
      {children}
      {assistant.strip(field)}
    </div>
  );
}
