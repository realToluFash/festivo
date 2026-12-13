import { type ReactNode, useEffect, useRef, useState } from 'react';

import { offButton } from '../offButton.ts';
import type { StartWords } from '../startLanguage.ts';
import './StartFailed.css';

/** The demo's still states, opened part way: a try under way, the status already said, focus on Try again with its ring drawn. */
export interface StartFailedStill {
  trying?: boolean;
  said?: string;
  focused?: boolean;
  ring?: boolean;
}

/** What the web shows when it cannot start (sc-162066): before i18n exists, so its words come in by hand. */
export function StartFailed({
  words,
  lang,
  tryAgain,
  still = {},
  className,
  children,
}: {
  words: StartWords;
  lang: string;
  /** Resolves false when the start failed again; on true this screen is already gone. */
  tryAgain: () => Promise<boolean>;
  still?: StartFailedStill;
  className?: string;
  children?: ReactNode;
}) {
  const [trying, setTrying] = useState(still.trying === true);
  const [said, setSaid] = useState(still.said ?? '');
  const busy = useRef(still.trying === true);
  const button = useRef<HTMLButtonElement>(null);
  const focused = still.focused === true;

  useEffect(() => {
    if (focused) button.current?.focus();
  }, [focused]);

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
    <div className={['stf', className].filter(Boolean).join(' ')} lang={lang}>
      <main id="content" className="stf-main">
        <p className="stf-line">{words.line}</p>
        <button
          ref={button}
          className={['button button-primary stf-try', still.ring === true && 'stf-ring']
            .filter(Boolean)
            .join(' ')}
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
      {children}
    </div>
  );
}
