import { SeatingRequestLines } from '../routes/app/events/SeatingRequests.tsx';

import { FW } from './roomFeatures.ts';
import { useSeating } from './seatingContext.ts';
import { requestOf } from './seatingRequests.ts';

export function AccessRequests({
  id,
  people,
  at = 'tray',
}: {
  id: string;
  people: readonly string[];
  at?: 'tray' | 'chair' | 'panel';
}) {
  const { ui } = useSeating();
  const requests = people.flatMap((name) => {
    const request = requestOf(ui, name);
    return request == null ? [] : [{ id: name, name, request }];
  });

  return (
    <SeatingRequestLines
      id={id}
      requests={requests}
      showNames={people.length > 1}
      label={FW.needsOf}
      at={at}
    />
  );
}
