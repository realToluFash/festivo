import { type ReactNode, useEffect, useId, useState } from 'react';

import { offButton } from '../offButton.ts';
import { Glyph } from '../components/Glyph.tsx';
import { Ask } from '../components/SettingsParts.tsx';
import {
  ANSWERS,
  type AddStart,
  type Answer,
  type EditStart,
  GREET_AS_MOST,
  type Guest,
  type Lines,
  MOST_COMPANIONS,
  type RecordStart,
  type Seated,
  THEIRS,
  type Values,
  companionName,
  dayOf,
  greetAsLength,
  linesOf,
  namedIn,
  phoneShown,
  placeName,
  placeNames,
  placesTo,
  removePlaceName,
  sameName,
  seatedOf,
  startTicks,
  valuesOf,
} from './guests.ts';
import {
  Amber,
  GuestField,
  LanguageField,
  OkLine,
  Pair,
  PhoneField,
  Pill,
  Refused,
  ReplyMark,
} from './GuestsParts.tsx';
import { GW, HOW_TOLD, type HowTold, REPLY_WORDS } from './guestsWords.ts';
import { NEEDS_FIELDS, NO_NEEDS, NW } from './guestNeeds.ts';
import { NeedsSection } from './GuestNeeds.tsx';
import { useLater } from '../useLater.ts';
import { openingOf } from './erasedRecovery.ts';
import { useErasedRecovery } from './GuestsRecovery.tsx';
import { useStaleRefresh } from './GuestsRefresh.tsx';
import { GroupField } from './GuestGroups.tsx';
import { RMW, companionArrived } from './guestRemove.ts';
import type { GuestGroup } from './guestGroups.ts';
import {
  HW,
  type HouseholdRefusal,
  holderTicked,
  householdRefused,
  isHousehold,
  recordRefused,
  settledPlaces,
} from './guestHousehold.ts';
import '../components/GeneralParts.css';

const SAVE_MS = 900;
const SHOWN_COMPANIONS = 3;

/** Where a refusal sends the focus: the first field that failed, in the form's order. */
function firstFailing(lines: Lines): string | null {
  if (lines.name != null) return 'name';
  if (lines.greetAs != null) return 'greet-as';
  if (lines.email != null) return 'email';
  if (lines.number != null) return 'number';
  if (lines.group != null) return 'group';
  for (const [who, found] of Object.entries(lines.needs ?? {})) {
    const field = NEEDS_FIELDS.find((one) => found[one] != null);

    if (field != null) return `${needsKey(who)}-${field}`;
  }

  return null;
}

function needsKey(who: string): string {
  return who === 'guest' ? 'needs' : `needs-${who}`;
}

/** Only the Needs fields: the contact fields keep sc-1468's refusal, a line beside each and none above. */
function needsFailing(lines: Lines): number {
  return Object.values(lines.needs ?? {}).reduce(
    (sum, found) => sum + Object.keys(found).length,
    0,
  );
}

/** sc-3777: which Needs sections are open, `guest` or `c{n}`; a refusal opens every one that failed. */
function useNeedsOpen(start: readonly string[] | undefined) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(start));

  return {
    open,
    toggle: (who: string, next: boolean) =>
      setOpen((was) => {
        const after = new Set(was);

        if (next) after.add(who);
        else after.delete(who);

        return after;
      }),
    openFailing: (lines: Lines) =>
      setOpen((was) => new Set([...was, ...Object.keys(lines.needs ?? {})])),
    closeAll: () => setOpen(new Set()),
  };
}

/** sc-3777's line above a form a Needs field refused. */
function NeedsRefused({ lines }: { lines: Lines }) {
  if (lines.needs == null) return null;

  return <Refused>{NW.toFix(needsFailing(lines))}</Refused>;
}

/** The guest's column becomes the form, Cancel and Save at its head (Events A's rule at a desk). */
export function ColumnHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="gs-col-head">
      <h2 className="gs-col-title" tabIndex={-1} data-focus="form-heading">
        {title}
      </h2>
      <div className="gs-col-actions">{children}</div>
    </div>
  );
}

export function Verb({
  label,
  busy = false,
  held = false,
  onClick,
}: {
  label: string;
  busy?: boolean;
  held?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={held ? 'desk-text is-held' : 'desk-text'}
      aria-busy={busy || undefined}
      {...offButton(held || busy, { dim: false })}
      onClick={onClick}
    >
      {busy ? GW.saving : label}
    </button>
  );
}

