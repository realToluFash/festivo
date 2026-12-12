import { Link, useSearchParams } from 'react-router';

import { NotBuilt } from './EventParts.tsx';
import {
  RR_AT,
  RR_STATES,
  RR_STATE_WHAT,
  type ReceiptEmail,
  SENDER,
  headersOf,
  plainOf,
  receiptOf,
  rrStateOf,
  shownOf,
} from './replyReceipt.ts';
import { RECEIPT_NOT_BUILT } from './ReplyReceiptRows.tsx';
import './replyReceipt.css';

/** /demo/reply-receipt (sc-4328): the receipt as the guest gets it, at a mail client, a window at 480, a phone at 402, and as its plain-text part. */
export function ReplyReceipt() {
  const [params] = useSearchParams();
  const state = rrStateOf(params.get('state'));
  const email = receiptOf(state);
  const subject = shownOf(email).subject;

  return (
    <main id="content" className="rr">
      <header className="rr-head">
        <Link className="rr-back" to="/demo">
          Design demo
        </Link>
        <h1>The reply receipt, as the guest gets it</h1>
        <p>
          One email, 5 minutes after the guest’s last change to their reply, in the invitation’s
          layout (sc-3971): the card at most 600 wide, stacked when it is under 480. These are not
          app screens.
        </p>
        <NotBuilt words={RECEIPT_NOT_BUILT} />
        <nav aria-label="States">
          <ul className="rr-states">
            {RR_STATES.map((one) => (
              <li key={one}>
                <Link
                  className="rr-state"
                  to={`${RR_AT}?state=${one}`}
                  aria-current={one === state ? 'page' : undefined}
                >
                  {RR_STATE_WHAT[one]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <section className="rr-mail" aria-label="The email in a desktop mail client">
        <div className="rr-mail-top">
          <p className="rr-mail-subject">{subject}</p>
          <p className="rr-mail-from">{SENDER}</p>
          <p className="rr-mail-preview">{shownOf(email).preview}</p>
        </div>
        <div className="rr-mail-column">
          <Card email={email} />
        </div>
      </section>
      <div className="rr-row">
        <section className="rr-frame is-window" aria-label="The email in a window 480 wide">
          <p className="rr-frame-subject">{subject}</p>
          <Card email={email} />
        </section>
        <section className="rr-frame is-phone" aria-label="The email on a phone 402 wide">
          <p className="rr-frame-subject">{subject}</p>
          <Card email={email} />
        </section>
      </div>
      <section className="rr-plain" aria-label="The plain-text part">
        <h2>The plain-text part, with the headers that make Stop emails one click (RFC 8058)</h2>
        <dl className="rr-headers">
          {headersOf(email).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <pre>{plainOf(email)}</pre>
      </section>
    </main>
  );
}

/** The card: each line left out, never shown empty, when it does not apply. */
function Card({ email }: { email: ReceiptEmail }) {
  const s = shownOf(email);

  return (
    <div className="rr-card" lang={email.lang === 'en' ? undefined : email.lang}>
      <div className="rr-card-body">
        <p>{s.dear}</p>
        <p>{s.opening}</p>
        <div className="rr-answer">
          <p className="rr-answer-line">{s.answer}</p>
          {s.recorded != null && <p className="rr-quiet">{s.recorded}</p>}
        </div>
        {s.with != null && (
          <div className="rr-block">
            <h3>{s.with.title}</h3>
            {s.with.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        <div className="rr-facts">
          <div className="rr-block">
            <h3>{s.when.title}</h3>
            <p>{s.when.line}</p>
          </div>
          {s.where != null && (
            <div className="rr-block">
              <h3>{s.where.title}</h3>
              {s.where.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
        </div>
        {s.needs != null && <p>{s.needs}</p>}
        <div className="rr-block">
          <Link className="rr-button" to="/demo/guest">
            {s.change}
          </Link>
          <p className="rr-quiet">{s.under}</p>
        </div>
      </div>
      <footer className="rr-foot">
        <p>{s.whySent}</p>
        <Link className="rr-stop" to="/demo/unsubscribe">
          {s.stop}
        </Link>
      </footer>
    </div>
  );
}
