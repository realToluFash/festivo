import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { GAW, gawStateOf } from './guestAppWeb.ts';
import './guestAppWeb.css';

/** /demo/guest-app-web (sc-221904): board 45, the guest's own page on a computer after answering, where Soirely Guest is offered. */
export function GuestAppWeb() {
  const [params, setParams] = useSearchParams();
  const offered = gawStateOf(params.get('state')) === 'offered';
  const [note, setNote] = useState('');
  const where = useRef<HTMLHeadingElement>(null);
  const declining = useRef(false);

  useEffect(() => {
    if (offered || !declining.current) return;
    declining.current = false;
    where.current?.focus();
  }, [offered]);

  return (
    <div className="gaw">
      <header className="gaw-top">
        <span className="gaw-brand">
          <Mark size={34} />
          Soirely
        </span>
        <span className="gaw-language">
          <Glyph name="globe" size={16} />
          English
        </span>
      </header>
      <main id="content" className="gaw-main">
        <div className="gaw-column">
          <section className="gaw-cover">
            <Art />
            <div className="gaw-cover-words">
              <h1>{GAW.title}</h1>
              <p className="gaw-event">{GAW.event}</p>
              <p className="gaw-when">{GAW.when}</p>
              <p>{GAW.venue}</p>
            </div>
          </section>
          <section className="gaw-card" aria-labelledby="gaw-calendar">
            <h2 id="gaw-calendar">{GAW.calendar}</h2>
            <p>{GAW.calendarLine}</p>
            <div className="gaw-pair">
              {[GAW.apple, GAW.google].map((label) => (
                <button
                  key={label}
                  type="button"
                  className="gaw-button"
                  onClick={() => setNote(GAW.demoCalendar)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
        </div>
        <div className="gaw-column">
          <section className="gaw-card" aria-labelledby="gaw-answer">
            <h2 id="gaw-answer">{GAW.answer}</h2>
            <p className="gaw-coming">
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="10" fill="#1E9A64" />
                <path d="M5.8 10.3 8.7 13l5.5-5.8" />
              </svg>
              {GAW.coming}
            </p>
            <p>{GAW.party}</p>
            <p>{GAW.answered}</p>
            <button type="button" className="gaw-button" onClick={() => setNote(GAW.demoAnswer)}>
              {GAW.change}
            </button>
          </section>
          {offered ? (
            <section className="gaw-card is-offer" aria-labelledby="gaw-keep">
              <div className="gaw-offer-head">
                <span className="gaw-app">
                  <Mark size={36} />
                </span>
                <h2 id="gaw-keep">{GAW.keep}</h2>
              </div>
              <p>{GAW.keepLine}</p>
              <button
                type="button"
                className="gaw-text"
                onClick={() => {
                  declining.current = true;
                  setParams({ state: 'declined' }, { replace: true });
                }}
              >
                {GAW.noThanks}
              </button>
            </section>
          ) : (
            <section className="gaw-card" aria-labelledby="gaw-where">
              <h2 id="gaw-where" ref={where} tabIndex={-1}>
                {GAW.where}
              </h2>
              <p className="gaw-place">{GAW.place}</p>
              <p>{GAW.address}</p>
              <div className="gaw-from">
                <h3>{GAW.from}</h3>
                <p>{GAW.gate}</p>
              </div>
              <button type="button" className="gaw-button" onClick={() => setNote(GAW.demoMaps)}>
                <Glyph name="pin" size={19} />
                {GAW.maps}
              </button>
            </section>
          )}
          <p className={note === '' ? 'gaw-note is-empty' : 'gaw-note'} role="status">
            {note}
          </p>
        </div>
      </main>
    </div>
  );
}

const MARK = [
  ['#734FE6', '#402092', 'M8 23A16 16 0 0 1 40 23Z'],
  ['#F36454', '#D73C56', 'M10.5 27h21a2.5 2.5 0 0 1 0 5h-21a2.5 2.5 0 0 1 0-5z'],
  ['#08A193', '#006D73', 'M16.5 36h21a2.5 2.5 0 0 1 0 5h-21a2.5 2.5 0 0 1 0-5z'],
] as const;

function Mark({ size }: { size: number }) {
  const id = useId();

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        {MARK.map(([from, to], index) => (
          <linearGradient key={from} id={`${id}${index}`} x1="0" y1="0.48" x2="1" y2="0.52">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
      </defs>
      {MARK.map(([from, , d], index) => (
        <path key={from} fill={`url(#${id}${index})`} d={d} />
      ))}
    </svg>
  );
}

function Art() {
  const ground = useId();

  return (
    <svg
      className="gaw-art"
      viewBox="0 0 300 204"
      preserveAspectRatio="xMidYMin slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={ground} x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#0F6B57" />
          <stop offset="1" stopColor="#0B3329" />
        </linearGradient>
      </defs>
      <rect width="300" height="204" fill={`url(#${ground})`} />
      <circle cx="244" cy="76" r="88" fill="none" stroke="#E2A62F" strokeWidth="12" />
      <circle cx="244" cy="76" r="61" fill="none" stroke="#fff" strokeWidth="10" opacity="0.88" />
      <circle cx="244" cy="76" r="34" fill="#D96C8A" />
      <rect
        x="20"
        y="36"
        width="46"
        height="11"
        rx="5.5"
        fill="#E2A62F"
        transform="rotate(-24 45 42)"
      />
      <rect x="92" y="30" width="32" height="10" rx="5" fill="#fff" transform="rotate(38 108 35)" />
      <path d="M52 78a19 19 0 0 1 38 0z" fill="#F36454" />
    </svg>
  );
}
