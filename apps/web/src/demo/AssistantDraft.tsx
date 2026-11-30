import { type ReactNode, useEffect, useRef } from 'react';

import type { AssistField } from './assistantDraft.ts';
import type { Assistant } from './useAssistant.tsx';

/** A field with its proposal under it, its control described by the proposal's mark and source. */
export function Proposable({
  assistant,
  field,
  children,
  className,
  controls,
}: {
  assistant: Assistant | null;
  field: AssistField;
  children: ReactNode;
  className?: string;
  /** The controls the proposal describes, when the slot holds more than its field. */
  controls?: () => readonly (HTMLElement | null | undefined)[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const describedBy = assistant?.describedBy(field) ?? null;

  useEffect(() => {
    if (describedBy == null) return undefined;
    const described = (
      controls?.() ?? [
        ...(box.current?.querySelectorAll<HTMLElement>('input, select, textarea') ?? []),
      ]
    ).filter((one): one is HTMLElement => one != null);
    const before = described.map((one) => one.getAttribute('aria-describedby'));
    described.forEach((one, index) =>
      one.setAttribute('aria-describedby', [before[index], describedBy].filter(Boolean).join(' ')),
    );

    return () =>
      described.forEach((one, index) => {
        const was = before[index];
        if (was == null) one.removeAttribute('aria-describedby');
        else one.setAttribute('aria-describedby', was);
      });
  }, [describedBy, controls]);

  if (assistant == null) return <>{children}</>;

  return (
    <div
      ref={box}
      className={['ad-slot', assistant.proposed(field) ? 'is-proposed' : '', className ?? ''].join(
        ' ',
      )}
    >
      {children}
      {assistant.strip(field)}
    </div>
  );
}
