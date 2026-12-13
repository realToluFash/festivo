import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { holdScheme } from '../colourScheme.ts';
import { StartFailed as StartFailedScreen } from '../components/StartFailed.tsx';
import { TRY_MS, openingOf } from './startFailed.ts';
import './startFailed.css';

/** /demo/start-failed (sc-162066): what the web shows when it cannot start, in place of main.tsx's raw "Soirely could not start: …". */
export function StartFailed() {
  const [params] = useSearchParams();
  const state = params.get('state');

  return <StartFailedBoard key={state ?? ''} state={state} />;
}

function StartFailedBoard({ state }: { state: string | null }) {
  const navigate = useNavigate();
  const [opening] = useState(() => openingOf(state));
  const words = opening.words;
  const [opens, setOpens] = useState(false);
  const [fallback, setFallback] = useState(false);
  const pending = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(pending.current), []);

  useLayoutEffect(() => (opening.scheme ? holdScheme(opening.scheme) : undefined), [opening]);

  function tryAgain(): Promise<boolean> {
    const connected = opens;

    return new Promise((resolve) => {
      pending.current = window.setTimeout(() => {
        if (connected) void navigate('/demo/privacy');
        resolve(connected);
      }, TRY_MS);
    });
  }

  return (
    <StartFailedScreen
      words={words}
      lang={opening.lang}
      tryAgain={tryAgain}
      className={fallback ? 'stf-fallback' : undefined}
      still={{
        trying: opening.trying,
        said: opening.trying ? words.trying : opening.again ? words.line : '',
        focused: opening.focused,
        ring: state === 'focus',
      }}
    >
      <div className="stf-demo" lang="en">
        <p>Design demo only. Each try takes {TRY_MS / 1000} seconds here; nothing is fetched.</p>
        <label className="demo-switch stf-switch">
          <input
            type="checkbox"
            role="switch"
            checked={opens}
            onChange={(event) => setOpens(event.target.checked)}
          />
          The connection is back: the next try opens Soirely
        </label>
        <label className="demo-switch stf-switch">
          <input
            type="checkbox"
            role="switch"
            checked={fallback}
            onChange={(event) => setFallback(event.target.checked)}
          />
          The web font has not arrived
        </label>
        <Link className="link-button stf-demo-link" to="/demo">
          All states in the demo
        </Link>
      </div>
    </StartFailedScreen>
  );
}
