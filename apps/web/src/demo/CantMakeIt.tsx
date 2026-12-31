import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { Glyph } from '../components/Glyph.tsx';
import {
  CANT_ORG,
  CM,
  type CantShift,
  type CantStart,
  OPENS,
  backToMarked,
  backToQuestion,
  clock,
  cantStart,
  lineOf,
  offered,
  pressOutcome,
  setMark,
  soonestFirst,
} from './cantMakeIt.ts';
import { CW } from './doorCheckIn.ts';
import { MyNightAt } from './MyNight.tsx';
import { type Night, nightOf } from './myNight.ts';
import { jobsAt } from './shifts.ts';
import { rosterAt } from './roster.ts';
import './doorCheckIn.css';
import './cantMakeIt.css';

/** sc-112434: the person's own staff link, closed or open, with Can't make it on each shift still to start. */
export function CantMakeIt() {
  const [params] = useSearchParams();
  const raw = params.get('state');
  const shift = params.get('shift');
  const at = params.get('at');

  return <CantPage key={`${raw}-${shift}-${at}`} first={cantStart(raw)} asking={shift} at={at} />;
}

function CantPage({
  first,
  asking,
  at,
}: {
  first: CantStart;
  asking: string | null;
  at: string | null;
}) {
  const navigate = useNavigate();
  const [shifts, setShifts] = useState(first.shifts);
  const [open, setOpen] = useState(asking ?? first.asking);
  const [later, setLater] = useState(first.later);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [finished, setFinished] = useState(false);
  const [focusTo, setFocusTo] = useState<{ id: string; n: number } | null>(
    at == null ? null : { id: `cm-after-${at}`, n: 0 },
  );
  const refused = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (refusal != null) refused.current?.focus();
  }, [refusal]);

  useEffect(() => {
    if (focusTo != null) document.getElementById(focusTo.id)?.focus();
  }, [focusTo]);

  const focus = (id: string) => setFocusTo((was) => ({ id, n: (was?.n ?? 0) + 1 }));

  const asked = shifts.find((one) => one.id === open) ?? null;

  /** The API answers 409 and records nothing; the page says so and reloads as it stands now. */
  function attempt(shift: CantShift, then: () => void): boolean {
    const outcome = pressOutcome(shift, {
      startedNow: later === 'starts',
      overNow: later === 'over',
    });
    if (outcome.kind === 'saved') {
      then();
      return true;
    }
    setOpen(null);
    setRefusal(outcome.words);
    if (later === 'over') setFinished(true);
    else
      setShifts((was) => was.map((one) => (one.id === shift.id ? { ...one, started: true } : one)));
    setLater(null);
    return false;
  }

  const signInThen = (back: string) =>
    void navigate(`/demo/staff-sign-in?state=confirm&then=${encodeURIComponent(back)}`);

  function press(shift: CantShift) {
    if (!first.signedIn) {
      signInThen(backToQuestion(shift.id));
      return;
    }
    attempt(shift, () => setOpen(shift.id));
  }

  function confirm(shift: CantShift) {
    attempt(shift, () => {
      setShifts((was) => setMark(was, shift.id, true));
      setOpen(null);
      setSaid(CM.told(CANT_ORG));
      focus(`cm-after-${shift.id}`);
    });
  }

  function unmark(shift: CantShift) {
    if (!first.signedIn) {
      signInThen(backToMarked(shift.id));
      return;
    }
    attempt(shift, () => {
      setShifts((was) => setMark(was, shift.id, false));
      setSaid('');
      focus(`cm-press-${shift.id}`);
    });
  }

  const notice =
    refusal == null ? null : (
      <p ref={refused} className="cm-refused" role="alert" tabIndex={-1}>
        <Glyph name="alert" size={18} weight={2.2} />
        <span>{refusal}</span>
      </p>
    );

  const acts = (shift: CantShift | undefined) =>
    shift == null ? null : (
      <Acts
        shift={shift}
        told={first.signedIn ? CM.told(CANT_ORG) : CM.toldSignedOut}
        finished={finished}
        onPress={() => press(shift)}
        onUnmark={() => unmark(shift)}
      />
    );

  return (
    <>
      {first.where === 'closed' ? (
        <Closed shifts={shifts} notice={notice} acts={acts} />
      ) : (
        <MyNightAt
          key={shifts[0]?.started === true ? 'started' : 'before'}
          first={openNight(shifts)}
          notice={notice}
          shiftActs={acts(shifts[0])}
          laterActs={shifts.slice(1).map(acts)}
        />
      )}
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {later != null && (
        <div className="cm-demo">
          <p>{later === 'starts' ? CM.demoStarts : CM.demoOver}</p>
        </div>
      )}
      <Organiser />
      {asked != null && (
        <ConfirmDialog
          id="cm-ask"
          title={CM.question(CANT_ORG, asked.job, lineOf(asked))}
          keep={CM.keep}
          go={CM.cant}
          pending={false}
          stacks
          onKeep={() => setOpen(null)}
          onGo={() => confirm(asked)}
        >
          {null}
        </ConfirmDialog>
      )}
    </>
  );
}