/** One companion out of the form; a seated one is asked about first (sc-3773). */
function removeCompanion(values: Values, at: number): Values['companions'] {
  return values.companions.filter((_, index) => index !== at);
}

/** Each seated place a change drops, asked about in turn; the last Remove applies the change (sc-3779). */
interface Removing {
  asks: readonly { name: string; seat: Seated }[];
  after: Values['companions'];
  at: number | null;
}

/** sc-5223: what the Chief case refuses on the form, and the guest's name for its words. */
interface HouseholdGuard {
  name: string;
  refuses: (next: { household: boolean; companions: Values['companions'] }) => boolean;
  start?: HouseholdRefusal;
}

function HouseholdRefused({ id, name }: { id: string; name: string }) {
  return (
    <p id={id} className="desk-error">
      <Glyph name="alert" size={15} weight={2.2} />
      {HW.comingWithout(name)}
    </p>
  );
}

/** sc-1468's places, each named or not, removed at once while nothing is seated (sc-3773). */
function CompanionFields({
  host,
  values,
  said,
  onChange,
  onSaid,
  onAsk,
  seated,
  arrived,
  focus,
  refusedStart = false,
  needs,
  guard,
}: {
  host: string;
  values: Values;
  said: string | null;
  onChange: (next: Partial<Values>) => void;
  onSaid: (said: string) => void;
  onAsk?: (removing: Removing) => void;
  seated?: (id: string | null) => Seated | null;
  arrived?: (id: string | null) => boolean;
  focus: (...keys: string[]) => void;
  refusedStart?: boolean;
  needs: { lines: Lines; open: ReadonlySet<string>; toggle: (who: string, open: boolean) => void };
  guard?: HouseholdGuard;
}) {
  const id = useId();
  const count = values.companions.length;
  const [refusedAt, setRefusedAt] = useState<HouseholdRefusal | null>(guard?.start ?? null);
  const householdError = `${id}-household-refused`;
  const describedBy = (...ids: (string | false | null)[]) =>
    ids.filter(Boolean).join(' ') || undefined;

  const [refused, setRefused] = useState<{ held: number; arrived: boolean } | null>(() => {
    if (!refusedStart) return null;
    const step = placesTo(values.companions, 0, arrived);

    return 'refused' in step ? { held: step.refused, arrived: step.arrived } : null;
  });

  function householdRefuses(
    next: { household: boolean; companions: Values['companions'] },
    at: HouseholdRefusal,
  ): boolean {
    if (guard?.refuses(next) !== true) return false;
    setRefused(null);
    setRefusedAt(at);
    focus(at);
    return true;
  }

  function toPlaces(places: number): void {
    setRefusedAt(null);
    if (places <= 0 && householdRefuses({ household: false, companions: [] }, 'places')) return;
    const step = placesTo(values.companions, places, arrived);

    if ('refused' in step) {
      setRefused({ held: step.refused, arrived: step.arrived });
      focus('places');
      return;
    }
    const asks = values.companions.flatMap((one, at) => {
      const seat = step.companions.includes(one) ? null : (seated?.(one.id) ?? null);

      return seat == null ? [] : [{ name: shownAt(at), seat }];
    });

    if (
      householdRefuses(
        { household: values.household && step.companions.length > 0, companions: step.companions },
        'places',
      )
    )
      return;

    if (asks.length > 0 && onAsk != null) {
      onAsk({ asks, after: step.companions, at: null });
      return;
    }
    setRefused(null);
    onChange({ companions: step.companions });
  }
  const placeholder = (at: number) =>
    host === '' ? '' : placeName(host, placeNames(values.companions), at);
  const shownAt = (at: number) => {
    if (values.companions[at]?.erased === true) return GW.erasedGuest;
    const name = values.companions[at]?.name.trim() ?? '';

    return name !== ''
      ? name
      : placeholder(at) === ''
        ? GW.companionName(at + 1, count)
        : placeholder(at);
  };
  const [all, setAll] = useState(false);
  const seen = (at: number) => all || at < SHOWN_COMPANIONS || values.companions[at]?.id == null;
  const unseen = values.companions.filter((_, at) => !seen(at)).length;

  return (
    <fieldset className="gs-fieldset gs-companions">
      <legend className="gs-legend">{GW.companions}</legend>
      <div className="gs-places">
        <label htmlFor={`${id}-places`} className="desk-label gs-label">
          {GW.placesFor}
        </label>
        <div className="gs-places-row">
          <div
            className={
              refused == null && refusedAt !== 'places' ? 'gs-stepper' : 'gs-stepper is-wrong'
            }
          >
            <button
              type="button"
              className="gs-step"
              aria-label={GW.fewerPlaces}
              {...offButton(count === 0, { dim: true })}
              onClick={() => toPlaces(count - 1)}
            >
              <span aria-hidden="true">−</span>
            </button>
            <input
              id={`${id}-places`}
              type="number"
              inputMode="numeric"
              min={0}
              max={MOST_COMPANIONS}
              value={count}
              data-focus="places"
              aria-invalid={refused != null || refusedAt === 'places'}
              aria-describedby={describedBy(
                `${id}-named`,
                refused != null && `${id}-refused`,
                refusedAt === 'places' && householdError,
              )}
              onChange={(event) => {
                const typed = Number.parseInt(event.target.value, 10);

                if (!Number.isNaN(typed)) toPlaces(typed);
              }}
            />
            <button
              type="button"
              className="gs-step"
              aria-label={GW.morePlaces}
              {...offButton(count >= MOST_COMPANIONS, { dim: true })}
              onClick={() => toPlaces(count + 1)}
            >
              <Glyph name="plus" size={17} weight={2.3} />
            </button>
          </div>
          <p className="gs-count" id={`${id}-named`}>
            {GW.namedOf(namedIn(values.companions), count)}
          </p>
        </div>
        {refused != null && (
          <p id={`${id}-refused`} className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {(refused.arrived ? GW.placesRefusedArrived : GW.placesRefused)(
              host === '' ? GW.thisGuest : host,
              refused.held,
            )}
          </p>
        )}
        {refusedAt === 'places' && guard != null && (
          <HouseholdRefused id={householdError} name={guard.name} />
        )}
      </div>
      {count > 0 && (
        <div className="gs-household">
          <div className="gs-household-row">
            <label htmlFor={`${id}-household`} className="desk-label gs-label">
              {HW.invitedAsHousehold}
            </label>
            <button
              id={`${id}-household`}
              type="button"
              role="switch"
              className={
                refusedAt === 'household'
                  ? 'general-switch gs-household-switch is-wrong'
                  : 'general-switch gs-household-switch'
              }
              aria-checked={values.household}
              aria-invalid={refusedAt === 'household'}
              aria-describedby={describedBy(
                `${id}-household-help`,
                refusedAt === 'household' && householdError,
              )}
              data-focus="household"
              onClick={() => {
                const next = !values.household;

                setRefusedAt(null);
                if (
                  householdRefuses({ household: next, companions: values.companions }, 'household')
                )
                  return;
                onChange({ household: next });
              }}
            >
              <span className="general-track" aria-hidden="true">
                <span className="general-knob" />
              </span>
              <span className="general-word" aria-hidden="true">
                {values.household ? HW.on : HW.off}
              </span>
            </button>
          </div>
          <p id={`${id}-household-help`} className="gs-count">
            {HW.switchHelp}
          </p>
          {refusedAt === 'household' && guard != null && (
            <HouseholdRefused id={householdError} name={guard.name} />
          )}
        </div>
      )}
      {values.companions.map((companion, at) => {
        if (!seen(at)) return null;
        const shown = shownAt(at);
        const stays = arrived?.(companion.id) === true;
        const removeRefused = refusedAt === `remove-${at}`;

        return (
          <div key={at} className="gs-companion-block">
            <div className="gs-companion">
              <div className="desk-box">
                <input
                  type="text"
                  value={companion.name}
                  readOnly={companion.erased === true}
                  placeholder={companion.erased === true ? GW.erasedGuest : placeholder(at)}
                  spellCheck={false}
                  data-focus={`companion-${at}`}
                  aria-label={GW.companionName(at + 1, count)}
                  aria-describedby={stays ? `${id}-stays-${at}` : undefined}
                  onChange={(event) => {
                    if (companion.erased === true) return;
                    setRefused(null);
                    setRefusedAt(null);
                    onChange({
                      companions: values.companions.map((each, index) =>
                        index === at ? { ...each, name: event.target.value } : each,
                      ),
                    });
                  }}
                />
              </div>
              {!stays && (
                <button
                  type="button"
                  className="desk-text gs-remove"
                  data-focus={`remove-${at}`}
                  aria-describedby={removeRefused ? householdError : undefined}
                  aria-label={
                    companion.erased === true
                      ? GW.removeNamed(shown)
                      : removePlaceName(host, placeNames(values.companions), at, shown)
                  }
                  onClick={() => {
                    const after = removeCompanion(values, at);

                    setRefusedAt(null);
                    if (
                      householdRefuses(
                        { household: values.household && after.length > 0, companions: after },
                        `remove-${at}`,
                      )
                    )
                      return;
                    const seat = seated?.(companion.id) ?? null;

                    if (seat != null && onAsk != null) {
                      onAsk({
                        asks: [{ name: shown, seat }],
                        after: removeCompanion(values, at),
                        at,
                      });
                      return;
                    }
                    setRefused(null);
                    onChange({ companions: removeCompanion(values, at) });
                    onSaid(GW.removed(shown));
                    focus(`companion-${at}`, `companion-${at - 1}`, 'places');
                  }}
                >
                  {GW.remove}
                </button>
              )}
            </div>
            {stays && (
              <p id={`${id}-stays-${at}`} className="gs-stays">
                <Glyph name="tick" size={16} weight={2.6} />
                {RMW.companionStays(shown)}
              </p>
            )}
            {removeRefused && guard != null && (
              <HouseholdRefused id={householdError} name={guard.name} />
            )}
            <NeedsSection
              title={NW.theirNeeds}
              needs={companion.needs ?? NO_NEEDS}
              lines={needs.lines.needs?.[`c${at}`] ?? {}}
              open={needs.open.has(`c${at}`)}
              focusKey={`needs-c${at}`}
              onOpen={(open) => needs.toggle(`c${at}`, open)}
              onChange={(next) =>
                onChange({
                  companions: values.companions.map((each, index) =>
                    index === at ? { ...each, needs: next } : each,
                  ),
                })
              }
            />
          </div>
        );
      })}
      {unseen > 0 && (
        <button
          type="button"
          className="desk-text gs-more"
          onClick={() => {
            const next = values.companions.findIndex((_, at) => !seen(at));

            setAll(true);
            focus(`companion-${next}`);
          }}
        >
          {GW.moreCompanions(unseen)}
        </button>
      )}
      {said != null && <OkLine>{said}</OkLine>}
      {count >= MOST_COMPANIONS && <p className="gs-most">{GW.mostCompanions(MOST_COMPANIONS)}</p>}
    </fieldset>
  );
}

