import {
  ApiError,
  type TeamHere,
  type TeamPlace,
  type TeamRead,
  realtimeTopic,
  refusalSaid,
} from '@soirely/api-client';
import {
  type TeamMode,
  firstName,
  initialsOf,
  listFormat,
  teamCandidates,
  teamEmptied,
  teamLeft,
  teamModeOf,
  teamModes,
  teamMoveOf,
  teamPeopleCount,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Toast } from '../../../components/Toast.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useHubTopics } from './useHubTopics.ts';
import './queue.css';
import './team.css';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

const KINDS = ['section', 'kitchen'] as const;

type TeamSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; team: TeamRead };

interface Moving {
  place: string;
  who: string | null;
  mode: TeamMode;
  refused: boolean;
}

interface Beaten {
  name: string;
  by: string;
  stations: string;
  place: string;
}

const moverId = (place: string) => `tm-move-${place.replace(/[^\w-]/gu, '-')}`;

function andList(names: readonly string[]): string {
  return listFormat(dateLocale(), { type: 'conjunction' }).format(names);
}

function stationsText(person: { stations: { name: string }[] }): string {
  return andList(person.stations.map((one) => one.name));
}

/** Team, read again on every change to the service so a move shows within a second (sc-36034). */
function useTeamBoard(eventId: string) {
  const [seen, setSeen] = useState<TeamSeen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      setSeen({ kind: 'shown', team: await api.team(eventId) });
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setSeen({ kind: 'refused' });
      else setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);
  const soon = useCallback(() => {
    if (timer.current != null) clearTimeout(timer.current);
    timer.current = setTimeout(() => void read(), CHANGE_SETTLES_MS);
  }, [read]);

  useEffect(() => {
    const first = setTimeout(() => void read(), 0);
    const every = setInterval(() => void read(), REREAD_MS);

    return () => {
      clearTimeout(first);
      clearInterval(every);
      if (timer.current != null) clearTimeout(timer.current);
    };
  }, [read]);

  useHubTopics(
    [realtimeTopic('EventService', eventId)],
    () => api.serviceSubscription(eventId),
    (data) => {
      if ((data as { type?: string } | null)?.type !== 'heartbeat') soon();
    },
    soon,
  );

  const keep = useCallback((team: TeamRead) => setSeen({ kind: 'shown', team }), []);

  return { seen, readAgain: read, keep };
}

