import { ApiError, type OwnShift } from '@soirely/api-client';
import { slotWords, wallOfZoned } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { dateLocale } from '../../i18n/index.ts';
import './myNight.css';
import './cantMakeIt.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/** sc-4333's shift line on the event's wall clock: the start's weekday, the end's only on another day, the date too on a long event. */
export function ownShiftLine(
  shift: OwnShift,
  longEvent: boolean,
  locale: string,
  t: Translate,
): string {
  const wall = (at: string) => `${wallOfZoned(at)}:00Z`;
  const clock = { timeZone: 'UTC', locale, long: longEvent };

  return t('staffLink.cantMakeIt.line', {
    start: slotWords(wall(shift.startsAt), null, clock),
    end: slotWords(wall(shift.endsAt), wall(shift.startsAt), clock),
  });
}

export type Refusal = 'over' | 'started';

/** Where a press made signed out comes back to once signed in: the shift's question, or the marked shift itself. */
export type SignInThen = 'ask' | 'at';

/** What a refused press says: the event over, or else the shift started. */
export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;

  return error.is('event_concluded') ? 'over' : 'started';
}

/** A refused press's line, held by the link's page so it tops whatever the reload shows, the Ended page included. */
export function RefusedLine({ refusal }: { refusal: Refusal | null }) {
  const { t } = useTranslation();
  const line = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (refusal != null) line.current?.focus();
  }, [refusal]);

  return refusal == null ? null : (
    <p ref={line} className="cm-refused" role="alert" tabIndex={-1}>
      <Glyph name="alert" size={18} weight={2.2} />
      <span>{t(`staffLink.cantMakeIt.${refusal}`)}</span>
    </p>
  );
}

/** Can't make it (sc-112434) on the person's own shifts, on the closed link and on Your night. */
export function useCantMakeIt({
  token,
  organisation,
  longEvent,
  signedIn,
  shifts,
  over = false,
  question,
  onQuestion,
  at,
  refusal,
  onRefusal,
  onSignInFirst,
  onMarked,
  onReload,
}: {
  token: string;
  organisation: string;
  longEvent: boolean;
  /** Signed in as the link's own account; otherwise a press signs in first and comes back to the question, or to the marked shift. */
  signedIn: boolean;
  /** The person's shifts as last read; null until the first read. */
  shifts: readonly OwnShift[] | null;
  /** The event is over, so an open question closes saying so. */
  over?: boolean;
  /** The shift whose question is open, held by the link's page so it outlives a reload of the night. */
  question: string | null;
  onQuestion: (shiftId: string | null) => void;
  /** The marked shift whose I can make it after all takes focus, coming back from signing in. */
  at?: string | null;
  refusal: Refusal | null;
  onRefusal: (refusal: Refusal | null) => void;
  onSignInFirst: (shiftId: string, then: SignInThen) => void;
  onMarked: (shiftId: string, cantMakeIt: boolean) => void;
  onReload: () => void;
}): {
  acts: (shift: OwnShift) => ReactNode;
  notice: ReactNode;
  layer: ReactNode;
} {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [focusTo, setFocusTo] = useState<{ id: string; n: number } | null>(
    at == null ? null : { id: `cm-after-${at}`, n: 0 },
  );
  useEffect(() => {
    if (focusTo != null) document.getElementById(focusTo.id)?.focus();
  }, [focusTo]);

  // A read that leaves the question nothing to ask closes it: a started shift says why, as its press would, and a shift gone or already marked says nothing.
  useEffect(() => {
    if (question == null) return;
    if (over) {
      onQuestion(null);
      onRefusal('over');
      return;
    }
    if (shifts == null) return;
    const asked = shifts.find((one) => one.id === question);
    if (asked?.changeable === true && !asked.cantMakeIt) return;
    onQuestion(null);
    if (asked?.changeable === false) onRefusal('started');
  }, [question, shifts, over, onQuestion, onRefusal]);

  const focus = (id: string) => setFocusTo((was) => ({ id, n: (was?.n ?? 0) + 1 }));
  const line = (shift: OwnShift) => ownShiftLine(shift, longEvent, locale, t);

  async function send(shift: OwnShift, cantMakeIt: boolean): Promise<boolean> {
    setBusy(true);
    try {
      await api.markOwnShift(token, shift.id, cantMakeIt);
      onRefusal(null);
      onMarked(shift.id, cantMakeIt);
      return true;
    } catch (error) {
      const why = refusalOf(error);
      if (why != null) {
        onQuestion(null);
        onRefusal(why);
        onReload();
      } else if (error instanceof ApiError && error.status === 404) {
        onQuestion(null);
        onReload();
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  function press(shift: OwnShift): void {
    if (signedIn) onQuestion(shift.id);
    else onSignInFirst(shift.id, 'ask');
  }

  async function confirm(shift: OwnShift): Promise<void> {
    if (!(await send(shift, true))) return;
    onQuestion(null);
    setSaid(t('staffLink.cantMakeIt.told', { organisation }));
    focus(`cm-after-${shift.id}`);
  }

  async function unmark(shift: OwnShift): Promise<void> {
    if (!signedIn) {
      onSignInFirst(shift.id, 'at');
      return;
    }
    if (busy || !(await send(shift, false))) return;
    setSaid('');
    focus(`cm-press-${shift.id}`);
  }

  function acts(shift: OwnShift): ReactNode {
    if (shift.cantMakeIt)
      return (
        <div className="cm-told">
          <p className="cm-told-line">
            <span className="cm-mark" aria-hidden="true">
              <Glyph name="slash" size={16} weight={2.2} />
            </span>
            <span>
              {signedIn
                ? t('staffLink.cantMakeIt.told', { organisation })
                : t('staffLink.cantMakeIt.toldSignedOut')}
            </span>
          </p>
          {shift.changeable && (
            <button
              id={`cm-after-${shift.id}`}
              type="button"
              className="myn-secondary cm-act"
              aria-label={t('staffLink.cantMakeIt.afterAllFor', {
                job: shift.job,
                line: line(shift),
              })}
              onClick={() => void unmark(shift)}
            >
              {t('staffLink.cantMakeIt.afterAll')}
            </button>
          )}
        </div>
      );

    return shift.changeable ? (
      <button
        id={`cm-press-${shift.id}`}
        type="button"
        className="myn-secondary cm-act"
        aria-label={t('staffLink.cantMakeIt.pressFor', { job: shift.job, line: line(shift) })}
        onClick={() => press(shift)}
      >
        {t('staffLink.cantMakeIt.press')}
      </button>
    ) : null;
  }

  const notice = <RefusedLine refusal={refusal} />;

  const asked = shifts?.find((one) => one.id === question && one.changeable && !one.cantMakeIt);
  const layer = (
    <>
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {asked != null && (
        <ConfirmDialog
          id="cm-ask"
          title={t('staffLink.cantMakeIt.question', {
            organisation,
            job: asked.job,
            line: line(asked),
          })}
          keep={t('staffLink.cantMakeIt.keep')}
          go={t('staffLink.cantMakeIt.press')}
          pending={busy}
          stacks
          onKeep={() => {
            onQuestion(null);
            focus(`cm-press-${asked.id}`);
          }}
          onGo={() => void confirm(asked)}
        >
          {null}
        </ConfirmDialog>
      )}
    </>
  );

  return { acts, notice, layer };
}