/** sc-3960's Greet as, under Full name on Edit guest and Add guest: counted in code points after trimming, no maxlength. */
function GreetAsField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (next: Partial<Values>) => void;
}) {
  return (
    <GuestField
      label={GW.greetAs}
      value={value}
      optional
      error={error}
      help={GW.greetAsHint}
      counter={GW.ofMost(greetAsLength(value), GREET_AS_MOST)}
      focusKey="greet-as"
      autoComplete="off"
      onChange={(greetAs) => onChange({ greetAs })}
    />
  );
}

/** Edit (sc-3773), in place in the guest's column: refused before sending, a duplicate asked about, a colleague's change (412) held at the top. */
export function EditForm({
  guest,
  list,
  groups = [],
  start,
  focus,
  onDirty,
  onCancel,
  onSave,
  onUnchanged,
  onLatest,
}: {
  guest: Guest;
  list: readonly Guest[];
  groups?: readonly GuestGroup[];
  start: EditStart;
  focus: (...keys: string[]) => void;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSave: (values: Values) => void;
  onUnchanged: () => void;
  onLatest: (guest: Guest) => void;
}) {
  const later = useLater();
  const [opening] = useState(() => openingOf(guest, start));
  const [base, setBase] = useState(opening.base);
  const [values, setValues] = useState<Values>(opening.values);
  const recovery = useErasedRecovery({
    guest,
    opening,
    values,
    base,
    setValues,
    setBase,
    focus,
    onLatest,
    groups,
  });
  const refresh = useStaleRefresh({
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
    recover: recovery.recover,
    groups,
  });
  const [tried, setTried] = useState(start.tried ?? false);
  const [duplicate, setDuplicate] = useState<'asked' | 'kept' | null>(
    start.duplicate === true ? 'asked' : null,
  );
  const [conflict, setConflict] = useState(start.conflict ?? false);
  const held = conflict || recovery.held || refresh.held;
  const [failed, setFailed] = useState(start.notSaved ?? false);
  const [said, setSaid] = useState<string | null>(
    start.removed == null ? null : GW.removed(start.removed),
  );
  const [removing, setRemoving] = useState<Removing | null>(() => {
    const at = values.companions.findIndex((one) => one.id === start.removing);
    const seat = seatedOf(guest, start.removing ?? null);
    const name = values.companions[at]?.name ?? '';

    return at < 0 || seat == null
      ? null
      : { asks: [{ name, seat }], after: removeCompanion(values, at), at };
  });
  const asking = removing?.asks[0];
  const [busy, setBusy] = useState(false);
  const opened = useNeedsOpen(start.needs);
  const lines = tried ? linesOf(values, groups) : {};
  const dirty = JSON.stringify(values) !== JSON.stringify(base) || start.removed != null;

  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  function change(next: Partial<Values>): void {
    setValues((was) => settledPlaces({ ...was, ...next }));
    if (next.name != null && duplicate === 'asked') setDuplicate(null);
  }

  function send(): void {
    setBusy(true);
    later(SAVE_MS, () => {
      if (recovery.refused() || refresh.refused()) setBusy(false);
      else onSave(values);
    });
  }

  function save(): void {
    if (busy || held) return;
    const found = linesOf(values, groups);
    const first = firstFailing(found);

    if (first != null) {
      setTried(true);
      opened.openFailing(found);
      focus(first);
      return;
    }
    if (recovery.recovered && !dirty) {
      onUnchanged();
      return;
    }
    if (duplicate !== 'kept' && sameName(list, values.name, guest.id) != null) {
      setDuplicate('asked');
      focus('duplicate');
      return;
    }
    setFailed(false);
    send();
  }

  return (
    <div className="gs-form">
      <ColumnHead title={GW.editGuest}>
        <Verb label={GW.cancel} onClick={onCancel} />
        <Verb label={GW.save} busy={busy || refresh.loading} held={held} onClick={save} />
      </ColumnHead>
      {failed && <Refused>{GW.notSaved}</Refused>}
      {refresh.panel()}
      {recovery.panel(!dirty)}
      <NeedsRefused lines={lines} />
      {conflict && (
        <Amber title={GW.conflict} focusKey="conflict">
          <dl className="gs-differ">
            {[
              [GW.emailAddress, THEIRS.email, values.email],
              [GW.mobileNumber, `+44 ${THEIRS.number}`, phoneShown(values)],
            ].map(([label, theirs, yours]) => (
              <div key={label} className="gs-differ-field">
                <dt>{label}</dt>
                <dd>
                  <span className="gs-who">{GW.theirs}</span>
                  {theirs}
                </dd>
                <dd>
                  <span className="gs-who">{GW.yours}</span>
                  {yours}
                </dd>
              </div>
            ))}
          </dl>
          <p className="gs-amber-line">{GW.conflictLine}</p>
          <Pair>
            <Pill
              label={GW.useTheirs}
              onClick={() => {
                change({ email: THEIRS.email, number: THEIRS.number });
                setConflict(false);
                focus('email');
              }}
            />
            <Pill
              label={GW.keepMine}
              onClick={() => {
                setConflict(false);
                focus('name');
              }}
            />
          </Pair>
        </Amber>
      )}
      {duplicate === 'asked' && (
        <Amber title={GW.duplicate(values.name.trim())} focusKey="duplicate">
          <p className="gs-amber-line">{GW.duplicateLine}</p>
          <Pair>
            <Pill
              label={GW.saveAnyway}
              onClick={() => {
                setDuplicate('kept');
                send();
              }}
            />
            <Pill
              label={GW.changeName}
              onClick={() => {
                setDuplicate(null);
                focus('name');
              }}
            />
          </Pair>
        </Amber>
      )}
      <div className="desk-fields gs-fields">
        <GuestField
          label={GW.fullName}
          value={values.name}
          error={lines.name}
          focusKey="name"
          autoComplete="off"
          onChange={(name) => change({ name })}
        />
        <GreetAsField value={values.greetAs} error={lines.greetAs} onChange={change} />
        <GuestField
          label={GW.emailAddress}
          value={values.email}
          optional
          type="email"
          error={lines.email}
          focusKey="email"
          autoComplete="off"
          onChange={(email) => change({ email })}
        />
        <PhoneField values={values} error={lines.number} help={GW.keepsLink} onChange={change} />
        <LanguageField
          value={values.language}
          chose={guest.chose}
          onChange={(language) => change({ language })}
        />
        <GroupField
          groups={groups}
          value={values.group}
          error={lines.group}
          start={start.group}
          onChange={(group) => change({ group })}
        />
        <NeedsSection
          title={NW.needs}
          needs={values.needs}
          lines={lines.needs?.guest ?? {}}
          open={opened.open.has('guest')}
          focusKey="needs"
          onOpen={(open) => opened.toggle('guest', open)}
          onChange={(needs) => change({ needs })}
        />
        {recovery.placesHidden || refresh.placesHidden ? (
          <p className="gs-amber-line">{GW.erasedPlacesWait}</p>
        ) : (
          <CompanionFields
            host={values.name.trim()}
            values={values}
            said={said}
            onChange={change}
            onSaid={setSaid}
            onAsk={setRemoving}
            seated={(id) => seatedOf(guest, id)}
            arrived={(id) => companionArrived(guest, id)}
            focus={focus}
            refusedStart={start.placesRefused === true}
            needs={{ lines, open: opened.open, toggle: opened.toggle }}
            guard={{
              name: guest.name,
              refuses: (next) => householdRefused(guest, next),
              ...(start.householdRefused == null ? {} : { start: start.householdRefused }),
            }}
          />
        )}
      </div>
      {removing != null && asking != null && (
        <Ask
          key={removing.asks.length}
          title={GW.removeTitle(asking.name)}
          line={GW.seatedLine(asking.name, asking.seat.table, asking.seat.meal)}
          keep={GW.cancel}
          go={GW.remove}
          onKeep={() => setRemoving(null)}
          onGo={() => {
            const { asks, after, at } = removing;

            if (asks.length > 1) {
              setRemoving({ ...removing, asks: asks.slice(1) });
              return;
            }
            setRemoving(null);
            change({ companions: after });
            if (at == null) {
              focus('places');
              return;
            }
            setSaid(GW.removed(asking.name));
            focus(`companion-${at}`, `companion-${at - 1}`, 'places');
          }}
        />
      )}
    </div>
  );
}

