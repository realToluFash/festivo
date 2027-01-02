import { useEffect, useRef } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';

import { ActionPair } from '../components/ActionPair.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { useDialogKeys } from '../dialogFocus.ts';
import { offButton } from '../offButton.ts';
import '../components/GeneralParts.css';
import {
  AUTO_KEYS,
  AW,
  type AutoKey,
  type AutoState,
  NO_SWITCH,
  type PaidView,
  SAID_WORDS,
  autoStateOf,
  confirmOff,
  confirmWords,
  draftLine,
  keepOn,
  press,
  pressPaid,
  pressWhatsApp,
  publish,
  rowOf,
} from './automaticMessages.ts';
import { RowMark } from './CreditsWarning.tsx';
import { useRowMarked } from './creditsWarningState.ts';
import { MESSAGES_AT } from './messages.ts';
import { BellRow } from './MessagesBell.tsx';
import { AutoRowBones } from './MessagesBones.tsx';
import { NotLoaded } from './MessagesNotLoaded.tsx';
import '../routes/app/events/automaticMessages.css';
import './automaticMessages.css';

/** /demo/automatic-messages (sc-3974): the card's states, now in Messages' own pane (#107681), so the 28 Nov page of its own goes. */
export function AutomaticMessagesPage() {
  const [params] = useSearchParams();
  const name = autoStateOf(params.get('state'));

  const locale = params.get('locale');
  const spoken = locale == null ? '' : `&locale=${encodeURIComponent(locale)}`;

  return <Navigate to={`${MESSAGES_AT}/automatic?state=${name}${spoken}`} replace />;
}

/** The Automatic messages card in Messages' right-hand pane, or on its own screen in the app. Without messages.manage the switches show On or Off and cannot be pressed. */
export function AutomaticPane({
  s,
  onChange,
  manage,
  whyOff,
}: {
  s: AutoState;
  onChange: (next: AutoState) => void;
  manage: boolean;
  whyOff: string | null;
}) {
  const focusTo = useRef('');

  useEffect(() => {
    if (focusTo.current === '') return;
    document.querySelector<HTMLElement>(focusTo.current)?.focus();
    focusTo.current = '';
  });

  function act(next: AutoState, focus = ''): void {
    focusTo.current = focus;
    onChange(next);
  }

  const draft = draftLine(s);

  return (
    <div className="am-pane">
      <BellRow>
        <h2
          id="am-auto"
          className="am-heading"
          tabIndex={s.loading ? undefined : -1}
          data-focus={s.loading ? undefined : 'automatic'}
        >
          {AW.heading}
        </h2>
      </BellRow>
      <Card s={s} act={act} manage={manage} whyOff={whyOff} />
      <div className="am-demo-only">
        <p>{`Read out as a switch settles: “${SAID_WORDS.isOn}” and “${SAID_WORDS.isOff}”`}</p>
        <span className="am-pill">{SAID_WORDS.proposed}</span>
        <p>
          Before you come and its SMS and WhatsApp setting are AC, not yet built: the API’s
          automatic messages have Reminders to answer only (sc-4329, sc-5937).
        </p>
        <p>
          Reminders to answer’s figure is AC, not yet built (sc-5937): what its sends still to go
          would take by SMS, as things stand.
        </p>
        <p>
          Reminders to answer’s Also by SMS is AC, not yet built (sc-163997): off for an event made
          live after it ships, on for one made live before, and refused while a draft.
        </p>
        {!manage && <p>{`Without messages.manage, under the heading: “${NO_SWITCH}”`}</p>}
        {draft != null && manage && (
          <>
            <p>Demo only: stands for the event’s own Make live.</p>
            <button
              type="button"
              className="button"
              data-am="publish"
              onClick={() => act(publish(s), '[data-am="switch-reminders"]')}
            >
              Make live
            </button>
          </>
        )}
      </div>
      {s.confirm != null && <TurnOff s={s} act={act} />}
      <p className="desk-unseen" role="status">
        {s.said}
      </p>
    </div>
  );
}

function Card({
  s,
  act,
  manage,
  whyOff,
}: {
  s: AutoState;
  act: (next: AutoState, focus?: string) => void;
  manage: boolean;
  whyOff: string | null;
}) {
  const draft = draftLine(s);

  if (s.loading)
    return (
      <section className="am-card" aria-labelledby="am-auto" aria-busy="true">
        <p className="desk-unseen" role="status">
          {AW.loading}
        </p>
        <AutoRowBones />
      </section>
    );

  if (s.notLoaded === true)
    return (
      <section className="am-card" aria-labelledby="am-auto">
        <NotLoaded
          focus="automatic-again"
          onAgain={() => act({ ...s, notLoaded: false }, '#am-auto')}
        />
      </section>
    );

  return (
    <section className="am-card" aria-labelledby="am-auto">
      {whyOff != null && (
        <p id="am-why" className="mg-why">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{whyOff}</span>
        </p>
      )}
      {draft != null && (
        <p className="am-inset am-draft">
          <span className="am-ring" aria-hidden="true" />
          {draft}
        </p>
      )}
      <ul className="am-rows">
        {AUTO_KEYS.map((key) => (
          <Row key={key} s={s} k={key} act={act} manage={manage} />
        ))}
      </ul>
      <p className="am-footer">{AW.footer}</p>
    </section>
  );
}

