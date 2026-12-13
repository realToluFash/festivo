import {
  ApiError,
  type MeasurementSystem,
  type SeatingLayout,
  type SeatingPlan,
} from '@soirely/api-client';
import { CHAIR_RADIUS_CM, isRoundShape, rowExtent } from '@soirely/domain';
import { type TFunction } from 'i18next';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { BackHead, Line, type PlanApi, Refused } from './SeatingParts.tsx';
import {
  altOf,
  byName,
  countWords,
  lengthIn,
  nameDefault,
  nameRefusal,
  sizeWords,
} from './seatingLayouts.ts';

import './seatingLayouts.css';

type Loaded =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; layouts: SeatingLayout[]; limit: number };

function useLayouts(organisationId: string) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });

  useEffect(() => {
    let current = true;

    api.seatingLayouts(organisationId).then(
      ({ layouts, limit }) => current && setLoaded({ kind: 'ready', layouts, limit }),
      () => current && setLoaded({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [organisationId]);

  return [loaded, setLoaded] as const;
}

function focusOn(key: string): void {
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`.st-panel [data-focus="${key}"]`)?.focus(),
  );
}

/** Drawn to scale from the layout's room, its features and its furniture. */
export function LayoutPicture({
  layout,
  system,
  big = false,
}: {
  layout: SeatingLayout;
  system: MeasurementSystem;
  big?: boolean;
}) {
  const { t } = useTranslation();
  const { room } = layout;
  const turn = (x: number, y: number, rotation: number) => `rotate(${rotation} ${x} ${y})`;

  return (
    <svg
      className={big ? 'lay-pic is-big' : 'lay-pic'}
      width={big ? 480 : 96}
      height={big ? 360 : 72}
      viewBox={`-60 -60 ${room.widthCm + 120} ${room.lengthCm + 120}`}
      role="img"
      aria-label={altOf(t, layout, system)}
    >
      <rect className="lay-pic-floor" x={0} y={0} width={room.widthCm} height={room.lengthCm} />
      {room.features.map((one, i) =>
        one.shape === 'oval' ? (
          <ellipse
            key={`f${i}`}
            className="lay-pic-feature"
            cx={one.xCm}
            cy={one.yCm}
            rx={one.widthCm / 2}
            ry={one.lengthCm / 2}
            transform={turn(one.xCm, one.yCm, one.rotation)}
          />
        ) : (
          <rect
            key={`f${i}`}
            className="lay-pic-feature"
            x={one.xCm - one.widthCm / 2}
            y={one.yCm - one.lengthCm / 2}
            width={one.widthCm}
            height={one.lengthCm}
            transform={turn(one.xCm, one.yCm, one.rotation)}
          />
        ),
      )}
      {room.tables.map((one, i) =>
        isRoundShape(one.shape) ? (
          <circle
            key={`t${i}`}
            className="lay-pic-table"
            cx={one.xCm}
            cy={one.yCm}
            r={one.widthCm / 2}
          />
        ) : (
          <rect
            key={`t${i}`}
            className="lay-pic-table"
            x={one.xCm - one.widthCm / 2}
            y={one.yCm - one.lengthCm / 2}
            width={one.widthCm}
            height={one.lengthCm}
            transform={turn(one.xCm, one.yCm, one.rotation)}
          />
        ),
      )}
      {room.rows.map((one, i) => {
        const [ex, ey] = rowExtent(one);

        return (
          <rect
            key={`r${i}`}
            className="lay-pic-table"
            x={one.xCm - ex}
            y={one.yCm - ey}
            width={ex * 2}
            height={ey * 2}
            transform={turn(one.xCm, one.yCm, one.rotation)}
          />
        );
      })}
      {room.singleSeats.map((one, i) => (
        <circle
          key={`s${i}`}
          className="lay-pic-table"
          cx={one.xCm}
          cy={one.yCm}
          r={CHAIR_RADIUS_CM}
        />
      ))}
    </svg>
  );
}

function Words({
  layout,
  system,
  id,
}: {
  layout: SeatingLayout;
  system: MeasurementSystem;
  id?: string;
}) {
  const { t } = useTranslation();

  return (
    <span className="st-row-words lay-row-words">
      <span className="st-row-name" id={id == null ? undefined : `${id}-name`}>
        {layout.name}
      </span>
      <span className="st-row-line" id={id == null ? undefined : `${id}-size`}>
        {t('seating.layouts.size', sizeWords(t, layout, system))}
      </span>
      <span className="st-row-line" id={id == null ? undefined : `${id}-counts`}>
        {t('seating.layouts.counts', countWords(t, layout))}
      </span>
    </span>
  );
}

function FieldRefusal({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} className="st-field-error">
      <Glyph name="alert" size={15} weight={2.2} />
      <span>{children}</span>
    </p>
  );
}

