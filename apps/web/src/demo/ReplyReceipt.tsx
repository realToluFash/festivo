import { Link, useSearchParams } from 'react-router';

import { NotBuilt } from './EventParts.tsx';
import {
  RR_AT,
  RR_FOLDERS,
  RR_SENT_AT,
  RR_STATES,
  RR_STATE_WHAT,
  type ReceiptEmail,
  SENDER,
  headersOf,
  plainOf,
  receiptOf,
  rrStateOf,
  shownOf,
  toLineOf,
} from './replyReceipt.ts';
import { RECEIPT_NOT_BUILT } from './ReplyReceiptRows.tsx';
import './replyReceipt.css';

/** /demo/reply-receipt (sc-4328): the receipt as the guest gets it, at a mail client, a window at 480, a phone at 402, and as its plain-text part. */
export function ReplyReceipt() {
  const [params] = useSearchParams();
  const state = rrStateOf(params.get('state'));
  const email = receiptOf(state);
  const { subject, preview } = shownOf(email);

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
        <nav className="rr-mail-folders" aria-label="Folders">
          <ul>
            {RR_FOLDERS.map((folder, index) => (
              <li key={folder} aria-current={index === 0 ? 'page' : undefined}>
                {folder}
              </li>
            ))}
          </ul>
        </nav>
        <ul className="rr-mail-list" aria-label="Inbox">
          <li className="rr-mail-item" aria-current="true">
            <p className="rr-mail-item-top">
              <span className="rr-mail-item-from">{SENDER}</span>
              <span>{RR_SENT_AT}</span>
            </p>
            <p className="rr-mail-item-subject">{subject}</p>
            <p className="rr-mail-item-preview">{preview}</p>
          </li>
        </ul>
        <div className="rr-mail-open">
          <Opened email={email} subject={subject} />
          <div className="rr-mail-column">
            <Card email={email} />
          </div>
        </div>
      </section>
      <div className="rr-frames">
        <section className="rr-frame is-window" aria-label="The email in a window 480 wide">
          <Opened email={email} subject={subject} />
          <Card email={email} />
        </section>
        <section className="rr-frame is-phone" aria-label="The email on a phone 402 wide">
          <Opened email={email} subject={subject} />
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

/** An opened email's head: the subject, who sent it, and to whom at what time. The preview shows only in the inbox row. */
function Opened({ email, subject }: { email: ReceiptEmail; subject: string }) {
  return (
    <div className="rr-opened">
      <p className="rr-opened-subject">{subject}</p>
      <p className="rr-opened-from">{SENDER}</p>
      <p className="rr-opened-to">{toLineOf(email)}</p>
    </div>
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
          {s.recorded != null && <p className="rr-recorded">{s.recorded}</p>}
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
        <div className="rr-block rr-action">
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
