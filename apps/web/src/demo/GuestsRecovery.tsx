import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';

import { useLater } from '../useLater.ts';
import { type Guest, type Values, languageName, phoneShown, valuesOf } from './guests.ts';
import { Amber, Pair, Pill } from './GuestsParts.tsx';
import { GW } from './guestsWords.ts';
import { NW, needsChips } from './guestNeeds.ts';
import { GGW, type GuestGroup, groupNameOf } from './guestGroups.ts';
import { HW } from './guestHousehold.ts';
import {
  type Elsewhere,
  type Field,
  type Opening,
  type Refusal,
  latestOf,
  recoverDraft,
  theirsFor,
} from './erasedRecovery.ts';

const LOAD_MS = 900;

const LABELS: Record<Field, string> = {
  name: GW.fullName,
  greetAs: GW.greetAs,
  email: GW.emailAddress,
  mobile: GW.mobileNumber,
  language: GW.language,
  needs: NW.needs,
  group: GGW.group,
  household: HW.invitedAsHousehold,
};

function shown(values: Values, field: Field, groups: readonly GuestGroup[]): string {
  const value = (() => {
    switch (field) {
      case 'mobile':
        return values.number.trim() === '' ? '' : phoneShown(values);
      case 'language':
        return languageName(values.language) ?? GW.notSet;
      case 'needs':
        return needsChips(values.needs)
          .map((chip) => chip.word)
          .join(', ');
      case 'group':
        return values.group == null
          ? ''
          : 'name' in values.group
            ? values.group.name
            : (groupNameOf(groups, values.group.id) ?? '');
      case 'household':
        return values.household ? HW.on : HW.off;
      default:
        return values[field];
    }
  })();

  return value.trim() === '' ? GW.none : value;
}

function namesOf(values: Values, ids: readonly string[]): string {
  return values.companions
    .filter((one) => one.id != null && ids.includes(one.id))
    .map((one) => one.name)
    .join(', ');
}

/** sc-188765: Save refused 409 guest_erased, Edit kept open and the draft replayed onto the latest guest. */
export function useErasedRecovery({
  guest,
  opening,
  values,
  base,
  setValues,
  setBase,
  focus,
  onLatest,
  groups,
}: {
  guest: Guest;
  opening: Opening;
  values: Values;
  base: Values;
  setValues: (values: Values) => void;
  setBase: (values: Values) => void;
  focus: (...keys: string[]) => void;
  onLatest: (guest: Guest) => void;
  groups: readonly GuestGroup[];
}) {
  const later = useLater();
  const [elsewhere, setElsewhere] = useState<Elsewhere | null>(opening.elsewhere);
  const [refusal, setRefusal] = useState<Refusal | null>(opening.refusal);
  const [differs, setDiffers] = useState<readonly Field[]>(opening.differs);
  const [renamed, setRenamed] = useState<readonly string[]>(opening.renamed);
  const [latest, setLatest] = useState<Values | null>(opening.latest);
  const now = useRef({ guest, values, base });

  useEffect(() => {
    now.current = { guest, values, base };
  });

  const opened = useEffectEvent(() => {
    if (opening.latestGuest != null) onLatest(opening.latestGuest);
  });

  useEffect(() => opened(), []);

  function load(pending: Elsewhere): void {
    setRefusal({ at: 'loading' });
    later(LOAD_MS, () => {
      const at = now.current;
      const latestGuest = latestOf(at.guest, pending);
      const current = valuesOf(latestGuest);
      const got = recoverDraft(at.values, at.base, current);

      onLatest(latestGuest);
      setBase(current);
      setValues(got.values);
      setLatest(current);
      setDiffers(got.differs);
      setRenamed(got.renamed);
      setElsewhere(pending.then ?? null);
      setRefusal({ at: 'recovered', dropped: got.dropped });
      focus(got.differs.length + got.renamed.length > 0 ? 'conflict' : 'recovery');
    });
  }

  /** The write as sent: refused while a companion was erased elsewhere, and nothing of it lands. */
  function refused(): boolean {
    if (elsewhere == null) return false;
    setLatest(null);
    setDiffers([]);
    setRenamed([]);
    focus('recovery');
    load(elsewhere);
    return true;
  }

  const waiting = refusal?.at === 'loading' || refusal?.at === 'failed';
  const asking = differs.length + renamed.length > 0;

  function settled(): void {
    setDiffers([]);
    setRenamed([]);
  }

  return {
    refused,
    recovered: refusal?.at === 'recovered',
    held: waiting || asking,
    placesHidden: waiting,
    panel: (nothing: boolean): ReactNode => (
      <>
        {refusal != null && (
          <RecoveryPanel
            refusal={refusal}
            nothing={nothing}
            onRetry={() => {
              if (elsewhere != null) load(elsewhere);
            }}
          />
        )}
        {latest != null && asking && (
          <Amber title={GW.conflict} focusKey="conflict">
            <dl className="gs-differ">
              {differs.map((field) => (
                <div key={field} className="gs-differ-field">
                  <dt>{LABELS[field]}</dt>
                  <dd>
                    <span className="gs-who">{GW.theirs}</span>
                    {shown(latest, field, groups)}
                  </dd>
                  <dd>
                    <span className="gs-who">{GW.yours}</span>
                    {shown(values, field, groups)}
                  </dd>
                </div>
              ))}
              {renamed.length > 0 && (
                <div className="gs-differ-field">
                  <dt>{GW.companions}</dt>
                  <dd>
                    <span className="gs-who">{GW.theirs}</span>
                    {namesOf(latest, renamed)}
                  </dd>
                  <dd>
                    <span className="gs-who">{GW.yours}</span>
                    {namesOf(values, renamed)}
                  </dd>
                </div>
              )}
            </dl>
            <p className="gs-amber-line">{GW.erasedConflictLine}</p>
            <Pair>
              <Pill
                label={GW.useTheirs}
                onClick={() => {
                  setValues(theirsFor(values, latest, differs, renamed));
                  settled();
                  focus(differs[0] === 'name' ? 'name' : 'recovery');
                }}
              />
              <Pill
                label={GW.keepMine}
                onClick={() => {
                  settled();
                  focus('name');
                }}
              />
            </Pair>
          </Amber>
        )}
      </>
    ),
  };
}

function RecoveryPanel({
  refusal,
  nothing,
  onRetry,
}: {
  refusal: Refusal;
  nothing: boolean;
  onRetry: () => void;
}) {
  const failed = refusal.at === 'failed';
  const title =
    refusal.at === 'loading' ? GW.erasedLoading : failed ? GW.erasedLoadFailed : GW.erasedRecovered;
  const lines =
    refusal.at === 'loading'
      ? []
      : failed
        ? [GW.erasedLoadFailedLine]
        : [
            nothing ? GW.erasedNothing : GW.erasedRecoveredLine,
            ...(refusal.dropped && !nothing ? [GW.erasedDropped] : []),
          ];

  return (
    <Amber
      title={title}
      focusKey="recovery"
      role={failed ? 'alert' : 'status'}
      busy={refusal.at === 'loading'}
    >
      {lines.map((line) => (
        <p key={line} className="gs-amber-line">
          {line}
        </p>
      ))}
      {failed && (
        <Pair>
          <Pill label={GW.tryAgain} onClick={onRetry} />
        </Pair>
      )}
    </Amber>
  );
}
