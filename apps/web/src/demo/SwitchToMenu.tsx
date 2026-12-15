import { useId, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { MW } from './menuLine.ts';
import { SWM } from './switchToMenu.ts';
import './switchToMenu.css';

/** sc-164563: under an opened Per head line's rate, refused while the budget has a From the menu line. */
export function SwitchAction({ taken, onSwitch }: { taken: boolean; onSwitch: () => void }) {
  const [refused, setRefused] = useState(false);
  const said = useId();

  return (
    <div className="swm">
      <button
        type="button"
        className="desk-text"
        aria-describedby={refused ? said : undefined}
        onClick={() => {
          if (taken) setRefused(true);
          else onSwitch();
        }}
      >
        {SWM.action}
      </button>
      {refused && (
        <p id={said} className="swm-refused" role="alert">
          <Glyph name="clear" size={15} weight={2.6} />
          {MW.refused}
        </p>
      )}
    </div>
  );
}

/** sc-164563: in Add a cost, under the hint that names the one Per head line in Catering. */
export function SwitchFromAdd({ onSwitch }: { onSwitch: () => void }) {
  return (
    <div className="swm swm-add">
      <button type="button" className="desk-text" onClick={onSwitch}>
        {SWM.action}
      </button>
    </div>
  );
}
