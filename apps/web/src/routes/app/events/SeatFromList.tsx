import {
  ApiError,
  type OrganisationEvent,
  type SeatingNotes,
  type SeatingPlan,
  seatListChangesOf,
} from '@soirely/api-client';
import {
  type ListBoxWrong,
  type ListCheck,
  type ListChoices,
  type ListPlanChange,
  type ListRead,
  NO_LIST_CHOICES,
  checkList,
  listBoxWrong,
  listChoicesMade,
  listPlanChanges,
  listSettled,
  listWorldOf,
  listedTables,
  planAfterList,
  readList,
} from '@soirely/domain';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Skeleton } from '../../../components/Skeleton.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { type ImportKey, importKeyFor } from '../../../guestImportKey.ts';
import { currentLocale } from '../../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { canOn } from '../../../session.ts';
import { MovedHere } from './MovedHere.tsx';
import { CheckList, type SettleChoice } from './SeatFromListCheck.tsx';
import { AskToClose, ListBox, ListSteps } from './SeatFromListParts.tsx';
import { LIST_CLOSED, leaveSavedList } from './seatFromListArrival.ts';
import { changeWords, doneWords } from './seatFromListWords.ts';
import { brokenNotes } from './seatingNotes.ts';
import { useLeaveGuard } from './useLeaveGuard.tsx';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './guests.css';
import './roster.css';
import './jobsShifts.css';
import './guestImport.css';
import './rosterPaste.css';
import './seatFromList.css';

interface Plan {
  plan: SeatingPlan;
  book: SeatingNotes;
  system: 'metric' | 'us';
}

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; now: Plan | null };

/** Null with no table to seat anyone at. Access needs are for those who manage the guests alone (sc-190524). */
async function readPlan(event: OrganisationEvent): Promise<Plan | null> {
  const [seating, notes] = await Promise.all([api.seating(event.id), api.seatingNotes(event.id)]);

  if (seating.plan == null || seating.plan.tables.length === 0) return null;
  const book = canOn(event, 'guests.manage')
    ? notes
    : { ...notes, guests: notes.guests.map((guest) => ({ ...guest, access: [] })) };

  return { plan: seating.plan, book, system: seating.measurementSystem };
}

const worldIn = (t: TFunction, event: OrganisationEvent, { plan, book }: Plan) =>
  listWorldOf(t, plan, book, event.organisationCountry ?? '');

function firstToSettle(check: ListCheck): string {
  const open = check.issues.find((issue) => issue.open);

  return open == null ? 'sl-title' : `sl-${open.id}`;
}

