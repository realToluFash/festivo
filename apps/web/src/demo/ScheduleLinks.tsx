import i18next from 'i18next';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { useDialogKeys } from '../dialogFocus.ts';
import { crewLinkOf, crewPreviewAt } from './crewLinks.ts';
import {
  CUE_CLOCK,
  type CueLang,
  cueLinkOf,
  cueTime,
  langOf,
  ownersOf,
  previewAt,
  slugOf,
} from './cueLinks.ts';
import { type CuesStart, HOME_READER, type Item } from './schedule.ts';
import { useLoad } from './useDataControl.ts';
import './showOnScreen.css';
import '../routes/app/events/scheduleLinks.css';

interface Said {
  words: string;
  copied: boolean;
}

const CREW = 'crew-link';
const SAMPLE = 'kemi adebayo';
const SAMPLE_NAME = 'Kemi Adebayo';

function opensOn(start: CuesStart, lang: CueLang): Said | null {
  const t = i18next.getFixedT(lang);
  const name = SAMPLE_NAME;
  const opens: Partial<Record<CuesStart, Said>> = {
    replaced: { words: t('cueLinks.replacedSaid', { name }), copied: true },
    refused: { words: t('cueLinks.copyRefused', { name }), copied: false },
    replaceFailed: { words: t('cueLinks.replaceFailed', { name }), copied: false },
    crewCopied: { words: t('crewLink.copied'), copied: true },
    crewReplaced: { words: t('crewLink.replacedSaid'), copied: true },
    crewRefused: { words: t('crewLink.copyRefused'), copied: false },
    crewReplaceFailed: { words: t('crewLink.replaceFailed'), copied: false },
  };

  return opens[start] ?? null;
}

