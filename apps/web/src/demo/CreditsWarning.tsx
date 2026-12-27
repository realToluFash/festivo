import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { offButton } from '../offButton.ts';
import type { AutoKey } from './automaticMessages.ts';
import {
  CW,
  type Warning,
  askFailedOf,
  askedOf,
  bannerAsk,
  nextShort,
  rowMarkOf,
  textOf,
  titleOf,
} from './creditsWarning.ts';
import { type CreditsWarnings, useCreditsWarnings } from './creditsWarningState.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';
import './creditsWarning.css';

/** The banners at the top of Messages' card, above both panes, one per warned send in send order (sc-163882). */
export function CreditsBanners() {
  const credits = useCreditsWarnings();

  if (credits == null) return null;

  return (
    <div className="cwn-top">
      {credits.warnings.length > 0 && (
        <div className={credits.leaving ? 'cwn-stack is-leaving' : 'cwn-stack'}>
          {credits.warnings.map((warning) => (
            <Banner key={warning.key} warning={warning} credits={credits} />
          ))}
        </div>
      )}
      {credits.live && <LiveControls credits={credits} />}
    </div>
  );
}

function Banner({ warning, credits }: { warning: Warning; credits: CreditsWarnings }) {
  const id = `cwn-title-${warning.key}`;
  const arriving = credits.arrived.includes(warning.key);

  return (
    <section
      className={arriving ? 'cwn-banner is-arriving' : 'cwn-banner'}
      aria-labelledby={id}
      data-cw={warning.key}
    >
      <Glyph name="warn" size={20} weight={2.2} />
      <div className="cwn-words">
        <h2 id={id} className="cwn-title" tabIndex={-1} data-cwn-title={warning.key}>
          {titleOf(warning)}
        </h2>
        <p className="cwn-text">{textOf(warning)}</p>
        {credits.way === 'add' ? (
          <Link className="desk-text cwn-add" to="/demo/settings/plan-and-billing">
            {CW.addCredits}
          </Link>
        ) : (
          <AskPart warning={warning} credits={credits} />
        )}
      </div>
    </section>
  );
}

/** sc-114844's Ask an owner: one ask covers every banner on the page (pm, #164632). */
function AskPart({ warning, credits }: { warning: Warning; credits: CreditsWarnings }) {
  const shown = bannerAsk(credits.ask, warning.key);

  if (shown.kind === 'sent')
    return (
      <p
        className="cwn-asked"
        role={shown.announced ? 'status' : undefined}
        tabIndex={-1}
        data-cwn-asked={warning.key}
      >
        <Glyph name="tick" size={15} weight={2.8} />
        {askedOf(credits.owners)}
      </p>
    );

  return (
    <div className="cwn-ask">
      <span className="cwn-ask-row">
        <button
          type="button"
          className="desk-text cwn-ask-button"
          aria-busy={shown.busy}
          data-cwn-ask={warning.key}
          {...offButton(shown.busy || shown.inert, { dim: false })}
          onClick={() => credits.onAsk(warning.key)}
        >
          {CW.askOwner}
        </button>
        {shown.busy && <span className="cwn-ring" aria-hidden="true" />}
      </span>
      {shown.failed && (
        <p className="desk-error cwn-failed" role="alert">
          <Glyph name="alert" size={15} weight={2.3} />
          {askFailedOf(credits.liftsAt)}
        </p>
      )}
    </div>
  );
}

function LiveControls({ credits }: { credits: CreditsWarnings }) {
  const next = nextShort(credits.warnings);

  return (
    <DemoOnly>
      <p>
        Demo only: what sc-3980’s topics bring to an open page. A banner arriving fades in over 200
        ms and is not read out; cleared, every banner, row mark and bell item goes, fading over 120
        ms. Reduce motion makes both instant.
      </p>
      <span className="cwn-live">
        <button
          type="button"
          className="desk-text"
          {...offButton(next == null)}
          onClick={credits.onArrive}
        >
          {next == null ? 'Both sends are warned' : `${next.message} falls short`}
        </button>
        <button
          type="button"
          className="desk-text"
          {...offButton(credits.warnings.length === 0)}
          onClick={credits.onClear}
        >
          Credits are added
        </button>
      </span>
    </DemoOnly>
  );
}

/** The row's mark in Automatic messages: words and a triangle, with no link or button; the banner above has them. */
export function RowMark({ k, id }: { k: AutoKey; id: string }) {
  const credits = useCreditsWarnings();
  const warning = credits?.warnings.find((one) => one.key === k);

  if (warning == null || credits?.leaving === true) return null;

  return (
    <p id={id} className="cwn-row-mark">
      <Glyph name="warn" size={16} weight={2.2} />
      {rowMarkOf(warning)}
    </p>
  );
}
