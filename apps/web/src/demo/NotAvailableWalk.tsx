import { countrySearch, initials, newOrganisationRefusal, timezoneLabel } from '@soirely/domain';
import {
  type KeyboardEvent,
  type RefObject,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { ActionPair } from '../components/ActionPair.tsx';
import {
  type Country,
  type Currencies,
  type Walk,
  STEPS,
  countriesOf,
  optionLabel,
  pickLine,
  shrinks,
} from '../components/createWalk.ts';
import { Glyph } from '../components/Glyph.tsx';
import { Ask } from '../components/SettingsParts.tsx';
import { keepFocusIn } from '../dialogFocus.ts';
import { currentLocale } from '../i18n/index.ts';
import { LayersContext, useLayer } from '../layers.ts';
import { SAMPLE_CURRENCIES } from './createOrg.ts';
import { notAvailableLine } from './notAvailable.ts';
import { NotAvailableLine } from '../components/NotAvailableLine.tsx';
import '../components/createWalk.css';

/** How step 2 opens on a refused country: picked from the list, typed into the search, from a browser in that country, Continue pressed, sent back by an older app's 422, or Back from step 3. */
export type NotAvailableOpening = 'picked' | 'search' | 'device' | 'continue' | 'refused' | 'back';

type Landing = 'question' | 'field' | 'search' | 'option';

const LANDS: Record<NotAvailableOpening, Landing> = {
  picked: 'option',
  search: 'search',
  device: 'question',
  continue: 'search',
  refused: 'search',
  back: 'question',
};

const WITH_CUBA: Currencies = new Map([...SAMPLE_CURRENCIES, ['CU', 'CUP']]);

/** Steps 1 and 2 of the walk as the product draws them, with sc-150613's line under Search countries; the product's walk has no place for it yet, so on this path the demo draws them itself and step 2 is always this one. Another country's Continue hands the walk on to step 3. */
export function NotAvailableWalk(props: {
  start: Walk;
  opening: NotAvailableOpening;
  onClose: () => void;
  onHand: (walk: Walk) => void;
}) {
  const { host } = useContext(LayersContext);

  return host == null ? null : createPortal(<Panel {...props} />, host);
}

function Panel({
  start,
  opening,
  onClose,
  onHand,
}: {
  start: Walk;
  opening: NotAvailableOpening;
  onClose: () => void;
  onHand: (walk: Walk) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const language = currentLocale();
  const countries = useMemo(() => countriesOf(language, WITH_CUBA, t), [language, t]);
  const [walk, setWalk] = useState(start);
  const [landing, setLanding] = useState({ to: LANDS[opening], count: 0 });
  const [announce, setAnnounce] = useState(opening !== 'device' && opening !== 'back');
  const [heard, setHeard] = useState('');
  const [asking, setAsking] = useState(false);
  const covered = useLayer();
  const panel = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const picked = countries.find((one) => one.code === walk.country) ?? null;
  const device = countries.find((one) => one.code === walk.device.country) ?? null;
  const line = walk.countryRefused ?? notAvailableLine(walk.country);
  const lineId = `${id}-line`;
  const refusalId = `${id}-refusal`;
  const step = walk.step === 1 ? 1 : 2;

  function land(to: Landing): void {
    setLanding((now) => ({ to, count: now.count + 1 }));
  }

  function pick(country: Country): void {
    if (country.code !== walk.country) setHeard(pickLine(country, walk, t));
    setAnnounce(true);
    setWalk((now) => ({ ...now, country: country.code, countryRefused: null }));
  }

  function goOn(): void {
    if (step === 1) {
      const refused = newOrganisationRefusal('name', walk.name, t);
      if (refused != null) {
        setWalk((now) => ({ ...now, nameRefused: refused }));
        land('field');
        return;
      }

      setWalk((now) => ({ ...now, step: 2, nameRefused: null, query: '', inList: false }));
      setAnnounce(false);
      land('question');
      return;
    }
    if (line != null) {
      land('search');
      return;
    }

    onHand({ ...walk, step: 3, query: '', countryRefused: null, landing: 'question' });
  }

  function goBack(): void {
    setWalk((now) => ({ ...now, step: 1, query: '', countryRefused: null }));
    land('question');
  }

  function rename(name: string): void {
    setWalk((now) => ({
      ...now,
      name,
      nameRefused:
        now.nameRefused != null && newOrganisationRefusal('name', name, t) == null
          ? null
          : now.nameRefused,
    }));
  }

  useLayoutEffect(() => {
    const to = {
      question: question.current,
      field: field.current,
      search: search.current,
      option: list.current?.querySelector<HTMLElement>('[tabindex="0"]') ?? null,
    }[landing.to];

    to?.focus();
  }, [landing]);

  useLayoutEffect(() => {
    if (covered) return;

    const keys = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setAsking(true);
      }
      if (event.key === 'Tab' && panel.current != null) keepFocusIn(panel.current, event);
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  });

  const name = walk.name.trim();

  return (
    <>
      <button
        type="button"
        className="dialog-scrim"
        tabIndex={-1}
        aria-label={t('createOrganisation.cancel')}
        onClick={() => setAsking(true)}
      />
      <div
        ref={panel}
        className="cw-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t('createOrganisation.title')}
        aria-describedby={`${id}-step`}
        tabIndex={-1}
      >
        <div className="cw-side">
          <div className="cw-top">
            <div className="cw-progress" aria-hidden="true">
              <span className="cw-bars">
                {([1, 2, 3] as const).map((bar) => (
                  <span key={bar} className={bar <= step ? 'cw-bar is-on' : 'cw-bar'} />
                ))}
              </span>
              <span id={`${id}-step`}>
                {t('createOrganisation.stepOf', { step, steps: STEPS })}
              </span>
            </div>
            <button type="button" className="cw-cancel" onClick={() => setAsking(true)}>
              {t('createOrganisation.cancel')}
            </button>
          </div>
          <div key={step} className="cw-body">
            <h1 ref={question} className="cw-question" tabIndex={-1}>
              {step === 1 ? t('createOrganisation.whatTitle') : t('createOrganisation.whereTitle')}
            </h1>
            {step === 1 && (
              <div className="desk-field">
                <label htmlFor={`${id}-name`} className="desk-label">
                  {t('createOrganisation.name')}
                </label>
                <div className={walk.nameRefused == null ? 'desk-box' : 'desk-box is-wrong'}>
                  <input
                    ref={field}
                    id={`${id}-name`}
                    type="text"
                    value={walk.name}
                    autoComplete="organization"
                    spellCheck={false}
                    aria-invalid={walk.nameRefused != null}
                    aria-describedby={walk.nameRefused == null ? `${id}-help` : refusalId}
                    onChange={(event) => rename(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return;

                      event.preventDefault();
                      goOn();
                    }}
                  />
                </div>
                {walk.nameRefused == null ? (
                  <p id={`${id}-help`} className="desk-help">
                    {t('createOrganisation.nameHelp')}
                  </p>
                ) : (
                  <p id={refusalId} className="desk-error" role="alert">
                    <Glyph name="alert" size={15} weight={2.2} />
                    {walk.nameRefused}
                  </p>
                )}
              </div>
            )}
            {step === 2 && (
              <>
                <CountryPicker
                  countries={countries}
                  device={device}
                  walk={walk}
                  language={language}
                  search={search}
                  list={list}
                  line={line == null ? null : { id: lineId, words: line, announce }}
                  onQuery={(query) => setWalk((now) => ({ ...now, query }))}
                  onPick={pick}
                />
                <p className="visually-hidden" aria-live="polite">
                  {heard}
                </p>
              </>
            )}
          </div>
          <div className="cw-foot">
            {step === 1 ? (
              <button type="button" className="cw-button" onClick={goOn}>
                {t('createOrganisation.continue')}
              </button>
            ) : (
              <ActionPair
                className="cw-pair"
                dismiss={
                  <button type="button" className="cw-button is-quiet" onClick={goBack}>
                    {t('createOrganisation.back')}
                  </button>
                }
                confirm={
                  <button type="button" className="cw-button" onClick={goOn}>
                    {t('createOrganisation.continue')}
                  </button>
                }
              />
            )}
          </div>
        </div>
        <div className="cw-card" aria-hidden="true">
          <span className="cw-tile">
            {name === '' ? <Glyph name="plus" size={29} weight={2.4} /> : initials(name)}
          </span>
          {name !== '' && <p className={shrinks(name) ? 'cw-name is-long' : 'cw-name'}>{name}</p>}
          <p className="cw-role">{t('switcher.yourRole', { role: t('roles.owner') })}</p>
          {picked != null && (
            <dl className="cw-facts">
              <Fact label={t('createOrganisation.country')} value={picked.name} />
              {picked.currency != null && (
                <Fact
                  label={t('orgGeneral.currency')}
                  value={picked.currency.words}
                  none={picked.currency.none}
                />
              )}
              <Fact
                label={t('orgGeneral.timezone')}
                value={timezoneLabel(walk.device.zone)}
                tag={t('createOrganisation.fromDevice')}
              />
            </dl>
          )}
        </div>
      </div>
      {asking && (
        <Ask
          title={t('createOrganisation.discardTitle')}
          line={t('createOrganisation.discardBody')}
          keep={t('createOrganisation.keepEditing')}
          go={t('createOrganisation.discard')}
          onKeep={() => {
            setAsking(false);
            land(step === 1 ? 'field' : 'question');
          }}
          onGo={onClose}
        />
      )}
    </>
  );
}

function Fact({
  label,
  value,
  tag,
  none = false,
}: {
  label: string;
  value: string;
  tag?: string;
  none?: boolean;
}) {
  return (
    <div className="cw-fact">
      <dt>
        {label}
        {tag != null && <span className="cw-tag">{tag}</span>}
      </dt>
      <dd className={none ? 'is-none' : undefined}>{value}</dd>
    </div>
  );
}

function centre(box: HTMLElement, row: HTMLElement): void {
  box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
}

interface Row {
  key: string;
  country: Country;
}

/** The product's grouped listbox after a search field, with the line between them so it stays in view however far the list scrolls. */
function CountryPicker({
  countries,
  device,
  walk,
  language,
  search,
  list,
  line,
  onQuery,
  onPick,
}: {
  countries: readonly Country[];
  device: Country | null;
  walk: Walk;
  language: string;
  search: RefObject<HTMLInputElement | null>;
  list: RefObject<HTMLDivElement | null>;
  line: { id: string; words: string; announce: boolean } | null;
  onQuery: (query: string) => void;
  onPick: (country: Country) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [active, setActive] = useState<string | null>(null);
  const searching = walk.query.trim() !== '';
  const ours: Row[] =
    searching || device == null ? [] : [{ key: `device-${device.code}`, country: device }];
  const all: Row[] = countrySearch(countries, walk.query, language).map((country) => ({
    key: `all-${country.code}`,
    country,
  }));
  const rows = [...ours, ...all];
  const pickedAt = (walk.inList ? all : rows).find((row) => row.country.code === walk.country);
  const named = rows.findIndex((row) => row.key === active);
  const at =
    named >= 0
      ? named
      : Math.max(
          0,
          rows.findIndex((row) => row.key === pickedAt?.key),
        );
  const inList = walk.inList;
  const nothing = searching && rows.length === 0;

  useLayoutEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[tabindex="0"]');
    if (!inList || box == null || row == null) return;

    centre(box, row);
  }, [inList, list]);

  function move(index: number): void {
    const row = rows[index];
    if (row == null) return;

    setActive(row.key);
    document.getElementById(`${id}-${row.key}`)?.focus();
  }

  function keys(event: KeyboardEvent<HTMLDivElement>, row: Row): void {
    const last = rows.length - 1;
    const to =
      event.key === 'ArrowDown'
        ? Math.min(last, at + 1)
        : event.key === 'ArrowUp'
          ? Math.max(0, at - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onPick(row.country);
    } else if (to != null) {
      event.preventDefault();
      move(to);
    }
  }

  function option(row: Row, index: number, lastOne: boolean) {
    const on = row.country.code === walk.country;

    return (
      <div
        key={row.key}
        id={`${id}-${row.key}`}
        role="option"
        aria-selected={on}
        aria-label={optionLabel(row.country)}
        tabIndex={index === at ? 0 : -1}
        className={['cw-option', on && 'is-picked', lastOne && 'is-last'].filter(Boolean).join(' ')}
        onClick={() => {
          setActive(row.key);
          onPick(row.country);
        }}
        onKeyDown={(event) => keys(event, row)}
      >
        <span className="cw-option-words">
          <span className="cw-option-name">{row.country.name}</span>
          {row.country.currency != null && (
            <span className="cw-option-line">{row.country.currency.words}</span>
          )}
        </span>
        {on && (
          <span className="cw-tick" aria-hidden="true">
            <Glyph name="tick" size={15} weight={3} />
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="cw-search">
        <Glyph name="search" size={18} weight={2.2} />
        <input
          ref={search}
          type="text"
          role="searchbox"
          value={walk.query}
          placeholder={t('createOrganisation.search')}
          aria-label={t('createOrganisation.search')}
          aria-describedby={line?.id}
          aria-controls={nothing ? undefined : `${id}-list`}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(event) => {
            setActive(null);
            onQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
            if (event.key !== 'ArrowDown') return;

            event.preventDefault();
            move(at);
          }}
        />
        {walk.query !== '' && (
          <button
            type="button"
            className="cw-clear"
            aria-label={t('createOrganisation.clearSearch')}
            onClick={() => {
              setActive(null);
              onQuery('');
              search.current?.focus();
            }}
          >
            <span className="sw-clear-disc" aria-hidden="true">
              <Glyph name="clear" size={11} weight={3} />
            </span>
          </button>
        )}
      </div>
      {line != null && <NotAvailableLine id={line.id} line={line.words} announce={line.announce} />}
      {rows.length > 0 && (
        <div
          ref={list}
          id={`${id}-list`}
          className={['cw-list', ours.length > 0 && 'has-ours', !searching && 'has-all']
            .filter(Boolean)
            .join(' ')}
          role="listbox"
          aria-label={t('createOrganisation.country')}
        >
          {ours.length > 0 && (
            <div role="group" aria-labelledby={`${id}-ours`} className="cw-group">
              <div id={`${id}-ours`} role="presentation" className="cw-group-name">
                {t('createOrganisation.fromDevice')}
              </div>
              {ours.map((row, index) => option(row, index, true))}
            </div>
          )}
          {searching ? (
            all.map((row, index) => option(row, index, index === all.length - 1))
          ) : (
            <div role="group" aria-labelledby={`${id}-all`} className="cw-group">
              <div id={`${id}-all`} role="presentation" className="cw-group-name">
                {t('createOrganisation.allCountries')}
              </div>
              {all.map((row, index) => option(row, ours.length + index, index === all.length - 1))}
            </div>
          )}
        </div>
      )}
      <p className={nothing ? 'cw-nomatch' : 'visually-hidden'} role="status">
        {nothing ? t('createOrganisation.noMatch', { text: walk.query.trim() }) : ''}
      </p>
    </>
  );
}
