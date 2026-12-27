import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { CreateWalk as ProductWalk } from '../components/CreateWalk.tsx';
import { keepFocusIn } from '../dialogFocus.ts';
import { LayersContext } from '../layers.ts';
import { type DemoWalk, SAMPLE_CURRENCIES, sampleSend } from './createOrg.ts';
import { ManagedBanner } from './managed.tsx';
import { NotAvailableWalk } from './NotAvailableWalk.tsx';
import { SAMPLE } from './rules.ts';
import { TermsReady } from './TermsReady.tsx';
import { termsAskOf, termsModeOf, termsNameOf } from './termsAtFounding.ts';
import '../components/createWalk.css';

/** The product's walk on the demo's sample: its countries and its send, or sc-563's refusal in its place; with `?terms=`, step 3 is sc-150522's, drawn alone. On sc-150613's refused-country path the demo draws steps 1 and 2 and step 3 is sc-150522's with no line, so step 2 never opens without the line. */
export function CreateWalk({
  start,
  onClose,
  onCreated,
}: {
  start: DemoWalk;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { host } = useContext(LayersContext);
  const [params] = useSearchParams();
  const terms = termsModeOf(params.get('terms'));
  const [handed, setHanded] = useState<DemoWalk | null>(null);
  const [back, setBack] = useState<DemoWalk | null>(null);

  if (start.managed === true)
    return host == null ? null : createPortal(<Managed onClose={onClose} />, host);

  if (start.notAvailable != null) {
    if (handed != null)
      return (
        <TermsReady
          start={handed}
          terms="unpublished"
          asksDiscard
          onClose={onClose}
          onCreated={onCreated}
          onBack={() => {
            setBack({ ...handed, step: 2, inList: true });
            setHanded(null);
          }}
        />
      );

    return (
      <NotAvailableWalk
        start={back ?? start}
        opening={back == null ? start.notAvailable : 'back'}
        onClose={onClose}
        onHand={setHanded}
      />
    );
  }

  if (terms != null && start.step === 3)
    return (
      <TermsReady
        start={{ ...start, name: termsNameOf(params.get('terms')) }}
        terms={terms}
        ask={termsAskOf(params.get('terms'))}
        onClose={onClose}
        onCreated={onCreated}
      />
    );

  return (
    <ProductWalk
      start={start}
      email={SAMPLE.email}
      currencies={SAMPLE_CURRENCIES}
      terms={null}
      create={sampleSend}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

/** sc-563 is not in the API yet, so only the demo refuses the walk: the banner in the first step's place, and Close. */
function Managed({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const title = t('createOrganisation.title');

  useLayoutEffect(() => {
    panel.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const keys = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab' && panel.current != null) keepFocusIn(panel.current, event);
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [onClose]);

  return (
    <>
      <button
        type="button"
        className="dialog-scrim"
        tabIndex={-1}
        aria-label="Close"
        onClick={onClose}
      />
      <div
        ref={panel}
        className="cw-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-describedby={`${id}-managed`}
        tabIndex={-1}
      >
        <div className="cw-side">
          <div className="cw-body">
            <h1 className="cw-question">{title}</h1>
            <div id={`${id}-managed`}>
              <ManagedBanner />
            </div>
          </div>
          <div className="cw-foot">
            <button type="button" className="cw-button" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