/** One dialog for both kinds of link: the crew link to the whole order (sc-212706), then sc-3896's cue link for each owner. */
export function ScheduleLinks({
  start,
  items,
  locale,
  onClose,
}: {
  start: CuesStart;
  items: readonly Item[];
  locale: string;
  onClose: () => void;
}) {
  const lang = langOf(locale);
  const previewLocale = locale === HOME_READER.locale ? undefined : locale;
  const t = i18next.getFixedT(lang);
  const dialog = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const owners = ownersOf(items);
  const [rounds, setRounds] = useState<Record<string, number>>(
    start === 'replaced' ? { [SAMPLE]: 1 } : start === 'crewReplaced' ? { [CREW]: 1 } : {},
  );
  const [asking, setAsking] = useState<string | null>(
    start === 'replace' ? SAMPLE : start === 'crewReplace' ? CREW : null,
  );
  const [said, setSaid] = useState<Said | null>(opensOn(start, lang));
  const [load, retry] = useLoad(
    start === 'loading' ? 'loading' : start === 'failed' ? 'failed' : 'loaded',
  );

  useDialogKeys(dialog, onClose, false);
  const keep = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (start === 'replaceFailed') document.getElementById(`${idOf(SAMPLE)}-replace`)?.focus();
    else if (start === 'crewReplaceFailed')
      document.getElementById(`${idOf(CREW)}-replace`)?.focus();
    else if (start !== 'replace' && start !== 'crewReplace') title.current?.focus();
    if (start === 'refused') selectLink(SAMPLE);
    if (start === 'crewRefused') selectLink(CREW);
  }, [start]);
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (asking != null) keep.current?.focus();
    else if (asked.current != null)
      document.getElementById(`${idOf(asked.current)}-replace`)?.focus();
    asked.current = asking;
  }, [asking]);

  function copy(key: string, link: string, copied: string, refusal: string) {
    const refused = () => {
      setSaid({ words: refusal, copied: false });
      selectLink(key);
    };

    if (navigator.clipboard == null) refused();
    else
      navigator.clipboard
        .writeText(link)
        .then(() => setSaid({ words: copied, copied: true }), refused);
  }

  function ask(key: string) {
    setSaid(null);
    setAsking(key);
  }

  function replace(key: string, words: string) {
    setRounds({ ...rounds, [key]: (rounds[key] ?? 0) + 1 });
    setAsking(null);
    setSaid({ words, copied: true });
  }

  const crewRound = rounds[CREW] ?? 0;
  const crewLink = crewLinkOf(crewRound);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialog}
        className="dialog ss-dialog cr-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cl-title"
        lang={lang}
      >
        <div className="dialog-heading">
          <h2 id="cl-title" ref={title} tabIndex={-1}>
            {t('scheduleLinks.open')}
          </h2>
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
          <section className="cr-section" aria-labelledby={idOf(CREW)}>
            <h3 id={idOf(CREW)} className="cr-heading">
              {t('crewLink.title')}
            </h3>
            <p id="cr-warning" className="cr-warning">
              <Glyph name="alert" size={18} weight={2.2} />
              {t('crewLink.warning')}
            </p>
            <div className="ss-rows">
              <div className="ss-row">
                <LinkLine id={idOf(CREW)} lang={lang} link={crewLink} replaced={crewRound > 0} />
                {asking === CREW ? (
                  <ReplaceAsk
                    id={idOf(CREW)}
                    lang={lang}
                    title={t('crewLink.replaceTitle')}
                    body={t('crewLink.replaceBody')}
                    keep={keep}
                    onKeep={() => setAsking(null)}
                    onReplace={() => replace(CREW, t('crewLink.replacedSaid'))}
                  />
                ) : (
                  <div className="ss-acts cr-acts">
                    <button
                      type="button"
                      className="gs-pill is-secondary"
                      aria-describedby="cr-warning"
                      onClick={() =>
                        copy(CREW, crewLink, t('crewLink.copied'), t('crewLink.copyRefused'))
                      }
                    >
                      <Glyph name="copy" size={16} weight={2.2} />
                      {t('crewLink.copy')}
                    </button>
                    <Link
                      className="gs-pill is-secondary"
                      to={crewPreviewAt(previewLocale == null ? '' : `locale=${previewLocale}`)}
                    >
                      <Glyph name="eye" size={16} weight={2.2} />
                      {t('crewLink.preview')}
                    </Link>
                    <button
                      type="button"
                      id={`${idOf(CREW)}-replace`}
                      className="gs-pill is-secondary"
                      onClick={() => ask(CREW)}
                    >
                      {t('cueLinks.replace')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
        {load === 'loaded' && owners.length > 0 && (
          <section className="cr-section" aria-labelledby="cr-cues">
            <h3 id="cr-cues" className="cr-heading">
              {t('cueLinks.title')}
            </h3>
            <p className="ss-line">{t('cueLinks.line')}</p>
            <ul className="ss-rows">
              {owners.map((owner) => {
                const round = rounds[owner.key] ?? 0;
                const id = idOf(owner.key);

                return (
                  <li key={owner.key} className="ss-row" aria-labelledby={id}>
                    <LinkLine
                      id={id}
                      lang={lang}
                      link={cueLinkOf(owner.key, round)}
                      replaced={round > 0}
                    >
                      <h4 id={id} className="ss-place" dir="auto">
                        {owner.name}
                      </h4>
                    </LinkLine>
                    {asking === owner.key ? (
                      <ReplaceAsk
                        id={id}
                        lang={lang}
                        title={t('cueLinks.replaceTitle', { name: owner.name })}
                        body={t('cueLinks.replaceBody')}
                        keep={keep}
                        onKeep={() => setAsking(null)}
                        onReplace={() =>
                          replace(owner.key, t('cueLinks.replacedSaid', { name: owner.name }))
                        }
                      />
                    ) : (
                      <div className="ss-acts cr-acts">
                        <button
                          type="button"
                          className="gs-pill is-secondary"
                          onClick={() =>
                            copy(
                              owner.key,
                              cueLinkOf(owner.key, round),
                              t('cueLinks.copied', { name: owner.name }),
                              t('cueLinks.copyRefused', { name: owner.name }),
                            )
                          }
                        >
                          <Glyph name="copy" size={16} weight={2.2} />
                          {t('cueLinks.copy')}
                        </button>
                        <Link
                          className="gs-pill is-secondary"
                          to={previewAt(slugOf(owner.key), undefined, previewLocale)}
                        >
                          <Glyph name="eye" size={16} weight={2.2} />
                          {t('cueLinks.preview', { name: owner.name })}
                        </Link>
                        <button
                          type="button"
                          id={`${id}-replace`}
                          className="gs-pill is-secondary"
                          onClick={() => ask(owner.key)}
                        >
                          {t('cueLinks.replace')}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div className="cr-foot">
          <div className="ss-status cr-status">
            <p className={saidClass(load, said)} role="status">
              {load === 'loading' && t('scheduleLinks.loading')}
              {load === 'failed' && t('scheduleLinks.failed')}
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
                {t('cueLinks.tryAgain')}
              </button>
            )}
          </div>
          <div className="dialog-actions cr-close">
            <button type="button" className="gs-pill is-secondary" onClick={onClose}>
              {t('cueLinks.close')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function LinkLine({
  id,
  lang,
  link,
  replaced,
  children,
}: {
  id: string;
  lang: CueLang;
  link: string;
  replaced: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="ss-what">
      {children}
      <p id={`${id}-link`} className="ss-link">
        {link}
      </p>
      {replaced && (
        <p className="ss-replaced">
          <Glyph name="tick" size={15} weight={2.6} />
          {i18next.getFixedT(lang)('cueLinks.replacedAt', { time: cueTime(CUE_CLOCK, lang) })}
        </p>
      )}
    </div>
  );
}

function ReplaceAsk({
  id,
  lang,
  title,
  body,
  keep,
  onKeep,
  onReplace,
}: {
  id: string;
  lang: CueLang;
  title: string;
  body: string;
  keep: RefObject<HTMLButtonElement | null>;
  onKeep: () => void;
  onReplace: () => void;
}) {
  return (
    <div className="ss-ask" role="group" aria-labelledby={`${id}-ask`}>
      <p id={`${id}-ask`} className="ss-ask-title">
        {title}
      </p>
      <p className="ss-line">{body}</p>
      <div className="ss-acts">
        <button type="button" className="link-button" ref={keep} onClick={onKeep}>
          {i18next.getFixedT(lang)('cueLinks.keep')}
        </button>
        <button type="button" className="gs-pill is-secondary" onClick={onReplace}>
          {i18next.getFixedT(lang)('cueLinks.replace')}
        </button>
      </div>
    </div>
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
