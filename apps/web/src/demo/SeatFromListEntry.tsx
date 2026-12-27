import { useNavigate } from 'react-router';

import { isTable } from './seating.ts';
import { LIST_AT } from './seatListSample.ts';
import { listWords } from './seatListWords.ts';
import { useSeating } from './seatingContext.ts';
import './seatFromList.css';

/** sc-214481: the way in, directly under Auto-seat by group; not there with no table on the plan. */
export function SeatFromListEntry() {
  const { ui } = useSeating();
  const navigate = useNavigate();

  if (!ui.plan.items.some(isTable)) return null;
  return (
    <button
      type="button"
      className="button st-auto-go"
      data-focus="list-entry"
      onClick={() => void navigate(LIST_AT, { state: { seating: { ...ui, bar: null } } })}
    >
      {listWords('en').words.entry}
    </button>
  );
}