function Row({
  s,
  k,
  act,
  manage,
}: {
  s: AutoState;
  k: AutoKey;
  act: (next: AutoState, focus?: string) => void;
  manage: boolean;
}) {
  const row = rowOf(s, k);
  const told = `am-${k}-when`;
  const off = !row.live || !manage;

  return (
    <li className="am-row">
      <div className="am-row-top">
        <h3 className="am-name">{row.name}</h3>
        <button
          type="button"
          role="switch"
          className="general-switch am-switch"
          aria-checked={row.shownOn}
          aria-label={row.name}
          aria-describedby={manage ? told : `am-why ${told}`}
          data-am={`switch-${k}`}
          data-dim={off || undefined}
          {...offButton(off, { dim: false })}
          onClick={() => {
            const next = press(s, k);
            act(next, next.confirm == null ? `[data-am="switch-${k}"]` : '');
          }}
        >
          <span className="general-track" aria-hidden="true">
            <span className="general-knob" />
          </span>
          <span className="general-word" aria-hidden="true">
            {row.shownOn ? AW.on : AW.off}
          </span>
        </button>
      </div>
      <div id={told} className="am-words">
        {row.who != null && <p className="am-line">{row.who}</p>}
        <p className="am-line">{row.when}</p>
        {row.limit != null && <p className="am-line">{row.limit}</p>}
        {row.time != null && <p className="am-line">{row.time}</p>}
      </div>
      {row.paid != null && <Paid s={s} k={k} paid={row.paid} act={act} manage={manage} />}
      {row.whatsApp != null && (
        <Paid s={s} k={k} paid={row.whatsApp} act={act} manage={manage} whatsApp />
      )}
      {k === 'reminders' && <RowMark k={k} id="am-reminders-short" />}
      {row.paid != null && k === 'before' && <RowMark k={k} id="am-before-short" />}
      {row.gone != null && (
        <p className="am-inset am-next">
          <Glyph name="tick" size={16} weight={2.4} />
          {row.gone}
        </p>
      )}
      {row.next != null && (
        <p className="am-inset am-next">
          <Glyph name="clock" size={16} weight={2.2} />
          {row.next}
        </p>
      )}
      {row.savedAsk != null && (
        <p className="am-inset am-next">
          <Glyph name="clock" size={16} weight={2.2} />
          {row.savedAsk}
        </p>
      )}
      {row.unavailable != null && (
        <p className="am-inset am-unavailable">
          <span className="am-ring" aria-hidden="true" />
          <Link to="/demo/events/evt-draft-4?state=replyByEmpty">{row.unavailable}</Link>
        </p>
      )}
    </li>
  );
}

/** A row's own paid channels, Before you come's SMS and WhatsApp (sc-4329), Reminders to answer's SMS (sc-163997) and its WhatsApp (sc-181859): pressed either way it asks nothing, and its figure is what it adds or would add. */
function Paid({
  s,
  k,
  paid,
  act,
  manage,
  whatsApp = false,
}: {
  s: AutoState;
  k: AutoKey;
  paid: PaidView;
  act: (next: AutoState, focus?: string) => void;
  manage: boolean;
  whatsApp?: boolean;
}) {
  const off = !paid.live || !manage;
  const short = useRowMarked(k);
  const switchAt = whatsApp
    ? 'switch-reminders-whatsapp'
    : k === 'before'
      ? 'switch-paid'
      : 'switch-reminders-paid';
  const creditsId = whatsApp
    ? 'am-reminders-whatsapp-credits'
    : k === 'before'
      ? 'am-paid-credits'
      : 'am-reminders-paid-credits';
  const told = [
    manage ? null : 'am-why',
    paid.credits == null && paid.note == null ? null : creditsId,
    short && !whatsApp ? `am-${k}-short` : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="am-inset am-paid">
      <button
        type="button"
        role="switch"
        className="general-switch am-switch am-paid-switch"
        aria-checked={paid.on}
        aria-describedby={told === '' ? undefined : told}
        data-am={switchAt}
        data-dim={off || undefined}
        {...offButton(off, { dim: false })}
        onClick={() =>
          act(whatsApp ? pressWhatsApp(s) : pressPaid(s, k), `[data-am="${switchAt}"]`)
        }
      >
        <span className="am-paid-name">{paid.name}</span>
        <span className="am-paid-control" aria-hidden="true">
          <span className="general-track">
            <span className="general-knob" />
          </span>
          <span className="general-word">
            {paid.on ? (paid.words?.on ?? AW.on) : (paid.words?.off ?? AW.off)}
          </span>
        </span>
      </button>
      {paid.credits != null && (
        <span id={creditsId} className="am-paid-credits">
          <Coin />
          {paid.credits}
        </span>
      )}
      {paid.note != null && (
        <span id={creditsId} className="am-paid-credits am-paid-note" data-am="whatsapp-note">
          {paid.note}
        </span>
      )}
    </div>
  );
}

function Coin() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
    </svg>
  );
}

function TurnOff({ s, act }: { s: AutoState; act: (next: AutoState, focus?: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const opener = `[data-am="switch-${s.confirm}"]`;
  const close = () => act(keepOn(s), opener);
  const words = confirmWords(s);

  useDialogKeys(box, close, false);
  useEffect(() => keep.current?.focus(), []);

  if (words == null) return null;

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog hig-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="am-off-title"
        aria-describedby="am-off-line"
        tabIndex={-1}
      >
        <div className="dialog-heading">
          <h2 id="am-off-title">{words.title}</h2>
          <p id="am-off-line">{words.body}</p>
        </div>
        <ActionPair
          className="dialog-actions"
          dismiss={
            <button ref={keep} type="button" className="link-button" onClick={close}>
              {AW.keepOn}
            </button>
          }
          confirm={
            <button
              type="button"
              className="button button-danger"
              onClick={() => act(confirmOff(s), opener)}
            >
              {AW.turnOff}
            </button>
          }
        />
      </div>
    </>
  );
}
