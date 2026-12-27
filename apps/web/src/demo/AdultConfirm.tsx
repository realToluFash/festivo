import { ADULT, ADULT_ID } from './adultStaff.ts';
import './adultStaff.css';

/** The required 18+ box over Send code, for anyone signing in from a staff link or a door code (sc-206778): never ticked in advance. */
export function AdultConfirm({
  on,
  wrong,
  busy,
  onChange,
}: {
  on: boolean;
  wrong: boolean;
  busy: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="adult-confirm">
      <label className="adult-check">
        <input
          id={ADULT_ID}
          type="checkbox"
          required
          checked={on}
          aria-invalid={wrong}
          aria-describedby={wrong ? `${ADULT_ID}-line` : undefined}
          onChange={(event) => {
            if (!busy) onChange(event.target.checked);
          }}
        />
        <span>{ADULT.confirm}</span>
      </label>
      {wrong && (
        <p id={`${ADULT_ID}-line`} className="rd-says">
          {ADULT.blank}
        </p>
      )}
    </div>
  );
}