/** Grace's night (sc-3915), before her shift: a Later line for each further shift, soonest first. */
function openNight(shifts: readonly CantShift[]): Night {
  const [now, ...next] = shifts;
  const early = nightOf(now?.started === true ? 'before_doors' : 'early');
  if (now == null || next.length === 0) return early;

  return {
    ...nightOf('two_shifts'),
    clock: early.clock,
    doorsOpen: false,
    ends: clock(now.end),
    endsOn: null,
    later: next.map((one) => ({ job: one.job, from: clock(one.start) })),
    job: now.job,
  };
}

function Acts({
  shift,
  told,
  finished,
  onPress,
  onUnmark,
}: {
  shift: CantShift;
  told: string;
  finished: boolean;
  onPress: () => void;
  onUnmark: () => void;
}) {
  const can = offered(shift, finished);
  const line = lineOf(shift);

  if (shift.marked) {
    return (
      <div className="cm-told">
        <p className="cm-told-line">
          <span className="cm-mark" aria-hidden="true">
            <Glyph name="slash" size={16} weight={2.2} />
          </span>
          <span>{told}</span>
        </p>
        {can && (
          <button
            id={`cm-after-${shift.id}`}
            type="button"
            className="ci-secondary cm-act"
            aria-label={CM.afterAllFor(shift.job, line)}
            onClick={onUnmark}
          >
            {CM.canAfterAll}
          </button>
        )}
      </div>
    );
  }

  return can ? (
    <button
      id={`cm-press-${shift.id}`}
      type="button"
      className="ci-secondary cm-act"
      aria-label={CM.pressFor(shift.job, line)}
      onClick={onPress}
    >
      {CM.cant}
    </button>
  ) : null;
}

/** The closed page as sc-3912 draws it, with the person's shifts and nothing else of the event. */
function Closed({
  shifts,
  notice,
  acts,
}: {
  shifts: readonly CantShift[];
  notice: ReactNode;
  acts: (shift: CantShift) => ReactNode;
}) {
  return (
    <main id="content" className="ci">
      <header className="ci-bar">
        <span className="ci-brand">
          <Brand />
        </span>
      </header>
      <div className="ci-column">
        {notice}
        <div className="ci-card">
          <h1 className="ci-title">{OPENS}</h1>
          <p>{CW.notYet.body}</p>
          <p>{CW.notYet.next}</p>
        </div>
        <section className="ci-card" aria-labelledby="cm-shifts">
          <h2 id="cm-shifts" className="cm-heading">
            {CM.yourShifts}
          </h2>
          <ul className="cm-shifts">
            {soonestFirst(shifts).map((one) => (
              <li key={one.id} className="cm-shift">
                <p className="cm-job">{one.job}</p>
                <p className="cm-time">{lineOf(one)}</p>
                {acts(one)}
              </li>
            ))}
          </ul>
        </section>
        <p className="ci-foot">{CW.notYet.foot}</p>
      </div>
    </main>
  );
}

/** A dashed demo box: the organiser's two places that show the mark. */
function Organiser() {
  return (
    <nav className="cm-demo" aria-label={CM.demoOrganiser}>
      <p>{CM.demoOrganiser}</p>
      <Link to={jobsAt('cantMakeIt')}>{CM.demoJobs}</Link>
      <Link to={rosterAt('cantMakeIt')}>{CM.demoRoster}</Link>
    </nav>
  );
}
