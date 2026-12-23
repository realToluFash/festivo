import { useEffect, useRef } from 'react';

import { FW } from './roomFeatures.ts';
import { useSeating } from './seatingContext.ts';
import { requestOf } from './seatingRequests.ts';

/** sc-202198: what each of these people wrote in Access, Other, as they entered it; nothing at all when nobody wrote any. */
export function AccessRequests({
  id,
  people,
  chair = false,
}: {
  id: string;
  people: readonly string[];
  chair?: boolean;
}) {
  const { ui } = useSeating();
  const block = useRef<HTMLDivElement>(null);
  const asked = people.flatMap((who) => {
    const request = requestOf(ui, who);

    return request == null ? [] : [{ who, request }];
  });
  const shown = asked.length > 0;

  useEffect(() => {
    if (shown && !chair) block.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shown, chair, id]);

  if (!shown) return null;

  return (
    <div ref={block} id={id} className={chair ? 'st-asked is-chair' : 'st-asked'}>
      <span className="st-asked-label">{FW.needsOf}</span>
      {asked.map(({ who, request }, index) => (
        <p key={index} className="st-asked-one">
          {people.length > 1 && <span className="st-asked-who">{who}</span>}
          <span className="st-asked-text" dir="auto">
            {request}
          </span>
        </p>
      ))}
    </div>
  );
}