/** Team (sc-36034): service.manage's fourth view, moving someone in Here onto a section or a kitchen station, As well or Instead, with the Move panel docked as /demo/team has it. */
export function TeamView({
  eventId,
  online,
  opens,
}: {
  eventId: string;
  online: boolean;
  /** A place an alert opened Team on, marked with focus on its Move control. */
  opens: { place: string; at: number } | null;
}) {
  const { t } = useTranslation();
  const { seen, readAgain, keep } = useTeamBoard(eventId);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [needs, setNeeds] = useState<string | null>(null);
  const [beaten, setBeaten] = useState<Beaten | null>(null);
  const [toast, setToast] = useState('');
  const [say, setSay] = useState('');
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const [litFrom, setLitFrom] = useState<number | null>(null);
  const focusTo = useRef('');
  const beatenCard = useRef<HTMLDivElement>(null);
  const team = seen.kind === 'shown' ? seen.team : null;
  const opensOn =
    opens == null || team == null
      ? null
      : (team.places.find((one) => one.id === opens.place) ??
        (opens.place === '' ? team.places.find((one) => one.kind === 'kitchen') : null) ??
        null);

  if (opens != null && opensOn != null && litFrom !== opens.at) {
    setLitFrom(opens.at);
    setLit(opensOn.id);
  }
  if (online && needs != null) setNeeds(null);
  if (!online && moving != null) setMoving(null);

  const opensId = opensOn?.id ?? null;
  useEffect(() => {
    if (opensId != null) document.getElementById(moverId(opensId))?.focus();
  }, [opens, opensId]);

  useEffect(() => {
    if (focusTo.current === '') return;
    const wasBeaten = beaten != null;
    document.querySelector<HTMLElement>(focusTo.current)?.focus({ preventScroll: wasBeaten });
    if (wasBeaten) beatenCard.current?.scrollIntoView({ block: 'nearest' });
    focusTo.current = '';
  });

  if (team == null) {
    return seen.kind === 'loading' ? (
      <p className="qu-meta tm-top" role="status">
        {t('service.team.loading')}
      </p>
    ) : (
      <div className="tm-top tm-failed" role="alert">
        <p>{t('service.team.failed')}</p>
        <button className="button" type="button" onClick={() => void readAgain()}>
          {t('service.team.tryAgain')}
        </button>
      </div>
    );
  }

  const open = (place: string) => {
    if (!online) {
      setNeeds(place);
      setSay(t('service.team.needsConnection'));
      return;
    }
    setBeaten(null);
    setFailed('');
    setLit(null);
    setMoving({ place, who: null, mode: 'asWell', refused: false });
    focusTo.current = '#tm-panel-title';
  };

  const close = () => {
    const place = moving?.place;
    setMoving(null);
    if (place != null) focusTo.current = `#${moverId(place)}`;
  };

  const put = async () => {
    if (moving == null || busy) return;
    const person = team.here.find((one) => one.id === moving.who);
    const place = team.places.find((one) => one.id === moving.place);
    if (person == null || place == null) {
      setMoving({ ...moving, refused: true });
      return;
    }
    const emptied = teamEmptied(team, person, place.id, teamModeOf(person, moving.mode));
    setBusy(true);
    try {
      const result = await api.moveOnTeam(eventId, teamMoveOf(person, place.id, moving.mode));
      setMoving(null);
      focusTo.current = `#${moverId(place.id)}`;
      if (result.kind === 'beaten') {
        const stations = andList(result.stations.map((one) => one.name));
        setBeaten({ name: person.name, by: result.by ?? '', stations, place: place.id });
        void readAgain();
      } else {
        keep(result.team);
        const said = [
          t('service.team.said', { name: person.name, station: place.name }),
          ...emptied.map((one) => t('service.team.saidNobody', { station: one.name })),
        ].join(' ');
        setToast(said);
      }
    } catch (error) {
      setFailed(refusalSaid(error, t('service.team.moveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const places = team.places;

  return (
    <div className="tm-page">
      <p className="qu-meta">
        {places.length > 0 &&
          t('service.team.meta', {
            places: t('service.team.places', { count: places.length }),
            people: t('service.team.people', { count: teamPeopleCount(team) }),
          })}
      </p>
      {places.length === 0 ? (
        <p className="tm-empty">{t('service.team.empty')}</p>
      ) : (
        <div className="tm-body">
          <div className="tm-list">
            {beaten != null && (
              <div ref={beatenCard} className="tm-alert" role="alert">
                <strong>{t('service.team.beatenTitle', { name: beaten.name })}</strong>
                <span>
                  {t('service.team.beatenLine', {
                    lead: beaten.by,
                    name: beaten.name,
                    station: beaten.stations,
                  })}
                </span>
                <button
                  className="button demo-dense"
                  type="button"
                  onClick={() => {
                    setBeaten(null);
                    focusTo.current = `#${moverId(beaten.place)}`;
                  }}
                >
                  {t('service.team.gotIt')}
                </button>
              </div>
            )}
            {KINDS.map((kind) => {
              const group = places.filter((one) => one.kind === kind);
              if (group.length === 0) return null;

              return (
                <section key={kind} className="qu-card" aria-labelledby={`tm-${kind}`}>
                  <h2 id={`tm-${kind}`} className="qu-label">
                    {t(`service.team.${kind}`)}
                  </h2>
                  <ul className="qu-rows">
                    {group.map((place) => (
                      <PlaceRow
                        key={place.id}
                        place={place}
                        online={online}
                        needs={needs === place.id}
                        lit={lit === place.id || moving?.place === place.id}
                        onMove={() => open(place.id)}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          {moving != null && (
            <MovePanel
              team={team}
              moving={moving}
              busy={busy}
              failed={failed}
              onChoose={(who) => setMoving({ ...moving, who, mode: 'asWell', refused: false })}
              onMode={(mode) => setMoving({ ...moving, mode })}
              onPut={() => void put()}
              onCancel={close}
            />
          )}
        </div>
      )}
      <div className="visually-hidden" aria-live="polite">
        {say}
      </div>
      {toast !== '' && <Toast key={toast} words={toast} onClose={() => setToast('')} />}
    </div>
  );
}

function PlaceRow({
  place,
  online,
  needs,
  lit,
  onMove,
}: {
  place: TeamPlace;
  online: boolean;
  needs: boolean;
  lit: boolean;
  onMove: () => void;
}) {
  const { t } = useTranslation();
  const needId = `${moverId(place.id)}-need`;

  return (
    <li className="tm-row" data-open={lit || undefined}>
      <div className="qu-what">
        <strong className="tm-place">{place.name}</strong>
        {place.people.length === 0 ? (
          <span className="qu-meta">{t('service.team.nobodyOn', { station: place.name })}</span>
        ) : (
          <ul className="tm-people">
            {place.people.map((one) => {
              const also = one.stations.filter((station) => station.id !== place.id);

              return (
                <li key={one.id} className="qu-person">
                  <span className="qu-initials" data-you={one.you || undefined} aria-hidden="true">
                    {initialsOf(one.name)}
                  </span>
                  <span className="qu-person-words">
                    <strong>
                      {one.you ? t('service.team.you', { name: one.name }) : one.name}
                    </strong>
                    {also.length > 0 && (
                      <span className="qu-meta">
                        {t('service.team.alsoOn', {
                          stations: andList(also.map((station) => station.name)),
                        })}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="tm-move-cell">
        <button
          id={moverId(place.id)}
          className="tm-move"
          type="button"
          data-offline={!online || undefined}
          aria-disabled={!online || undefined}
          aria-describedby={needs ? needId : undefined}
          aria-label={t('service.team.moveTo', { station: place.name })}
          onClick={onMove}
        >
          <Glyph name="arrow" size={16} />
          {t('service.team.move')}
        </button>
        {needs && (
          <span id={needId} className="tm-need">
            <Glyph name="wifiOff" size={14} />
            {t('service.team.needsConnection')}
          </span>
        )}
      </div>
    </li>
  );
}

function candidateLine(t: TFunction, person: TeamHere): string {
  if (person.stations.length === 0)
    return person.you ? t('service.team.onNoStationYou') : t('service.team.onNoStation');
  const stations = stationsText(person);
  if (person.stations.length >= 2) return t('service.team.onTwo', { stations });

  return person.you
    ? t('service.team.stationsNowYou', { stations })
    : t('service.team.stationsNow', { stations });
}

function MovePanel({
  team,
  moving,
  busy,
  failed,
  onChoose,
  onMode,
  onPut,
  onCancel,
}: {
  team: TeamRead;
  moving: Moving;
  busy: boolean;
  failed: string;
  onChoose: (who: string) => void;
  onMode: (mode: TeamMode) => void;
  onPut: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const place = team.places.find((one) => one.id === moving.place);
  if (place == null) return null;
  const people = teamCandidates(team, place.id);
  const chosen = people.find((one) => one.id === moving.who) ?? null;
  const mode = chosen == null ? null : teamModeOf(chosen, moving.mode);
  const leaves = (person: TeamHere, how: TeamMode | null) =>
    teamEmptied(team, person, place.id, how)
      .map((one) => t('service.team.leaves', { station: one.name }))
      .join(' ');
  const onIt = place.people.map((one) => one.name);
  const refused = moving.refused && chosen == null;
  const words =
    chosen == null ? null : { first: firstName(chosen.name), stations: stationsText(chosen) };

  return (
    <aside className="tm-panel" aria-labelledby="tm-panel-title">
      <h2 id="tm-panel-title" tabIndex={-1} className="qu-panel-title">
        {t('service.team.panelTitle', { station: place.name })}
      </h2>
      <p className="qu-meta">
        {onIt.length > 0
          ? t('service.team.onItNow', { count: onIt.length, people: andList(onIt) })
          : t('service.team.nobodyNow', { station: place.name })}
      </p>
      {people.length === 0 ? (
        <p>{t('service.team.noneCan', { station: place.name })}</p>
      ) : (
        <fieldset
          className="tm-choices"
          aria-invalid={refused || undefined}
          aria-describedby={refused ? 'tm-choose' : undefined}
        >
          <legend className="qu-meta">{t('service.team.offered')}</legend>
          {people.map((person) => {
            const gone = person.stations.length >= 2 ? leaves(person, 'instead') : '';

            return (
              <label key={person.id} className="tm-choice">
                <input
                  type="radio"
                  name="tm-who"
                  checked={moving.who === person.id}
                  onChange={() => onChoose(person.id)}
                />
                <span className="qu-initials" data-you={person.you || undefined} aria-hidden="true">
                  {initialsOf(person.name)}
                </span>
                <span className="qu-person-words">
                  <strong>{person.name}</strong>
                  <span className="qu-meta">{candidateLine(t, person)}</span>
                  {gone !== '' && <Warn words={gone} />}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {refused && (
        <p id="tm-choose" className="tm-refused" role="alert">
          {t('service.team.chooseWho')}
        </p>
      )}
      {chosen != null && mode != null && words != null && (
        <div className="tm-choice-block">
          <strong>
            {chosen.stations.length >= 2
              ? t('service.team.isOnTwo', words)
              : t('service.team.isOnNow', words)}
          </strong>
          <div className="tm-modes" role="radiogroup" aria-label={t('service.team.modes')}>
            {teamModes(chosen).map((one) => (
              <button
                key={one}
                className="tm-mode"
                type="button"
                role="radio"
                aria-checked={one === mode}
                onClick={() => onMode(one)}
              >
                {t(`service.team.${one}`)}
              </button>
            ))}
          </div>
          <p className="qu-meta">
            {mode === 'asWell'
              ? t('service.team.helperAsWell', { ...words, station: place.name })
              : t('service.team.helperInstead', {
                  ...words,
                  stations: andList(teamLeft(chosen, place.id).map((one) => one.name)),
                  station: place.name,
                })}
          </p>
          {leaves(chosen, mode) !== '' && <Warn words={leaves(chosen, mode)} />}
          {mode === 'instead' && chosen.tray != null && place.kind === 'section' && (
            <p className="qu-meta">
              {t('service.team.tray', {
                first: words.first,
                table: chosen.tray.table,
                station: place.name,
              })}
            </p>
          )}
        </div>
      )}
      {failed !== '' && (
        <p className="tm-refused" role="alert">
          {failed}
        </p>
      )}
      <div className="tm-panel-foot">
        <button className="button" type="button" onClick={onCancel}>
          {t('service.team.cancel')}
        </button>
        <button
          className="button button-primary"
          type="button"
          aria-busy={busy || undefined}
          onClick={onPut}
        >
          {chosen == null
            ? t('service.team.putSomeone', { station: place.name })
            : t('service.team.put', { name: chosen.name, station: place.name })}
        </button>
      </div>
    </aside>
  );
}

function Warn({ words }: { words: string }) {
  return (
    <span className="tm-warn">
      <Glyph name="warn" size={14} />
      {words}
    </span>
  );
}
