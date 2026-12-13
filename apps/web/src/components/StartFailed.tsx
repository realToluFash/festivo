import { useRef, useState } from 'react';

import { offButton } from '../offButton.ts';
import type { StartWords } from '../startLanguage.ts';
import './StartFailed.css';

/** What the web shows when it cannot start (sc-162066): before i18n exists, so its words come in by hand. */
export function StartFailed({
  words,
  lang,
  tryAgain,
}: {
  words: StartWords;
  lang: string;
  /** Resolves false when the start failed again; on true this screen is already gone. */
  tryAgain: () => Promise<boolean>;
}) {
  const [trying, setTrying] = useState(false);
  const [said, setSaid] = useState('');
  const busy = useRef(false);

  async function press(): Promise<void> {
    if (busy.current) return;

    busy.current = true;
    setTrying(true);
    setSaid(words.trying);

    if (await tryAgain()) return;

    busy.current = false;
    setTrying(false);
    setSaid(words.line);
  }

  return (
    <div className="stf" lang={lang}>
      <main id="content" className="stf-main">
        <p className="stf-line">{words.line}</p>
        <button
          className="button button-primary stf-try"
          type="button"
          aria-busy={trying}
          {...offButton(trying, { dim: false })}
          onClick={() => void press()}
        >
          {trying && <span className="stf-turn" aria-hidden="true" />}
          <span className="button-label">{trying ? words.trying : words.tryAgain}</span>
        </button>
        <p className="visually-hidden" role="status">
          {said}
        </p>
      </main>
    </div>
  );
}