/** Record a reply (sc-3787), in place: the guest's own three answers, how they told you, who comes with them; nothing chosen when it opens. */
export function RecordForm({
  guest,
  start,
  focus,
  onDirty,
  onCancel,
  onSave,
}: {
  guest: Guest;
  start: RecordStart;
  focus: (...keys: string[]) => void;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSave: (answer: Answer, how: HowTold, ticked: ReadonlySet<string>) => void;
}) {
  const id = useId();
  const later = useLater();
  const [answer, setAnswer] = useState<Answer | null>(start.answer ?? null);
  const [how, setHow] = useState<HowTold | null>(start.how ?? null);
  const [tried, setTried] = useState(start.tried ?? false);
  const [replace, setReplace] = useState<'asked' | 'kept' | null>(
    start.replace === true ? 'asked' : null,
  );
  const [failed, setFailed] = useState(start.notSaved ?? false);
  const household = isHousehold(guest);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() =>
    start.ticked != null
      ? new Set(start.ticked)
      : holderTicked(guest)
        ? new Set([guest.id, ...startTicks(guest)])
        : startTicks(guest),
  );
  const [noneTicked, setNoneTicked] = useState(start.householdRefused ?? false);
  const [busy, setBusy] = useState(false);
  const ownReply =
    guest.recorded == null &&
    guest.replied != null &&
    (guest.reply === 'coming' || guest.reply === 'notSure' || guest.reply === 'notComing');
  const noAnswer = tried && answer == null;
  const noHow = tried && how == null;

  useEffect(() => onDirty(answer != null || how != null), [answer, how, onDirty]);

  function commit(chosen: Answer, told: HowTold): void {
    setFailed(false);
    setBusy(true);
    later(SAVE_MS, () => onSave(chosen, told, ticked));
  }

  function save(): void {
    if (busy) return;
    if (answer == null || how == null) {
      setTried(true);
      focus(answer == null ? 'answer-coming' : 'how-0');
      return;
    }
    if (recordRefused(guest, answer, ticked)) {
      setNoneTicked(true);
      focus(`tick-${guest.id}`);
      return;
    }
    if (ownReply && replace !== 'kept') {
      setReplace('asked');
      focus('replace-heading');
      return;
    }
    commit(answer, how);
  }

  return (
    <div className="gs-form">
      <ColumnHead title={GW.recordReply}>
        <Verb label={GW.cancel} onClick={onCancel} />
        <Verb label={GW.save} busy={busy} onClick={save} />
      </ColumnHead>
      {failed && <Refused>{GW.notSaved}</Refused>}
      {replace === 'asked' && ownReply && (
        <Amber
          title={GW.replaceAsk(guest.name, REPLY_WORDS[guest.reply], dayOf(guest.replied ?? ''))}
          focusKey="replace-heading"
        >
          <p className="gs-amber-line">{GW.replaceAskLine}</p>
          <Pair>
            <Pill
              primary
              label={GW.replaceTheirs}
              onClick={() => {
                setReplace('kept');
                if (answer != null && how != null) commit(answer, how);
                else focus('answer-coming');
              }}
            />
            <Pill label={GW.keepTheirs} onClick={onCancel} />
          </Pair>
        </Amber>
      )}
      <p className="desk-line">{GW.forName(guest.name)}</p>
      <fieldset
        className="gs-fieldset"
        aria-describedby={noAnswer ? `${id}-answer-error` : undefined}
      >
        <legend className="gs-legend">{GW.theirReply}</legend>
        <div className="gs-answers">
          {ANSWERS.map((one) => (
            <label
              key={one}
              className={['gs-answer', answer === one && 'is-lit', noAnswer && 'is-wrong']
                .filter(Boolean)
                .join(' ')}
            >
              <span className="gs-answer-lead">
                <ReplyMark reply={one} size={28} />
              </span>
              <span className="gs-answer-word">{REPLY_WORDS[one]}</span>
              <input
                type="radio"
                className="desk-radio gs-radio"
                name={`${id}-answer`}
                checked={answer === one}
                data-focus={`answer-${one}`}
                onChange={() => {
                  setAnswer(one);
                  setNoneTicked(false);
                }}
              />
            </label>
          ))}
        </div>
        {noAnswer && (
          <p id={`${id}-answer-error`} className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {GW.chooseReply}
          </p>
        )}
      </fieldset>
      <fieldset className="gs-fieldset" aria-describedby={noHow ? `${id}-how-error` : undefined}>
        <legend className="gs-legend">{GW.howTold}</legend>
        <div className="gs-chips">
          {HOW_TOLD.map((one, at) => (
            <label
              key={one}
              className={['gs-chip', how === one && 'is-on', noHow && 'is-wrong']
                .filter(Boolean)
                .join(' ')}
            >
              <input
                type="radio"
                className="gs-chip-input"
                name={`${id}-how`}
                checked={how === one}
                data-focus={`how-${at}`}
                onChange={() => setHow(one)}
              />
              {how === one && <Glyph name="tick" size={15} weight={2.8} />}
              {one}
            </label>
          ))}
        </div>
        {noHow && (
          <p id={`${id}-how-error`} className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {GW.chooseHow}
          </p>
        )}
      </fieldset>
      {answer === 'coming' && (household || guest.companions.length > 0) && (
        <fieldset
          className="gs-fieldset"
          aria-describedby={noneTicked ? `${id}-ticks-error` : undefined}
        >
          <legend className="gs-legend">{household ? HW.whoComing : GW.whoComing}</legend>
          <p className="desk-note">
            {household
              ? HW.people(guest.companions.length + 1, ticked.size)
              : GW.places(guest.companions.length, ticked.size)}
          </p>
          {noneTicked && (
            <p id={`${id}-ticks-error`} className="desk-error">
              <Glyph name="alert" size={15} weight={2.2} />
              {HW.tickWhoComing}
            </p>
          )}
          {[
            ...(household ? [{ id: guest.id, name: guest.name, holder: true }] : []),
            ...guest.companions.map((companion) => ({
              id: companion.id,
              name: companionName(guest, companion),
              holder: false,
            })),
          ].map((row) => (
            <label key={row.id} className="gs-tick">
              <input
                type="checkbox"
                className="gs-box"
                checked={ticked.has(row.id)}
                data-focus={`tick-${row.id}`}
                aria-invalid={noneTicked || undefined}
                aria-describedby={noneTicked ? `${id}-ticks-error` : undefined}
                onChange={() => {
                  setNoneTicked(false);
                  setTicked((was) => {
                    const next = new Set(was);

                    if (next.has(row.id)) next.delete(row.id);
                    else next.add(row.id);

                    return next;
                  });
                }}
              />
              {row.name}
              {row.holder && (
                <>
                  {' '}
                  <span className="gs-named-by">{HW.invitationHolder}</span>
                </>
              )}
            </label>
          ))}
        </fieldset>
      )}
      <p className="desk-note">{GW.recordFoot(guest.name)}</p>
    </div>
  );
}

