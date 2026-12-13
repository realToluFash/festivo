import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { holdScheme } from '../colourScheme.ts';
import { offButton } from '../offButton.ts';
import { TRY_MS, openingOf } from './startFailed.ts';
import '../components/StartFailed.css';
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
  const [trying, setTrying] = useState(opening.trying);
  const [said, setSaid] = useState(opening.trying ? words.trying : opening.again ? words.line : '');
  const [opens, setOpens] = useState(false);
  const [fallback, setFallback] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(pending.current), []);

  useLayoutEffect(() => (opening.scheme ? holdScheme(opening.scheme) : undefined), [opening]);

  // Opened mid-try, after a failed one or with the keyboard on it: focus is where the press left it.
  useEffect(() => {
    if (opening.focused) button.current?.focus();
  }, [opening]);

  function tryAgain(): void {
    if (trying) return;

    const connected = opens;
    setTrying(true);
    setSaid(words.trying);
    pending.current = window.setTimeout(() => {
      if (connected) {
        void navigate('/demo/privacy');
        return;
      }

      setTrying(false);
      setSaid(words.line);
    }, TRY_MS);
  }

  return (
    <div className={fallback ? 'stf stf-fallback' : 'stf'} lang={opening.lang}>
      <main id="content" className="stf-main">
        <p className="stf-line">{words.line}</p>
        <button
          ref={button}
          className={['button button-primary stf-try', state === 'focus' && 'stf-ring']
            .filter(Boolean)
            .join(' ')}
          type="button"
          aria-busy={trying}
          {...offButton(trying, { dim: false })}
          onClick={tryAgain}
        >
          {trying && <span className="stf-turn" aria-hidden="true" />}
          <span className="button-label">{trying ? words.trying : words.tryAgain}</span>
        </button>
        <p className="visually-hidden" role="status">
          {said}
        </p>
      </main>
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
    </div>
  );
}
