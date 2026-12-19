import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  BYC_AT,
  BYC_EMAIL,
  BYC_FOOTER,
  BYC_FROM,
  BYC_PARTS,
  BYC_PREVIEWS,
  BYC_PREVIEW_WHAT,
  type BycPreview,
  SENDER_ID,
  bycCounter,
  bycPreviewOf,
  bycSms,
  bycWhatsApp,
  emailShows,
  owesLink,
} from './beforeYouCome.ts';
import './beforeYouCome.css';

/** /demo/before-you-come (sc-4329): Before you come as the guest gets it, one channel per state. */
export function BeforeYouCome() {
  const [params] = useSearchParams();
  const preview = bycPreviewOf(params.get('state'));

  return (
    <main id="content" className="byc">
      <header className="byc-head">
        <Link className="byc-back" to="/demo">
          Design demo
        </Link>
        <h1>Before you come, as the guest gets it</h1>
        <p>
          The day before the event, by email at a mail client’s 600 px column, and by SMS or
          WhatsApp at a phone’s width. These are not app screens.
        </p>
        <nav aria-label="Previews">
          <ul className="byc-states">
            {BYC_PREVIEWS.map((one) => (
              <li key={one}>
                <Link
                  className="byc-state"
                  to={`${BYC_AT}?state=${one}`}
                  aria-current={one === preview ? 'page' : undefined}
                >
                  {BYC_PREVIEW_WHAT[one]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      {preview.startsWith('email') ? (
        <Email preview={preview} />
      ) : preview.startsWith('sms') ? (
        <Sms preview={preview} />
      ) : (
        <WhatsApp preview={preview} />
      )}
    </main>
  );
}

function Email({ preview }: { preview: BycPreview }) {
  const shows = emailShows(preview);
  const E = BYC_EMAIL;
  const owes = owesLink(shows.owes);

  return (
    <section className="byc-mail" aria-label="The email in a desktop mail client">
      <div className="byc-mail-top">
        <p className="byc-mail-subject">{E.subject}</p>
        <p className="byc-mail-from">{BYC_FROM}</p>
        <p className="byc-mail-preview">{E.preview}</p>
      </div>
      <div className="byc-mail-column">
        <p>{E.dear}</p>
        <p>{E.intro}</p>
        {owes != null && (
          <div className="byc-block byc-owes">
            <h2>{E.owesHeading}</h2>
            <ul>
              {shows.owes.names && <li>{E.owesNames}</li>}
              {shows.owes.meals && <li>{E.owesMeals}</li>}
            </ul>
            <span className="byc-link">{owes}</span>
          </div>
        )}
        <Block title={E.when}>
          <p>{E.whenIs}</p>
        </Block>
        <Block title={E.where}>
          <p>{E.venue}</p>
          <p>{E.address}</p>
          <span className="byc-link">{E.maps}</span>
        </Block>
        {shows.table && (
          <Block title={E.table}>
            <p>{E.tableIs}</p>
          </Block>
        )}
        {shows.householdSeats && (
          <Block title={E.household}>
            {E.householdSeats.map((one) => (
              <p key={one}>{one}</p>
            ))}
          </Block>
        )}
        {shows.places && (
          <Block title={shows.household ? E.who : E.with}>
            {E.companions.map((one) => (
              <p key={one}>{one}</p>
            ))}
          </Block>
        )}
        <Block title={E.code}>
          <p>{E.codeLine}</p>
          <span className="byc-button">{E.showCode}</span>
        </Block>
        {shows.programme && (
          <Block title={E.day}>
            <span className="byc-link">{E.seeDay}</span>
          </Block>
        )}
        <div className="byc-block">
          <span className="byc-button is-strong">{E.myPage}</span>
          <p className="byc-quiet">{E.pageLine}</p>
        </div>
        <p>{E.notForward}</p>
        <footer className="byc-mail-foot">
          <p>{BYC_FOOTER[0]}</p>
          <span className="byc-stop">{BYC_FOOTER[1]}</span>
        </footer>
      </div>
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="byc-block">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function Phone({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="byc-phone" aria-label={label}>
      <p className="byc-phone-top">{SENDER_ID}</p>
      <div className="byc-phone-body">{children}</div>
    </section>
  );
}

function Sms({ preview }: { preview: BycPreview }) {
  const text = bycSms(preview);

  return (
    <div className="byc-row">
      <div className="byc-col">
        <p className="byc-count">
          <Glyph name="sms" size={14} weight={2} />
          {bycCounter(text)}
        </p>
        <Phone label="The text in the guest’s messages app">
          <p className="byc-bubble">{text}</p>
        </Phone>
      </div>
      <table className="byc-parts">
        <caption>Parts per language at the fixture’s names ([l10n], #8942)</caption>
        <thead>
          <tr>
            <th scope="col">Language</th>
            <th scope="col">Long names</th>
            <th scope="col">Short names</th>
          </tr>
        </thead>
        <tbody>
          {BYC_PARTS.map((one) => (
            <tr key={one.language}>
              <th scope="row">{one.language}</th>
              <td>{one.long}</td>
              <td>{one.short}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WhatsApp({ preview }: { preview: BycPreview }) {
  return (
    <div className="byc-row">
      <Phone label="The WhatsApp message on the guest’s phone">
        <div className="byc-bubble is-wa">
          <p>{bycWhatsApp(preview)}</p>
          <span className="byc-wa-button">
            <Glyph name="link" size={14} weight={2.2} />
            {BYC_EMAIL.myPage}
          </span>
        </div>
      </Phone>
    </div>
  );
}
