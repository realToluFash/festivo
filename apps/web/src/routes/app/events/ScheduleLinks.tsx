import { ApiError, type CrewLink, type CueLink } from '@soirely/api-client';
import { formatWallClock, wallOfZoned } from '@soirely/domain';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { dateLocale } from '../../../i18n/index.ts';
import './showOnScreen.css';
import './scheduleLinks.css';

interface Said {
  words: string;
  done: boolean;
}

interface Links {
  crew: CrewLink;
  cues: CueLink[];
}

type Load = { kind: 'loading' } | { kind: 'failed' } | ({ kind: 'loaded' } & Links);

const CREW = 'cl-crew';

/** One dialog for both kinds of link: the crew link to the whole order (sc-212706), then a cue link for each owner (sc-3896). */
export function ScheduleLinks({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [round, setRound] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const previews = `/app/events/${encodeURIComponent(eventId)}/schedule`;

  useDialogKeys(dialog, onClose, false);

  useEffect(() => {
    title.current?.focus();
  }, []);

  useEffect(() => {
    let current = true;

    readLinks(eventId).then(
      (links) => {
        if (current) setLoad({ kind: 'loaded', ...links });
      },
      () => {
        if (current) setLoad({ kind: 'failed' });
      },
    );

    return () => {
      current = false;
    };
  }, [eventId, round]);

  const asked = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (asking != null) document.getElementById(`${asking}-keep`)?.focus();
    else if (asked.current != null) document.getElementById(`${asked.current}-replace`)?.focus();
    asked.current = asking;
  }, [asking]);

  function tryAgain() {
    setLoad({ kind: 'loading' });
    setRound((was) => was + 1);
    title.current?.focus();
  }

  function copy(id: string, address: string, copied: string, refusal: string) {
    const refused = () => {
      setSaid({ words: refusal, done: false });
      selectLink(id);
    };

    if (navigator.clipboard == null) refused();
    else
      navigator.clipboard
        .writeText(address)
        .then(() => setSaid({ words: copied, done: true }), refused);
  }

  function replace(
    ask: Promise<Partial<Links>>,
    tokenOf: (links: Links) => string | undefined,
    replaced: string,
    refusal: string,
  ) {
    const before = load.kind === 'loaded' ? tokenOf(load) : undefined;
    const settle = (said: Said | null) => {
      setReplacing(false);
      setAsking(null);
      setSaid(said);
    };

    setReplacing(true);
    ask.then(
      (answer) => {
        setLoad((was) => (was.kind === 'loaded' ? { ...was, ...answer } : was));
        settle({ words: replaced, done: true });
      },
      (error: unknown) => {
        if (refusedByApi(error)) {
          settle({ words: refusal, done: false });
          return;
        }

        readLinks(eventId).then(
          (links) => {
            const now = tokenOf(links);
            const done = now != null && now !== before;

            setLoad({ kind: 'loaded', ...links });
            settle({ words: done ? replaced : refusal, done });
          },
          () => {
            setLoad({ kind: 'failed' });
            settle(null);
            title.current?.focus();
          },
        );
      },
    );
  }

  const row = (id: string) => ({
    id,
    asking: asking === id,
    replacing,
    onAsk: () => {
      setSaid(null);
      setAsking(id);
    },
    onKeep: () => setAsking(null),
  });

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialog}
        className="dialog ss-dialog cr-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cl-title"
      >
        <div className="dialog-heading">
          <h2 id="cl-title" ref={title} tabIndex={-1}>
            {t('scheduleLinks.open')}
          </h2>
        </div>
        {load.kind === 'loading' && (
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
        {load.kind === 'loaded' && (
          <section className="cr-section" aria-labelledby={CREW}>
            <h3 id={CREW} className="cr-heading">
              {t('crewLink.title')}
            </h3>
            <p id="cr-warning" className="cr-warning">
              <Glyph name="alert" size={18} weight={2.2} />
              {t('crewLink.warning')}
            </p>
            <div className="ss-rows">
              <div className="ss-row">
                <LinkRow
                  {...row(CREW)}
                  address={addressOf('crew', load.crew.token)}
                  replacedAt={load.crew.replacedAt}
                  copy={t('crewLink.copy')}
                  copyDescribedBy="cr-warning"
                  preview={t('crewLink.preview')}
                  previewTo={`${previews}/crew`}
                  askTitle={t('crewLink.replaceTitle')}
                  askBody={t('crewLink.replaceBody')}
                  onCopy={() =>
                    copy(
                      CREW,
                      addressOf('crew', load.crew.token),
                      t('crewLink.copied'),
                      t('crewLink.copyRefused'),
                    )
                  }
                  onReplace={() =>
                    replace(
                      api.replaceCrewLink(eventId).then((crew) => ({ crew })),
                      ({ crew }) => crew.token,
                      t('crewLink.replacedSaid'),
                      t('crewLink.replaceFailed'),
                    )
                  }
                />
              </div>
            </div>
          </section>
        )}
        {load.kind === 'loaded' && load.cues.length > 0 && (
          <section className="cr-section" aria-labelledby="cr-cues">
            <h3 id="cr-cues" className="cr-heading">
              {t('cueLinks.title')}
            </h3>
            <p className="ss-line">{t('cueLinks.line')}</p>
            <ul className="ss-rows">
              {load.cues.map(({ owner: name, token, replacedAt }) => {
                const id = `cl-owner-${encodeURIComponent(name)}`;

                return (
                  <li key={name} className="ss-row" aria-labelledby={id}>
                    <LinkRow
                      {...row(id)}
                      address={addressOf('c', token)}
                      replacedAt={replacedAt}
                      copy={t('cueLinks.copy')}
                      preview={t('cueLinks.preview', { name })}
                      previewTo={`${previews}/cues/${encodeURIComponent(name)}`}
                      askTitle={t('cueLinks.replaceTitle', { name })}
                      askBody={t('cueLinks.replaceBody')}
                      onCopy={() =>
                        copy(
                          id,
                          addressOf('c', token),
                          t('cueLinks.copied', { name }),
                          t('cueLinks.copyRefused', { name }),
                        )
                      }
                      onReplace={() =>
                        replace(
                          api.replaceCueLink(eventId, name).then((cues) => ({ cues })),
                          ({ cues }) => cues.find(({ owner }) => owner === name)?.token,
                          t('cueLinks.replacedSaid', { name }),
                          t('cueLinks.replaceFailed', { name }),
                        )
                      }
                    >
                      <h4 id={id} className="ss-place" dir="auto">
                        {name}
                      </h4>
                    </LinkRow>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div className="cr-foot">
          <div className="ss-status cr-status">
            <p className={saidClass(load.kind, said)} role="status">
              {load.kind === 'loading' && t('scheduleLinks.loading')}
              {load.kind === 'failed' && t('scheduleLinks.failed')}
              {load.kind === 'loaded' && said != null && (
                <>
                  {said.done && <Glyph name="tick" size={17} weight={2.6} />}
                  {said.words}
                </>
              )}
            </p>
            {load.kind === 'failed' && (
              <button type="button" className="link-button" onClick={tryAgain}>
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

/** A link with its three acts; Replace link asks in their place, with Keep this link focused. */
function LinkRow({
  id,
  address,
  replacedAt,
  copy,
  copyDescribedBy,
  preview,
  previewTo,
  askTitle,
  askBody,
  asking,
  replacing,
  onCopy,
  onAsk,
  onKeep,
  onReplace,
  children,
}: {
  id: string;
  address: string;
  replacedAt: string | null;
  copy: string;
  copyDescribedBy?: string;
  preview: string;
  previewTo: string;
  askTitle: string;
  askBody: string;
  asking: boolean;
  replacing: boolean;
  onCopy: () => void;
  onAsk: () => void;
  onKeep: () => void;
  onReplace: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="ss-what">
        {children}
        <p id={`${id}-link`} className="ss-link">
          {address}
        </p>
        {replacedAt != null && (
          <p className="ss-replaced">
            <Glyph name="tick" size={15} weight={2.6} />
            {t('cueLinks.replacedAt', {
              time: formatWallClock(wallOfZoned(replacedAt), dateLocale()),
            })}
          </p>
        )}
      </div>
      {asking ? (
        <div className="ss-ask" role="group" aria-labelledby={`${id}-ask`}>
          <p id={`${id}-ask`} className="ss-ask-title">
            {askTitle}
          </p>
          <p className="ss-line">{askBody}</p>
          <div className="ss-acts">
            <button type="button" id={`${id}-keep`} className="link-button" onClick={onKeep}>
              {t('cueLinks.keep')}
            </button>
            <button
              type="button"
              className="gs-pill is-secondary"
              disabled={replacing}
              onClick={onReplace}
            >
              {t('cueLinks.replace')}
            </button>
          </div>
        </div>
      ) : (
        <div className="ss-acts cr-acts">
          <button
            type="button"
            className="gs-pill is-secondary"
            aria-describedby={copyDescribedBy}
            onClick={onCopy}
          >
            <Glyph name="copy" size={16} weight={2.2} />
            {copy}
          </button>
          <Link className="gs-pill is-secondary" to={previewTo}>
            <Glyph name="eye" size={16} weight={2.2} />
            {preview}
          </Link>
          <button
            type="button"
            id={`${id}-replace`}
            className="gs-pill is-secondary"
            onClick={onAsk}
          >
            {t('cueLinks.replace')}
          </button>
        </div>
      )}
    </>
  );
}

async function readLinks(eventId: string): Promise<Links> {
  const [crew, cues] = await Promise.all([api.crewLink(eventId), api.cueLinks(eventId)]);

  return { crew, cues };
}

/** A lost answer or a 5xx, which a proxy may send, does not say whether the link was replaced. */
function refusedByApi(error: unknown): boolean {
  return error instanceof ApiError && error.status < 500;
}

/** The address its reader opens in their own browser, on this web's own origin. */
function addressOf(page: 'crew' | 'c', token: string): string {
  return `${window.location.origin}/${page}/${token}`;
}

function saidClass(load: Load['kind'], said: Said | null): string {
  if (load === 'loading') return 'ss-said is-quiet';
  if (load === 'failed' || said?.done === false) return 'ss-said is-ink';

  return 'ss-said';
}

/** A refused clipboard leaves the link selected, so Ctrl+C or Command+C copies it (as Show on a screen does). */
function selectLink(id: string) {
  const link = document.getElementById(`${id}-link`);
  const selection = window.getSelection();

  if (link == null || selection == null) return;
  const range = document.createRange();

  range.selectNodeContents(link);
  selection.removeAllRanges();
  selection.addRange(range);
}
