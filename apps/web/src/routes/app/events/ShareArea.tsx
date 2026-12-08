import {
  ApiError,
  type OrganisationEvent,
  SHARE_PASSPHRASE_FEWEST,
  SHARE_PASSPHRASE_MOST,
  SHARE_SCOPES,
  type ShareLink,
  type ShareLinks,
  type ShareScope,
  type VendorCategory,
} from '@soirely/api-client';
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Head, Tag, TextAction } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { useZoneCity } from '../../../zoneCities.ts';
import { Loading } from './BudgetArea.tsx';
import { AskInRow, BudgetRow, Rows } from './QuoteParts.tsx';
import { budgetPath } from './quotesArea.ts';
import {
  BLANK_SHARE,
  SHARE_FIELDS,
  blankFor,
  type ShareDraft,
  type ShareField,
  type ShareProblems,
  linkLine,
  sentShare,
  serverProblems,
  shareProblems,
  shareUrl,
  titleInSentence,
  titleOf,
} from './shareArea.ts';
import { MovedHere } from './MovedHere.tsx';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './budget.css';
import './quotes.css';
import './shareLinks.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; links: ShareLinks };

interface Made {
  link: ShareLink;
  url: string;
}

type Copy = 'copied' | 'refused' | null;

/** Budget › Share at a desk (sc-94), as Budget-A-Share draws it: the event's links as rows, Create a link in place beside them. */
export function ShareArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const locale = dateLocale();
  const home = budgetPath(event.id);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<ShareDraft>(BLANK_SHARE);
  const [problems, setProblems] = useState<ShareProblems>({});
  const [sending, setSending] = useState(false);
  const [notCreated, setNotCreated] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const [copy, setCopy] = useState<Copy>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [notRevoked, setNotRevoked] = useState<string | null>(null);
  const [want, setWant] = useState<{ at: string; n: number } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const ids = useId();

  usePageTitle(pageTitle(t, [t('shareLinks.title'), t('budget.title'), event.name]));

  useEffect(() => {
    let current = true;

    api.shareLinks(event.id).then(
      (links) => {
        if (!current) return;
        setLoad({ kind: 'loaded', links });
        setDraft(blankFor(links.payers));
      },
      () => {
        if (current) setLoad({ kind: 'failed' });
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt]);

  useEffect(() => {
    if (want == null) return;
    const to = page.current?.querySelector<HTMLElement>(`[data-focus="${want.at}"]`);
    to?.focus();
    if (want.at === 'link' && to instanceof HTMLInputElement) to.select();
  }, [want]);

  const focus = useCallback((at: string) => setWant((was) => ({ at, n: (was?.n ?? 0) + 1 })), []);

  if (load.kind !== 'loaded')
    return (
      <Frame event={event} home={home} bell={desk.bell}>
        {load.kind === 'loading' ? (
          <Loading />
        ) : (
          <>
            <p className="desk-line is-ink">{t('shareLinks.failed')}</p>
            <TextAction
              label={t('budget.tryAgain')}
              onClick={() => {
                setLoad({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            />
          </>
        )}
      </Frame>
    );

  const links = load.links;

  function change(next: Partial<ShareDraft>): void {
    setDraft((was) => {
      const typed = { ...was, ...next };
      const still = shareProblems(t, typed, links.today);
      setProblems((had) =>
        Object.fromEntries(
          Object.entries(had).filter(([field]) => still[field as ShareField] != null),
        ),
      );

      return typed;
    });
  }

  function create(submitted: FormEvent): void {
    submitted.preventDefault();
    if (sending) return;
    const found = shareProblems(t, draft, links.today);

    if (Object.keys(found).length > 0) {
      setProblems(found);
      focus(firstWrong(found));
      return;
    }

    setSending(true);
    setNotCreated(false);
    api.createShareLink(event.id, sentShare(draft)).then(
      (answer) => {
        setSending(false);
        setLoad({ kind: 'loaded', links: { ...links, links: [answer.link, ...links.links] } });
        setMade({ link: answer.link, url: shareUrl(answer.token) });
        setDraft(blankFor(links.payers));
        setProblems({});
        setCopy(null);
        focus('created');
      },
      (error: unknown) => {
        setSending(false);
        const refused =
          error instanceof ApiError && error.status === 422
            ? serverProblems(t, error.problem.violations ?? [])
            : {};

        if (Object.keys(refused).length > 0) {
          setProblems(refused);
          focus(firstWrong(refused));
        } else {
          setNotCreated(true);
        }
      },
    );
  }

  function revoke(link: ShareLink): void {
    setNotRevoked(null);
    api.revokeShareLink(event.id, link.id).then(
      (revoked) => {
        setAsking(null);
        setLoad({
          kind: 'loaded',
          links: {
            ...links,
            links: links.links.map((one) => (one.id === revoked.id ? revoked : one)),
          },
        });
        focus(`row-${link.id}`);
      },
      () => setNotRevoked(link.id),
    );
  }

  function startOver(): void {
    setMade(null);
    setCopy(null);
    setDraft(blankFor(links.payers));
    setProblems({});
    setNotCreated(false);
    focus('scope');
  }

  return (
    <Frame event={event} home={home} bell={desk.bell}>
      <div ref={page} className="share">
        <div className="bt-title-row">
          <h1 className="bt-title" tabIndex={-1}>
            {t('shareLinks.title')}
          </h1>
          <div className="bt-title-actions">
            <TextAction label={t('shareLinks.createALink')} before="plus" onClick={startOver} />
          </div>
        </div>
        <p className="desk-line">{t('shareLinks.intro')}</p>
        <div className="ev-columns">
          <div className="ev-left">
            {links.links.length === 0 ? (
              <p className="share-none">{t('shareLinks.noLinks')}</p>
            ) : (
              <Rows>
                {links.links.map((one) => (
                  <li key={one.id} className="share-row" tabIndex={-1} data-focus={`row-${one.id}`}>
                    <BudgetRow
                      title={titleOf(t, one)}
                      tag={
                        <Tag
                          kind={one.live ? 'yes' : 'ended'}
                          word={one.live ? t('shareLinks.live') : t('shareLinks.ended')}
                        />
                      }
                      lines={[linkLine(t, one, links.today, links.timeZone, locale)]}
                      lit={one.id === made?.link.id}
                      end={
                        one.live && asking !== one.id ? (
                          <button
                            type="button"
                            className="desk-text is-red"
                            data-focus={`revoke-${one.id}`}
                            onClick={() => {
                              setNotRevoked(null);
                              setAsking(one.id);
                            }}
                          >
                            {t('shareLinks.revoke')}
                          </button>
                        ) : undefined
                      }
                    />
                    {asking === one.id && (
                      <AskInRow
                        question={t('shareLinks.revokeAsk', { title: titleInSentence(t, one) })}
                        go={t('shareLinks.revoke')}
                        problem={notRevoked === one.id ? t('shareLinks.notRevoked') : null}
                        onKeep={() => {
                          setAsking(null);
                          focus(`revoke-${one.id}`);
                        }}
                        onGo={() => revoke(one)}
                      />
                    )}
                  </li>
                ))}
              </Rows>
            )}
          </div>
          <div className="ev-right">
            {made == null ? (
              <section className="bt-pane" aria-label={t('shareLinks.createALink')}>
                <CreateForm
                  id={ids}
                  links={links}
                  draft={draft}
                  problems={problems}
                  sending={sending}
                  notCreated={notCreated}
                  onChange={change}
                  onCreate={create}
                />
              </section>
            ) : (
              <section className="bt-pane" aria-label={t('shareLinks.linkCreated')}>
                <Created
                  made={made}
                  copy={copy}
                  onCopy={() => {
                    const refused = () => {
                      setCopy('refused');
                      focus('link');
                    };
                    if (navigator.clipboard == null) refused();
                    else
                      navigator.clipboard
                        .writeText(made.url)
                        .then(() => setCopy('copied'), refused);
                  }}
                  onDone={() => {
                    const id = made.link.id;
                    setMade(null);
                    setCopy(null);
                    focus(`row-${id}`);
                  }}
                />
              </section>
            )}
          </div>
        </div>
      </div>
    </Frame>
  );
}

function firstWrong(problems: ShareProblems): string {
  return SHARE_FIELDS.find((field) => problems[field] != null) ?? 'scope';
}

function Frame({
  event,
  home,
  bell,
  children,
}: {
  event: OrganisationEvent;
  home: string;
  bell: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <div className="desk ev desk-page ev-page bt">
      <div className="ev-wide bt-page">
        <div className="ev-crumb-row">
          <nav className="ev-crumb" aria-label={t('budget.crumb')}>
            <ol>
              <li className="ev-crumb-part">
                <Link to="/app/events">{t('budget.events')}</Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={`/app/events/${encodeURIComponent(event.id)}`}>
                  {event.name}
                </Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={home}>
                  {t('budget.title')}
                </Link>
              </li>
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{t('shareLinks.title')}</span>
              </li>
            </ol>
          </nav>
          {bell}
        </div>
        <MovedHere />
        {children}
      </div>
    </div>
  );
}

function described(id: string, help: boolean, error: string | undefined): string | undefined {
  const told = [help ? `${id}-help` : null, error == null ? null : `${id}-error`]
    .filter((part) => part != null)
    .join(' ');

  return told === '' ? undefined : told;
}

function Field({
  id,
  label,
  help,
  helpLang,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  helpLang?: string | undefined;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>{children}</div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help" lang={helpLang}>
          {help}
        </p>
      )}
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

const SCOPE_WORD: Record<ShareScope, string> = {
  whole: 'shareLinks.scopeWhole',
  category: 'shareLinks.scopeCategory',
  payer: 'shareLinks.scopePayer',
};

function CreateForm({
  id,
  links,
  draft,
  problems,
  sending,
  notCreated,
  onChange,
  onCreate,
}: {
  id: string;
  links: ShareLinks;
  draft: ShareDraft;
  problems: ShareProblems;
  sending: boolean;
  notCreated: boolean;
  onChange: (draft: Partial<ShareDraft>) => void;
  onCreate: (event: FormEvent) => void;
}) {
  const { t } = useTranslation();
  const zone = useZoneCity(links.timeZone);
  const at = (field: string) => `${id}-${field}`;

  return (
    <form className="share-form" noValidate onSubmit={onCreate}>
      <Head title={t('shareLinks.createALink')} />
      <fieldset className="share-scopes">
        <legend className="share-caps">{t('shareLinks.whatItShows')}</legend>
        <ul className="desk-rows">
          {SHARE_SCOPES.map((scope) => (
            <li key={scope}>
              <label className="desk-row share-scope">
                <input
                  type="radio"
                  className="desk-radio"
                  name={at('scope')}
                  checked={draft.scope === scope}
                  data-focus={draft.scope === scope ? 'scope' : undefined}
                  onChange={() => onChange({ scope })}
                />
                <span className="desk-row-name">{t(SCOPE_WORD[scope])}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {draft.scope === 'category' && (
        <Field id={at('category')} label={t('shareLinks.category')} error={problems.category}>
          <select
            id={at('category')}
            value={draft.category}
            data-focus="category"
            aria-invalid={problems.category != null}
            aria-describedby={described(at('category'), false, problems.category)}
            onChange={(changed) =>
              onChange({
                category:
                  links.categories.find((one) => one === changed.target.value) ??
                  ('' as VendorCategory | ''),
              })
            }
          >
            <option value="">{t('shareLinks.chooseCategory')}</option>
            {links.categories.map((category) => (
              <option key={category} value={category}>
                {t(`vendors.categories.${category}`)}
              </option>
            ))}
          </select>
          <Glyph name="chevdown" size={16} weight={2.2} className="share-chev" />
        </Field>
      )}
      {draft.scope === 'payer' && (
        <Field id={at('payer')} label={t('shareLinks.payer')} error={problems.payerId}>
          <select
            id={at('payer')}
            value={draft.payerId}
            data-focus="payerId"
            aria-invalid={problems.payerId != null}
            aria-describedby={described(at('payer'), false, problems.payerId)}
            onChange={(changed) => onChange({ payerId: changed.target.value })}
          >
            <option value="">{t('shareLinks.choosePayer')}</option>
            {links.payers.map((payer) => (
              <option key={payer.id} value={payer.id}>
                {payer.name}
              </option>
            ))}
          </select>
          <Glyph name="chevdown" size={16} weight={2.2} className="share-chev" />
        </Field>
      )}
      <Field
        id={at('ends')}
        label={t('shareLinks.endsOn')}
        help={zone.t('shareLinks.endsOnHelp', { zone: zone.city })}
        helpLang={zone.lang}
        error={problems.endsOn}
      >
        <input
          id={at('ends')}
          type="date"
          value={draft.endsOn}
          min={links.today}
          data-focus="endsOn"
          aria-invalid={problems.endsOn != null}
          aria-describedby={described(at('ends'), true, problems.endsOn)}
          onChange={(changed) => onChange({ endsOn: changed.target.value })}
        />
      </Field>
      <Field
        id={at('passphrase')}
        label={t('shareLinks.passphraseOptional')}
        help={t('shareLinks.passphraseHelp', {
          fewest: SHARE_PASSPHRASE_FEWEST,
          most: SHARE_PASSPHRASE_MOST,
        })}
        error={problems.passphrase}
      >
        <input
          id={at('passphrase')}
          type="password"
          value={draft.passphrase}
          autoComplete="new-password"
          spellCheck={false}
          data-focus="passphrase"
          aria-invalid={problems.passphrase != null}
          aria-describedby={described(at('passphrase'), true, problems.passphrase)}
          onChange={(changed) => onChange({ passphrase: changed.target.value })}
        />
      </Field>
      <button type="submit" className="share-primary" aria-busy={sending || undefined}>
        {t('shareLinks.createALink')}
      </button>
      {notCreated && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('shareLinks.notCreated')}
        </p>
      )}
    </form>
  );
}

function Created({
  made,
  copy,
  onCopy,
  onDone,
}: {
  made: Made;
  copy: Copy;
  onCopy: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="share-created">
      <div className="desk-head">
        <h2 tabIndex={-1} data-focus="created">
          {t('shareLinks.linkCreated')}
        </h2>
      </div>
      <p className="desk-line">{t('shareLinks.createdLine', { title: titleOf(t, made.link) })}</p>
      <div className="desk-field share-link">
        <label htmlFor={id} className="desk-label">
          {t('shareLinks.theLink')}
        </label>
        <div className="desk-box">
          <input
            id={id}
            type="text"
            readOnly
            value={made.url}
            data-focus="link"
            aria-describedby={copy === 'refused' ? `${id}-refused` : undefined}
          />
        </div>
      </div>
      <div className="share-actions">
        <TextAction label={t('shareLinks.copyTheLink')} before="copy" onClick={onCopy} />
        <button type="button" className="desk-text share-quiet" onClick={onDone}>
          {t('shareLinks.done')}
        </button>
      </div>
      <div role="status">
        {copy === 'copied' && (
          <p className="share-copied">
            <Glyph name="tick" size={15} weight={2.6} />
            {t('shareLinks.copied')}
          </p>
        )}
        {copy === 'refused' && (
          <p id={`${id}-refused`} className="share-copied is-ink">
            {t('shareLinks.copyRefused')}
          </p>
        )}
      </div>
    </div>
  );
}
