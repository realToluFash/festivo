import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { usePhoneWidth } from '../../phoneWidth.ts';
import { supportsFitAboveAsk } from './frontPageFold.ts';
import './frontPage.css';

export interface FrontPageWords {
  headline: string;
  line: string;
  supports: readonly { heading: string; proof: string }[];
  getStarted: string;
  pricing: string;
  secondHeading: string;
  secondOrder: readonly string[];
}

function useAskFirst(
  lead: RefObject<HTMLElement | null>,
  supports: RefObject<HTMLElement | null>,
  ask: RefObject<HTMLElement | null>,
  language: string,
  forced: boolean,
): boolean {
  const [fits, setFits] = useState(true);
  const askFirst = forced || !fits;

  useLayoutEffect(() => {
    const measure = () => {
      const main = lead.current?.parentElement;
      if (main == null || lead.current == null || supports.current == null || ask.current == null)
        return;
      const gap = parseFloat(getComputedStyle(main).rowGap) || 0;
      setFits(
        supportsFitAboveAsk({
          leadBottom: lead.current.getBoundingClientRect().bottom + window.scrollY,
          supports: supports.current.getBoundingClientRect().height,
          ask: ask.current.getBoundingClientRect().height,
          gap,
          window: window.innerHeight,
        }),
      );
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const part of [lead.current, supports.current, ask.current])
      if (part != null) observer?.observe(part);

    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [lead, supports, ask, language, askFirst]);

  return askFirst;
}

export function FrontPageContent({
  words,
  language,
  registerPath,
  pricingPath,
  founding,
  forceAskFirst = false,
}: {
  words: FrontPageWords;
  language: string;
  registerPath: string;
  pricingPath: string;
  founding: string | null;
  forceAskFirst?: boolean;
}) {
  const phone = usePhoneWidth();
  const leadRef = useRef<HTMLDivElement>(null);
  const supportsRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const askFirst = useAskFirst(leadRef, supportsRef, askRef, language, phone || forceAskFirst);
  const ask = (
    <div key="ask" ref={askRef} className="fp-ask">
      <div className="fp-ask-buttons">
        <Link className="button button-primary fp-ask-button" to={registerPath}>
          {words.getStarted}
        </Link>
        <Link className="button fp-ask-button" to={pricingPath}>
          {words.pricing}
        </Link>
      </div>
      {founding != null && <p className="fp-founding">{founding}</p>}
    </div>
  );
  const supports = (
    <div key="supports" ref={supportsRef} className="fp-supports">
      {words.supports.map(({ heading, proof }) => (
        <section key={heading} className="fp-support">
          <h2>{heading}</h2>
          <p>{proof}</p>
        </section>
      ))}
    </div>
  );

  return (
    <main id="content" className="fp-main">
      <div ref={leadRef} className="fp-lead">
        <h1 className="fp-headline">{words.headline}</h1>
        <p className="fp-line">{words.line}</p>
      </div>
      {askFirst ? [ask, supports] : [supports, ask]}
      <section className="fp-second">
        <h2>{words.secondHeading}</h2>
        <ul>
          {words.secondOrder.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
