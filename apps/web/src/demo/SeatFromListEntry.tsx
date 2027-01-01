import { useNavigate } from 'react-router';

import { SeatFromListEntry as Entry } from '../routes/app/events/SeatFromListParts.tsx';
import { isTable } from './seating.ts';
import { LIST_AT } from './seatListSample.ts';
import { useSeating } from './seatingContext.ts';

/** sc-214481: the product's way in; not there with no table on the plan. */
export function SeatFromListEntry() {
  const { ui } = useSeating();
  const navigate = useNavigate();

  if (!ui.plan.items.some(isTable)) return null;
  return (
    <Entry onOpen={() => void navigate(LIST_AT, { state: { seating: { ...ui, bar: null } } })} />
  );
}
