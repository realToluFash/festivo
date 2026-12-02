import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { useDialogKeys } from '../dialogFocus.ts';
import {
  CUE_CLOCK,
  CUE_LINK_WORDS as W,
  type Owner,
  cueLinkOf,
  cueTime,
  ownersOf,
  previewAt,
  slugOf,
} from './cueLinks.ts';
import type { CuesStart, Item } from './schedule.ts';
import { useLoad } from './useDataControl.ts';
import './showOnScreen.css';

interface Said {
  words: string;
  copied: boolean;
}

const SAMPLE = 'kemi adebayo';
const SAMPLE_NAME = 'Kemi Adebayo';

/** sc-3896's Cue links: one link per owner, each with Copy cue link, Preview as and Replace link, as Show on a screen does for places. */
export function CueLinks({
  start,
  items,
  onClose,
}: {
  start: CuesStart;
  items: readonly Item[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const owners = ownersOf(items);
  const [rounds, setRounds] = useState<Record<string, number>>(
    start === 'replaced' ? { [SAMPLE]: 1 } : {},
  );
  const [asking, setAsking] = useState<string | null>(start === 'replace' ? SAMPLE : null);
  const [said, setSaid] = useState<Said | null>(() => {
    if (start === 'replaced') return { words: W.replacedSaid(SAMPLE_NAME), copied: true };
    if (start === 'refused') return { words: W.copyRefused(SAMPLE_NAME), copied: false };
    if (start === 'replaceFailed') return { words: W.notReplaced(SAMPLE_NAME), copied: false };

    return null;
  });
  const [load, retry] = useLoad(
    start === 'loading' ? 'loading' : start === 'failed' ? 'failed' : 'loaded',
  );

  useDialogKeys(dialog, onClose, false);
  const keep = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (start === 'replaceFailed') document.getElementById(`${idOf(SAMPLE)}-replace`)?.focus();
    else title.current?.focus();
    if (start === 'refused') selectLink(SAMPLE);
  }, [start]);
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (asking != null) keep.current?.focus();
    else if (asked.current != null)
      document.getElementById(`${idOf(asked.current)}-replace`)?.focus();
    asked.current = asking;
  }, [asking]);

  function copy(owner: Owner) {
    const done = () => setSaid({ words: W.copied(owner.name), copied: true });
    const refused = () => {
      setSaid({ words: W.copyRefused(owner.name), copied: false });
      selectLink(owner.key);
    };

    if (navigator.clipboard == null) refused();
    else navigator.clipboard.writeText(cueLinkOf(owner.key, rounds[owner.key])).then(done, refused);
  }

  function replace(owner: Owner) {
    setRounds({ ...rounds, [owner.key]: (rounds[owner.key] ?? 0) + 1 });
    setAsking(null);
    setSaid({ words: W.replacedSaid(owner.name), copied: true });
  }

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialog}
        className="dialog ss-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cl-title"
        aria-describedby="cl-line"
      >
        <div className="dialog-heading">
          <h2 id="cl-title" ref={title} tabIndex={-1}>
            {W.title}
          </h2>
          <p id="cl-line" className="ss-line">
            {W.line}
          </p>
        </div>
        {load === 'loading' && (
          <ul className="ss-rows skeleton-rows" aria-hidden="true">
            {[0, 1, 2, 3].map((at) => (
              <li key={at} className="skeleton-row skeleton-row-76">
                <span className="skeleton-row-bars">
                  <span className="skeleton-bar skeleton-bar-first" />
                  <span className="skeleton-bar skeleton-bar-second" />
                </span>
              </li>
            ))}
          </ul>
        )}
        {load === 'loaded' && (
          <ul className="ss-rows">
            {owners.map((owner) => {
              const round = rounds[owner.key] ?? 0;
              const id = idOf(owner.key);

              return (
                <li key={owner.key} className="ss-row" aria-labelledby={id}>
                  <div className="ss-what">
                    <h3 id={id} className="ss-place" dir="auto">
                      {owner.name}
                    </h3>
                    <p id={`${id}-link`} className="ss-link">
                      {cueLinkOf(owner.key, round)}
                    </p>
                    {round > 0 && (
                      <p className="ss-replaced">
                        <Glyph name="tick" size={15} weight={2.6} />
                        {W.replacedAt(cueTime(CUE_CLOCK, 'en'))}
                      </p>
                    )}
                  </div>
                  {asking === owner.key ? (
                    <div className="ss-ask" role="group" aria-labelledby={`${id}-ask`}>
                      <p id={`${id}-ask`} className="ss-ask-title">
                        {W.replaceTitle(owner.name)}
                      </p>
                      <p className="ss-line">{W.replaceBody}</p>
                      <div className="ss-acts">
                        <button
                          type="button"
                          className="link-button"
                          ref={keep}
                          onClick={() => setAsking(null)}
                        >
                          {W.keep}
                        </button>
                        <button
                          type="button"
                          className="gs-pill is-secondary"
                          onClick={() => replace(owner)}
                        >
                          {W.replace}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ss-acts cl-acts">
                      <button
                        type="button"
                        className="gs-pill is-secondary"
                        onClick={() => copy(owner)}
                      >
                        <Glyph name="copy" size={16} weight={2.2} />
                        {W.copy}
                      </button>
                      <Link className="gs-pill is-secondary" to={previewAt(slugOf(owner.key))}>
                        <Glyph name="eye" size={16} weight={2.2} />
                        {W.preview(owner.name)}
                      </Link>
                      <button
                        type="button"
                        id={`${id}-replace`}
                        className="gs-pill is-secondary"
                        onClick={() => {
                          setSaid(null);
                          setAsking(owner.key);
                        }}
                      >
                        {W.replace}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="ss-status">
          <p className={saidClass(load, said)} role="status">
            {load === 'loading' && W.loading}
            {load === 'failed' && W.notLoaded}
            {load === 'loaded' && said != null && (
              <>
                {said.copied && <Glyph name="tick" size={17} weight={2.6} />}
                {said.words}
              </>
            )}
          </p>
          {load === 'failed' && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                retry();
                title.current?.focus();
              }}
            >
              {W.tryAgain}
            </button>
          )}
        </div>
        <div className="dialog-actions">
          <button type="button" className="gs-pill is-secondary" onClick={onClose}>
            {W.close}
          </button>
        </div>
      </div>
    </>
  );
}

function idOf(key: string): string {
  return `cl-${slugOf(key)}`;
}

function saidClass(load: 'loaded' | 'loading' | 'failed', said: Said | null): string {
  if (load === 'loading') return 'ss-said is-quiet';
  if (load === 'failed' || said?.copied === false) return 'ss-said is-ink';

  return 'ss-said';
}

/** A refused clipboard leaves the link selected, so Ctrl+C or Command+C copies it (as Show on a screen does). */
function selectLink(key: string) {
  const link = document.getElementById(`${idOf(key)}-link`);
  const selection = window.getSelection();

  if (link == null || selection == null) return;
  const range = document.createRange();

  range.selectNodeContents(link);
  selection.removeAllRanges();
  selection.addRange(range);
}