/** Add guest (sc-1468), in place: it stays open after each guest, the form cleared and focus back on Full name. */
export function AddForm({
  list,
  groups = [],
  start,
  focus,
  onDone,
  onAdd,
}: {
  list: readonly Guest[];
  groups?: readonly GuestGroup[];
  start: AddStart;
  focus: (...keys: string[]) => void;
  onDone: () => void;
  onAdd: (values: Values) => void;
}) {
  const [values, setValues] = useState<Values>(() => ({ ...valuesOf(null), ...start.values }));
  const [tried, setTried] = useState(start.tried ?? false);
  const [duplicate, setDuplicate] = useState(start.duplicate ?? false);
  const [failed, setFailed] = useState(start.notAdded ?? false);
  const [said, setSaid] = useState<string | null>(
    start.added == null ? null : GW.justAdded(start.added),
  );
  const [companionSaid, setCompanionSaid] = useState<string | null>(null);
  const opened = useNeedsOpen(start.needs);
  const [round, setRound] = useState(0);
  const lines = tried ? linesOf(values, groups) : {};

  function change(next: Partial<Values>): void {
    setValues((was) => settledPlaces({ ...was, ...next }));
    if (next.name != null) setDuplicate(false);
  }

  function add(kept = false): void {
    const found = linesOf(values, groups);
    const first = firstFailing(found);

    if (first != null) {
      setTried(true);
      opened.openFailing(found);
      focus(first);
      return;
    }
    if (!kept && sameName(list, values.name, null) != null) {
      setDuplicate(true);
      focus('duplicate');
      return;
    }
    onAdd(values);
    setSaid(GW.justAdded(values.name.trim()));
    setValues(valuesOf(null));
    setTried(false);
    setDuplicate(false);
    setFailed(false);
    setCompanionSaid(null);
    setRound((was) => was + 1);
    opened.closeAll();
    focus('name');
  }

  return (
    <div className="gs-form">
      <ColumnHead title={GW.addGuest}>
        <Verb label={GW.done} onClick={onDone} />
      </ColumnHead>
      {said != null && <OkLine>{said}</OkLine>}
      {failed && <Refused>{GW.notAdded}</Refused>}
      <NeedsRefused lines={lines} />
      <div className="desk-fields gs-fields">
        <GuestField
          label={GW.fullName}
          value={values.name}
          error={lines.name}
          focusKey="name"
          autoComplete="off"
          onChange={(name) => change({ name })}
        />
        <GreetAsField value={values.greetAs} error={lines.greetAs} onChange={change} />
        <GuestField
          label={GW.emailAddress}
          value={values.email}
          optional
          type="email"
          error={lines.email}
          focusKey="email"
          autoComplete="off"
          onChange={(email) => change({ email })}
        />
        <PhoneField values={values} error={lines.number} onChange={change} />
        <LanguageField
          value={values.language}
          chose={null}
          onChange={(language) => change({ language })}
        />
        <GroupField
          key={round}
          groups={groups}
          value={values.group}
          error={lines.group}
          start={round === 0 ? start.group : undefined}
          onChange={(group) => change({ group })}
        />
        <NeedsSection
          title={NW.needs}
          needs={values.needs}
          lines={lines.needs?.guest ?? {}}
          open={opened.open.has('guest')}
          focusKey="needs"
          onOpen={(open) => opened.toggle('guest', open)}
          onChange={(needs) => change({ needs })}
        />
        {duplicate && (
          <Amber title={GW.duplicate(values.name.trim())} focusKey="duplicate">
            <Pair>
              <Pill primary label={GW.addAnyway} onClick={() => add(true)} />
              <Pill
                label={GW.cancel}
                onClick={() => {
                  setDuplicate(false);
                  focus('name');
                }}
              />
            </Pair>
          </Amber>
        )}
        <CompanionFields
          host={values.name.trim()}
          values={values}
          said={companionSaid}
          onChange={change}
          onSaid={setCompanionSaid}
          focus={focus}
          refusedStart={start.placesRefused === true}
          needs={{ lines, open: opened.open, toggle: opened.toggle }}
        />
      </div>
      <Pill primary tall label={GW.addGuest} onClick={() => add()} />
    </div>
  );
}
