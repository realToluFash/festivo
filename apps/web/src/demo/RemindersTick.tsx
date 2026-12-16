import { useId } from 'react';

import type { RemindersTick } from './automaticMessages.ts';
import './remindersTick.css';

/** sc-163997's checkbox under an invitation's credit lines: never ticked in advance, and never holding the send back. */
export function RemindersTickBox({
  tick,
  ticked,
  onTick,
  disabled = false,
}: {
  tick: RemindersTick;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();

  return (
    <div className="rt-box">
      <label className="rt-check">
        <input
          type="checkbox"
          checked={ticked}
          disabled={disabled}
          aria-describedby={`${id}-cost${tick.missed == null ? '' : ` ${id}-missed`}`}
          onChange={(event) => onTick(event.target.checked)}
          data-rt="tick"
        />
        {tick.label}
      </label>
      <p id={`${id}-cost`} className="rt-line">
        {tick.cost}
      </p>
      {tick.missed != null && (
        <p id={`${id}-missed`} className="rt-line">
          {tick.missed}
        </p>
      )}
    </div>
  );
}