function NameField({
  fieldKey,
  label,
  value,
  error,
  onChange,
}: {
  fieldKey: string;
  label: string;
  value: string;
  error: string | null;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="st-field">
      <label htmlFor={id} className="st-label">
        {label}
      </label>
      <div className={error == null ? 'st-box' : 'st-box is-wrong'}>
        <input
          id={id}
          data-focus={fieldKey}
          type="text"
          value={value}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error != null}
          aria-describedby={`${id}-count${error == null ? '' : ` ${id}-error`}`}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <p id={`${id}-count`} className="st-field-hint">
        {t('seating.layouts.counter', { count: lengthIn(value) })}
      </p>
      {error != null && <FieldRefusal id={`${id}-error`}>{error}</FieldRefusal>}
    </div>
  );
}

/** The server's refusal of a name, beside the field; anything else is said above the buttons. */
function refusalOf(t: TFunction, error: unknown): { name: string } | { said: string } {
  if (error instanceof ApiError) {
    const name = error.fieldErrors().name;

    if (name != null) return { name };
    if (error.is('seating_layout_limit')) return { said: t('seating.layouts.limit') };
  }
  return { said: t('seating.notSaved') };
}

function SaveForm({
  ctx,
  plan,
  onSaved,
  onCancel,
}: {
  ctx: PlanApi;
  plan: SeatingPlan;
  onSaved: (layout: SeatingLayout) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(() => nameDefault(plan.roomName, ctx.event.venue?.name ?? null));
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(): Promise<void> {
    if (busy) return;
    const refused = nameRefusal(t, name);

    setSaid(null);
    if (refused != null) {
      setError(refused);
      focusOn('layoutName');
      return;
    }
    setBusy(true);
    try {
      onSaved(await api.saveSeatingLayout(ctx.event.id, name.trim()));
    } catch (failure) {
      const refusal = refusalOf(t, failure);

      if ('name' in refusal) {
        setError(refusal.name);
        focusOn('layoutName');
      } else setSaid(refusal.said);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="st-stack is-tight lay-save"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3 className="lay-sub">{t('seating.layouts.saveAs')}</h3>
      <NameField
        fieldKey="layoutName"
        label={t('seating.layouts.name')}
        value={name}
        error={error}
        onChange={(text) => {
          setName(text);
          setError(null);
        }}
      />
      <dl className="lay-holds">
        <dt>{t('seating.layouts.saved')}</dt>
        <dd>{t('seating.layouts.savedLine')}</dd>
        <dt>{t('seating.layouts.never')}</dt>
        <dd>{t('seating.layouts.neverLine')}</dd>
      </dl>
      {said != null && <Refused>{said}</Refused>}
      <div className="lay-buttons">
        <button type="submit" className="button button-primary" aria-busy={busy || undefined}>
          {t('seating.layouts.save')}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          {t('seating.layouts.cancel')}
        </button>
      </div>
    </form>
  );
}

function RenameRow({
  organisationId,
  layout,
  onRenamed,
  onCancel,
}: {
  organisationId: string;
  layout: SeatingLayout;
  onRenamed: (layout: SeatingLayout) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(layout.name);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function rename(): Promise<void> {
    if (busy) return;
    const refused = nameRefusal(t, name);

    setSaid(null);
    if (refused != null) {
      setError(refused);
      focusOn('layoutRename');
      return;
    }
    setBusy(true);
    try {
      onRenamed(await api.renameSeatingLayout(organisationId, layout.id, name.trim()));
    } catch (failure) {
      const refusal = refusalOf(t, failure);

      if ('name' in refusal) {
        setError(refusal.name);
        focusOn('layoutRename');
      } else setSaid(refusal.said);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="lay-row is-renaming">
      <form
        className="st-stack is-tight"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void rename();
        }}
      >
        <NameField
          fieldKey="layoutRename"
          label={t('seating.layouts.renameNamed', { name: layout.name })}
          value={name}
          error={error}
          onChange={(text) => {
            setName(text);
            setError(null);
          }}
        />
        {said != null && <Refused>{said}</Refused>}
        <div className="lay-buttons">
          <button type="submit" className="button button-primary" aria-busy={busy || undefined}>
            {t('seating.layouts.save')}
          </button>
          <button type="button" className="button" onClick={onCancel}>
            {t('seating.layouts.cancel')}
          </button>
        </div>
      </form>
    </li>
  );
}

function DeleteAsk({
  organisationId,
  layout,
  onDeleted,
  onKeep,
}: {
  organisationId: string;
  layout: SeatingLayout;
  onDeleted: () => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <Ask
      title={t('seating.layouts.deleteAsk', { name: layout.name })}
      line={t('seating.layouts.deleteLine')}
      keep={t('seating.layouts.keep')}
      go={t('seating.layouts.delete')}
      busy={busy ? t('seating.layouts.delete') : undefined}
      failed={failed ? t('seating.notSaved') : undefined}
      onKeep={onKeep}
      onGo={() => {
        setBusy(true);
        setFailed(false);
        api.deleteSeatingLayout(organisationId, layout.id).then(onDeleted, (error: unknown) => {
          if (error instanceof ApiError && error.status === 404) onDeleted();
          else {
            setBusy(false);
            setFailed(true);
          }
        });
      }}
    />
  );
}

/** Save as a layout and the organisation's layouts, each with Rename and Delete (sc-4718). */
export function LayoutsPanel({
  ctx,
  plan,
  onTold,
}: {
  ctx: PlanApi;
  plan: SeatingPlan;
  onTold: (words: string) => void;
}) {
  const { t } = useTranslation();
  const organisationId = ctx.event.organisationId;
  const [loaded, setLoaded] = useLayouts(organisationId);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SeatingLayout | null>(null);
  const layouts = loaded.kind === 'ready' ? byName(loaded.layouts, currentLocale()) : [];
  const change = (next: (was: SeatingLayout[]) => SeatingLayout[]) =>
    setLoaded((was) => (was.kind === 'ready' ? { ...was, layouts: next(was.layouts) } : was));

  return (
    <>
      <BackHead
        title={t('seating.layouts.layouts')}
        {...(loaded.kind === 'ready'
          ? { line: t('seating.layouts.line', { count: layouts.length, limit: loaded.limit }) }
          : {})}
        onClose={() => ctx.open(null)}
      />
      {saving ? (
        <SaveForm
          ctx={ctx}
          plan={plan}
          onCancel={() => setSaving(false)}
          onSaved={(layout) => {
            change((was) => [...was, layout]);
            setSaving(false);
            onTold(t('seating.layouts.savedAs'));
          }}
        />
      ) : (
        <div className="st-stack is-tight">
          <button
            type="button"
            className="button button-primary st-wide"
            onClick={() => {
              setRenaming(null);
              setSaving(true);
              focusOn('layoutName');
            }}
          >
            {t('seating.layouts.saveAs')}
          </button>
          <Line>{t('seating.layouts.saveLine')}</Line>
        </div>
      )}
      {loaded.kind === 'failed' && <Refused>{t('seating.layouts.notLoaded')}</Refused>}
      {loaded.kind === 'ready' && layouts.length === 0 && (
        <div>
          <Line tone="ink">{t('seating.layouts.noLayouts')}</Line>
          <Line>{t('seating.layouts.noLayoutsLine')}</Line>
        </div>
      )}
      {layouts.length > 0 && (
        <ul className="lay-list">
          {layouts.map((layout) =>
            renaming === layout.id ? (
              <RenameRow
                key={layout.id}
                organisationId={organisationId}
                layout={layout}
                onCancel={() => setRenaming(null)}
                onRenamed={(renamed) => {
                  change((was) => was.map((one) => (one.id === renamed.id ? renamed : one)));
                  setRenaming(null);
                }}
              />
            ) : (
              <li key={layout.id} className="lay-row">
                <LayoutPicture layout={layout} system={ctx.system} />
                <Words layout={layout} system={ctx.system} />
                <span className="lay-row-acts">
                  <button
                    type="button"
                    className="desk-text"
                    aria-label={t('seating.layouts.renameNamed', { name: layout.name })}
                    onClick={() => {
                      setSaving(false);
                      setRenaming(layout.id);
                      focusOn('layoutRename');
                    }}
                  >
                    {t('seating.layouts.rename')}
                  </button>
                  <button
                    type="button"
                    className="desk-text is-red"
                    aria-label={t('seating.layouts.deleteNamed', { name: layout.name })}
                    onClick={() => setDeleting(layout)}
                  >
                    {t('seating.layouts.deleteShort')}
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {deleting != null && (
        <DeleteAsk
          organisationId={organisationId}
          layout={deleting}
          onKeep={() => setDeleting(null)}
          onDeleted={() => {
            change((was) => was.filter((one) => one.id !== deleting.id));
            setDeleting(null);
            onTold(t('seating.layouts.deleted', { name: deleting.name }));
          }}
        />
      )}
    </>
  );
}

function Choice({
  layout,
  system,
  first,
  on,
  off,
  onChoose,
}: {
  layout: SeatingLayout;
  system: MeasurementSystem;
  first: boolean;
  on: boolean;
  off: boolean;
  onChoose: () => void;
}) {
  const id = useId();

  return (
    <label className={on ? 'lay-choice is-on' : 'lay-choice'}>
      <input
        type="radio"
        name="layout"
        value={layout.id}
        data-focus={first ? 'layoutChoice' : undefined}
        checked={on}
        disabled={off}
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-size ${id}-counts`}
        onChange={onChoose}
      />
      <LayoutPicture layout={layout} system={system} />
      <Words layout={layout} system={system} id={id} />
    </label>
  );
}

/** Start from a layout, on an event with no plan: the plan becomes a copy of the chosen layout, nobody seated. */
export function FromLayoutPanel({
  ctx,
  chosen,
  onChosen,
  onTold,
}: {
  ctx: PlanApi;
  chosen: SeatingLayout | null;
  onChosen: (layout: SeatingLayout | null) => void;
  onTold: (words: string) => void;
}) {
  const { t } = useTranslation();
  const [loaded] = useLayouts(ctx.event.organisationId);
  const [chooseError, setChooseError] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const legend = useId();
  const close = () => {
    onChosen(null);
    ctx.open(null);
  };

  async function use(): Promise<void> {
    if (busy) return;
    if (chosen == null) {
      setChooseError(true);
      focusOn('layoutChoice');
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      ctx.adopt(await api.startSeatingPlanFromLayout(ctx.event.id, chosen.id));
      onTold(t('seating.layouts.used', { name: chosen.name }));
      close();
    } catch (error) {
      if (error instanceof ApiError && error.is('seating_plan_exists')) setConflict(true);
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function showPlan(): Promise<void> {
    try {
      ctx.adopt(await api.seating(ctx.event.id));
      close();
    } catch {
      setFailed(true);
    }
  }

  if (loaded.kind === 'loading')
    return <BackHead title={t('seating.layouts.startFrom')} onClose={close} />;

  if (loaded.kind === 'failed' || loaded.layouts.length === 0)
    return (
      <>
        <BackHead title={t('seating.layouts.startFrom')} onClose={close} />
        {loaded.kind === 'failed' ? (
          <Refused>{t('seating.layouts.notLoaded')}</Refused>
        ) : (
          <div>
            <Line tone="ink">{t('seating.layouts.noneSaved')}</Line>
            <Line>{t('seating.layouts.noneSavedLine')}</Line>
          </div>
        )}
        <button type="button" className="button st-wide" onClick={close}>
          {t('seating.layouts.close')}
        </button>
      </>
    );

  const layouts = byName(loaded.layouts, currentLocale());

  return (
    <form
      className="st-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void use();
      }}
    >
      <BackHead
        title={t('seating.layouts.startFrom')}
        line={t('seating.layouts.startFromLine')}
        onClose={close}
      />
      <fieldset
        className="lay-choices"
        aria-labelledby={legend}
        aria-invalid={chooseError || undefined}
      >
        <legend id={legend} className="st-label">
          {t('seating.layouts.chooseLegend')}
        </legend>
        {layouts.map((layout, index) => (
          <Choice
            key={layout.id}
            layout={layout}
            system={ctx.system}
            first={index === 0}
            on={chosen?.id === layout.id}
            off={conflict}
            onChoose={() => {
              onChosen(layout);
              setChooseError(false);
            }}
          />
        ))}
      </fieldset>
      {chooseError && <FieldRefusal>{t('seating.layouts.choose')}</FieldRefusal>}
      {failed && <Refused>{t('seating.notSaved')}</Refused>}
      {conflict ? (
        <>
          <Refused>{t('seating.layouts.conflict')}</Refused>
          <button
            type="button"
            className="button button-primary st-wide"
            onClick={() => void showPlan()}
          >
            {t('seating.layouts.showPlan')}
          </button>
        </>
      ) : (
        <div className="lay-buttons">
          <button type="submit" className="button button-primary" aria-busy={busy || undefined}>
            {t('seating.layouts.use')}
          </button>
          <button type="button" className="button" onClick={close}>
            {t('seating.layouts.cancel')}
          </button>
        </div>
      )}
    </form>
  );
}

/** The room beside the picker: the chosen layout at 480 × 360, or a line until one is chosen. */
export function LayoutPreview({
  layout,
  system,
}: {
  layout: SeatingLayout | null;
  system: MeasurementSystem;
}) {
  const { t } = useTranslation();

  return (
    <div className="lay-preview">
      {layout == null ? (
        <p className="lay-preview-hint">{t('seating.layouts.chooseHint')}</p>
      ) : (
        <figure className="lay-preview-room">
          <LayoutPicture layout={layout} system={system} big />
          <figcaption>
            <Words layout={layout} system={system} />
          </figcaption>
        </figure>
      )}
    </div>
  );
}