/** /app/events/:id/seating/list (sc-214481): the family's table list onto the plan, checked here and saved in one go. The text is read in the browser and leaves with the page. */
export function SeatFromList({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const { layers, covered, setHost } = useDeskLayers();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const seating = `/app/events/${encodeURIComponent(event.id)}/seating`;

  usePageTitle(pageTitle(t, [t('seatFromList.title'), event.name]));

  useEffect(() => {
    let current = true;

    readPlan(event).then(
      (now) => current && setLoad({ kind: 'ready', now }),
      () => current && setLoad({ kind: 'failed' }),
    );
    return () => {
      current = false;
    };
    // The plan is read once: a change to it while the list is checked is met at Seat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, attempt]);

  if (load.kind === 'ready' && load.now == null) return <Navigate to={seating} replace />;

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-page gs mn sn rs gi rp sl">
        <div className="ev-wide gi-page" inert={covered}>
          <Crumbs event={event} seating={seating} />
          <MovedHere />
          {load.kind !== 'ready' && (
            <h1 id="sl-title" className="gs-title" tabIndex={-1}>
              {t('seatFromList.title')}
            </h1>
          )}
          {load.kind === 'loading' && (
            <Skeleton words={t('seating.loading')} shape="cards" cards={[{ lines: 4 }]} />
          )}
          {load.kind === 'failed' && (
            <div className="sn-card" role="alert">
              <p className="mn-failed">
                <Glyph name="alert" size={17} weight={2.2} />
                {t('seating.failed')}
              </p>
              <div>
                <button
                  type="button"
                  className="gs-pill is-secondary"
                  onClick={() => {
                    setLoad({ kind: 'loading' });
                    setAttempt((n) => n + 1);
                  }}
                >
                  {t('seating.tryAgain')}
                </button>
              </div>
            </div>
          )}
          {load.kind === 'ready' && load.now != null && (
            <PasteAndCheck event={event} loaded={load.now} seating={seating} />
          )}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

interface Refusal {
  title: string;
  line: string;
}

function PasteAndCheck({
  event,
  loaded,
  seating,
}: {
  event: OrganisationEvent;
  loaded: Plan;
  seating: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [now, setNow] = useState(loaded);
  const [text, setText] = useState('');
  const [readText, setReadText] = useState('');
  const [read, setRead] = useState<ListRead | null>(null);
  const [checking, setChecking] = useState(false);
  const [choices, setChoices] = useState<ListChoices>(NO_LIST_CHOICES);
  const [wrong, setWrong] = useState<ListBoxWrong | null>(null);
  const [changes, setChanges] = useState<readonly ListPlanChange[] | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState({ words: '', said: 0 });
  const press = useRef<ImportKey | null>(null);
  const focusAfter = useRef<string | null>('sl-box');
  const guard = useLeaveGuard({ dirty: listChoicesMade(choices) > 0, busy, body: '' });
  const world = useMemo(() => worldIn(t, event, now), [t, event, now]);
  const check = useMemo(
    () => (read == null ? null : checkList(read, choices, world)),
    [read, choices, world],
  );
  const notes = useMemo(() => {
    const { plan, book, system } = now;
    const moved = new Set(check?.changed);
    const about = new Map(book.notes.map((note) => [note.id, [note.guestId, note.otherGuestId]]));
    const broken =
      check == null
        ? []
        : brokenNotes(t, planAfterList(plan, check), book, { system, locale: currentLocale() });

    return {
      broken: broken
        .filter((one) =>
          (one.need == null ? (about.get(one.id) ?? []) : [one.need.guestId]).some((id) =>
            moved.has(id),
          ),
        )
        .map((one) => one.words),
      proposalBy: plan.proposal?.by ?? null,
      shared: plan.sharing.sharedAt != null,
    };
  }, [t, now, check]);

  useEffect(() => {
    if (focusAfter.current == null) return;
    (document.getElementById(focusAfter.current) ?? document.getElementById('sl-title'))?.focus();
    focusAfter.current = null;
  });

  const say = (words: string) => setLive((was) => ({ words, said: was.said + 1 }));
  const same = text === readText;

  function forgetAnswer() {
    setChanges(null);
    setRefused(null);
    setFailed(false);
  }

  function readIt() {
    const next = read != null && same ? read : readList(text, world);
    const kept = next === read ? choices : NO_LIST_CHOICES;
    const no = listBoxWrong(next);

    setWrong(no);
    if (no != null) {
      focusAfter.current = 'sl-box';
      return;
    }
    const checked = checkList(next, kept, world);
    setRead(next);
    setReadText(text);
    setChoices(kept);
    setChecking(true);
    forgetAnswer();
    say(
      checked.open > 0
        ? t('seatFromList.lookSaid', { count: checked.open })
        : t('seatFromList.checkSub'),
    );
    focusAfter.current = firstToSettle(checked);
  }

  const settle: SettleChoice = (chosen, focus, words = '') => {
    if (read == null) return;
    const next = listSettled(read, world, choices, chosen);
    const { open } = checkList(read, next, world);

    setChoices(next);
    setFailed(false);
    setRefused(null);
    say(
      `${words} ${open > 0 ? t('seatFromList.left', { count: open }) : t('seatFromList.checkSub')}`.trim(),
    );
    if (focus != null) focusAfter.current = focus;
  };

  /** The same text against the plan as it is now, with every choice that still stands. */
  async function checkAgain(problem: unknown, before: ListCheck) {
    const plan = await readPlan(event);

    if (plan == null) {
      guard.release();
      void navigate(seating);
      return;
    }
    const after = worldIn(t, event, plan);
    const again = readList(text, after);
    const checked = checkList(again, choices, after);

    setNow(plan);
    setRead(again);
    setChanges(listPlanChanges(seatListChangesOf(problem), before, checked));
    focusAfter.current = firstToSettle(checked);
  }

  async function seat() {
    if (check == null || busy || check.open > 0 || check.changed.length === 0) return;
    const tables = listedTables(check);

    press.current = importKeyFor(press.current, JSON.stringify(tables));
    setBusy(true);
    forgetAnswer();
    say(t('seatFromList.seating', { count: check.changed.length }));
    try {
      const { moves } = await api.seatFromList(event.id, tables, press.current.key);

      leaveSavedList(event.id, { words: doneWords(t, check), moves, world });
      guard.release();
      void navigate(seating);
    } catch (failure) {
      await met(failure, check);
      setBusy(false);
    }
  }

  async function met(failure: unknown, before: ListCheck) {
    if (failure instanceof ApiError && failure.is('seating_list_changed')) {
      try {
        await checkAgain(failure.problem, before);
        return;
      } catch {
        setFailed(true);
      }
    } else if (failure instanceof ApiError && failure.status < 500) {
      const { title, detail } = failure.problem;
      setRefused({ title, line: detail ?? '' });
    } else setFailed(true);
    focusAfter.current = 'sl-seat';
  }

  return (
    <>
      <p className="visually-hidden" role="status">
        <span key={live.said}>{live.words}</span>
      </p>
      <ListSteps
        at={checking ? 1 : 0}
        busy={busy}
        onClose={() => void navigate(seating, { state: LIST_CLOSED })}
      />
      {!checking || read == null || check == null ? (
        <ListBox
          text={text}
          wrong={wrong}
          again={read == null ? null : same ? 'same' : 'other'}
          onText={(typed) => {
            setText(typed);
            setWrong(null);
          }}
          onRead={readIt}
        />
      ) : (
        <CheckList
          world={world}
          header={read.header}
          check={check}
          choices={choices}
          notes={notes}
          changes={changes?.map((one) => changeWords(t, one)) ?? null}
          refused={refused}
          failed={failed}
          busy={busy}
          onSettle={settle}
          onBack={() => {
            setChecking(false);
            forgetAnswer();
            focusAfter.current = 'sl-box';
          }}
          onSeat={() => void seat()}
        />
      )}
      {guard.asking != null && (
        <AskToClose
          choices={choices}
          onKeep={() => {
            guard.asking?.keep();
            focusAfter.current = 'sl-close';
          }}
          onGo={guard.asking.go}
        />
      )}
    </>
  );
}

function Crumbs({ event, seating }: { event: OrganisationEvent; seating: string }) {
  const { t } = useTranslation();
  const desk = useDeskTop();

  return (
    <div className="ev-crumb-row">
      <nav className="ev-crumb" aria-label={t('seating.crumb')}>
        <ol>
          <li className="ev-crumb-part">
            <Link to="/app/events">{t('seating.events')}</Link>
          </li>
          <Crumb>
            <Link className="ev-crumb-name" to={`/app/events/${encodeURIComponent(event.id)}`}>
              {event.name}
            </Link>
          </Crumb>
          <Crumb>
            <Link className="ev-crumb-name" to={seating} state={LIST_CLOSED}>
              {t('seating.area')}
            </Link>
          </Crumb>
          <Crumb current>
            <span className="ev-crumb-name">{t('seatFromList.title')}</span>
          </Crumb>
        </ol>
      </nav>
      {desk.bell}
    </div>
  );
}

function Crumb({ current = false, children }: { current?: boolean; children: ReactNode }) {
  return (
    <li className="ev-crumb-part" aria-current={current ? 'page' : undefined}>
      <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
      {children}
    </li>
  );
}
