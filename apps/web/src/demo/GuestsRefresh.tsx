import { type ReactNode, useEffect, useRef, useState } from 'react';

import { useLater } from '../useLater.ts';
import { Amber } from '../routes/app/events/Amber.tsx';
import { type EditStart, type Guest, type Values, valuesOf } from './guests.ts';
import { Pair, Pill } from './GuestsParts.tsx';
import { GW } from './guestsWords.ts';
import type { GuestGroup } from './guestGroups.ts';
import { type Elsewhere, type Field, latestOf } from './erasedRecovery.ts';
import { LABELS, namesOf, shown } from './GuestsRecovery.tsx';
import {
  type Compared,
  type Refresh,
  type Stale,
  alreadyHeld,
  compared,
  erasedSince,
  keptMine,
} from './staleRefresh.ts';

const LOAD_MS = 900;
const SAVE_MS = 900;

/** sc-191694: every 412 from Edit holds the draft, hides the places and loads the latest guest before saying why. */
export function useStaleRefresh({
  guest,
  start,
  values,
  base,
  setValues,
  setBase,
  focus,
  onLatest,
  onUnchanged,
  onSave,
  recover,
  groups,
}: {
  guest: Guest;
  start: EditStart;
  values: Values;
  base: Values;
  setValues: (values: Values) => void;
  setBase: (values: Values) => void;
  focus: (...keys: string[]) => void;
  onLatest: (guest: Guest) => void;
  onUnchanged: () => void;
  onSave: (values: Values) => void;
  recover: (pending: Elsewhere) => void;
  groups: readonly GuestGroup[];
}) {
  const later = useLater();
  const [stale, setStale] = useState<Stale | null>(start.stale ?? null);
  const [refresh, setRefresh] = useState<Refresh | null>(
    start.refreshAt == null ? null : { at: start.refreshAt },
  );
  const [asked, setAsked] = useState<(Compared & { latest: Values }) | null>(null);
  const [busy, setBusy] = useState(false);
  const fails = useRef(start.stale?.fails ?? 0);
  const now = useRef({ guest, values, base });

  useEffect(() => {
    now.current = { guest, values, base };
  });

  function loaded(pending: Stale): void {
    const at = now.current;
    const latestGuest = latestOf(at.guest, pending.elsewhere);
    const latest = valuesOf(latestGuest);

    setStale(pending.then ?? null);
    setRefresh(null);
    if (erasedSince(at.base, latest)) {
      recover(pending.elsewhere);
      return;
    }
    const got = compared(at.values, at.base, latest);

    onLatest(latestGuest);
    if (alreadyHeld(got)) {
      onUnchanged();
      return;
    }
    setAsked({ ...got, latest });
    focus('conflict');
  }

  /** Save keeps its focus while it reads; a control the read takes away hands focus to the status. */
  function read(pending: Stale, from: 'save' | 'gone'): void {
    setAsked(null);
    setRefresh({ at: 'loading' });
    if (from === 'gone') focus('refresh');
    later(LOAD_MS, () => {
      if (fails.current > 0) {
        fails.current -= 1;
        setRefresh({ at: 'failed' });
        focus('refresh');
        return;
      }
      loaded(pending);
    });
  }

  /** The write as sent: refused 412 while another session's save is newer, and nothing of it lands. */
  function refused(from: 'save' | 'gone' = 'save'): boolean {
    if (stale == null) return false;
    read(stale, from);
    return true;
  }

  function keepMine(latest: Values): void {
    if (busy) return;
    const sending = keptMine(values, base, latest);

    setBusy(true);
    later(SAVE_MS, () => {
      setBusy(false);
      setBase(latest);
      setValues(sending);
      if (!refused('gone')) onSave(sending);
    });
  }

  const rows: readonly Field[] = asked?.differs ?? [];

  return {
    refused,
    held: refresh != null || asked != null || busy,
    placesHidden: refresh != null,
    loading: refresh?.at === 'loading',
    panel: (): ReactNode => (
      <>
        {refresh != null && (
          <Amber
            title={refresh.at === 'loading' ? GW.staleLoading : GW.staleFailed}
            focusKey="refresh"
            role={refresh.at === 'failed' ? 'alert' : 'status'}
            busy={refresh.at === 'loading'}
          >
            {refresh.at === 'failed' && (
              <>
                <p className="gs-amber-line">{GW.staleFailedLine}</p>
                <Pair>
                  <Pill
                    label={GW.tryAgain}
                    onClick={() => {
                      if (stale != null) read(stale, 'gone');
                    }}
                  />
                </Pair>
              </>
            )}
          </Amber>
        )}
        {asked != null && (
          <Amber title={GW.conflict} focusKey="conflict">
            <dl className="gs-differ">
              {rows.map((field) => (
                <div key={field} className="gs-differ-field">
                  <dt>{LABELS[field]}</dt>
                  <dd>
                    <span className="gs-who">{GW.theirs}</span>
                    {shown(asked.latest, field, groups)}
                  </dd>
                  <dd>
                    <span className="gs-who">{GW.yours}</span>
                    {shown(values, field, groups)}
                  </dd>
                </div>
              ))}
              {asked.renamed.length > 0 && (
                <div className="gs-differ-field">
                  <dt>{GW.companions}</dt>
                  <dd>
                    <span className="gs-who">{GW.theirs}</span>
                    {namesOf(asked.latest, asked.renamed)}
                  </dd>
                  <dd>
                    <span className="gs-who">{GW.yours}</span>
                    {namesOf(values, asked.renamed)}
                  </dd>
                </div>
              )}
            </dl>
            <p className="gs-amber-line">{GW.conflictLine}</p>
            <Pair>
              <Pill
                label={GW.useTheirs}
                onClick={() => {
                  if (busy) return;
                  setBase(asked.latest);
                  setValues(asked.latest);
                  setAsked(null);
                  focus('name');
                }}
              />
              <Pill label={GW.keepMine} busy={busy} onClick={() => keepMine(asked.latest)} />
            </Pair>
          </Amber>
        )}
      </>
    ),
  };
}
