import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Icon } from './SeatingGlyph.tsx';
import { BackHead, Line } from './SeatingPanel.tsx';
import { type Item, type Units, samplePlan, CHAIR_R, extent } from './seating.ts';
import { useSeating } from './seatingContext.ts';
import {
  type Layout,
  LAYOUT_LIMIT,
  LW,
  altOf,
  byName,
  countsLine,
  lengthIn,
  layoutOf,
  many,
  nameDefault,
  nameRefusal,
  planFrom,
  say,
  sizeLine,
} from './seatingLayouts.ts';
import { Ask } from '../components/SettingsParts.tsx';

import './seatingLayouts.css';

function Shape({ item }: { item: Item }) {
  const turn = `rotate(${item.rot} ${item.x} ${item.y})`;

  if (item.kind === 'round' || item.kind === 'cocktail')
    return <circle className="lay-pic-table" cx={item.x} cy={item.y} r={(item.d ?? 150) / 2} />;
  if (item.kind === 'single')
    return <circle className="lay-pic-table" cx={item.x} cy={item.y} r={CHAIR_R} />;
  const [ex, ey] = item.kind === 'row' ? extent(item) : [(item.w ?? 180) / 2, (item.l ?? 76) / 2];

  return (
    <rect
      className="lay-pic-table"
      x={item.x - ex}
      y={item.y - ey}
      width={ex * 2}
      height={ey * 2}
      transform={turn}
    />
  );
}

export function LayoutPicture({
  layout,
  units,
  big = false,
}: {
  layout: Layout;
  units: Units;
  big?: boolean;
}) {
  const { room } = layout;

  return (
    <svg
      className={big ? 'lay-pic is-big' : 'lay-pic'}
      width={big ? 480 : 96}
      height={big ? 360 : 72}
      viewBox={`-60 -60 ${room.w + 120} ${room.l + 120}`}
      role="img"
      aria-label={altOf(layout, units)}
    >
      <rect className="lay-pic-floor" x={0} y={0} width={room.w} height={room.l} />
      {layout.features.map((feature) =>
        feature.shape === 'oval' ? (
          <ellipse
            key={feature.id}
            className="lay-pic-feature"
            cx={feature.x}
            cy={feature.y}
            rx={feature.w / 2}
            ry={feature.l / 2}
            transform={`rotate(${feature.rot} ${feature.x} ${feature.y})`}
          />
        ) : (
          <rect
            key={feature.id}
            className="lay-pic-feature"
            x={feature.x - feature.w / 2}
            y={feature.y - feature.l / 2}
            width={feature.w}
            height={feature.l}
            transform={`rotate(${feature.rot} ${feature.x} ${feature.y})`}
          />
        ),
      )}
      {layout.items.map((item) => (
        <Shape key={item.id} item={item} />
      ))}
    </svg>
  );
}

function Words({ layout, units, id }: { layout: Layout; units: Units; id?: string }) {
  return (
    <span className="st-row-words lay-row-words">
      <span className="st-row-name" id={id == null ? undefined : `${id}-name`}>
        {layout.name}
      </span>
      <span className="st-row-line" id={id == null ? undefined : `${id}-size`}>
        {sizeLine(layout.room, units)}
      </span>
      <span className="st-row-line" id={id == null ? undefined : `${id}-counts`}>
        {countsLine(layout)}
      </span>
    </span>
  );
}

function Choice({ layout, first }: { layout: Layout; first: boolean }) {
  const { ui, set } = useSeating();
  const id = useId();
  const on = ui.lay.chosen === layout.id;

  return (
    <label className={on ? 'lay-choice is-on' : 'lay-choice'}>
      <input
        type="radio"
        name="layout"
        value={layout.id}
        data-focus={first ? 'layoutChoice' : undefined}
        checked={on}
        disabled={ui.lay.conflict}
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-size ${id}-counts`}
        onChange={() =>
          set((now) => ({ ...now, lay: { ...now.lay, chosen: layout.id, chooseError: false } }))
        }
      />
      <LayoutPicture layout={layout} units={ui.units} />
      <Words layout={layout} units={ui.units} id={id} />
    </label>
  );
}

function Refusal({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} className="st-field-error">
      <Icon name="alert" size={15} weight={2.2} />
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
        {say(LW.counter, { count: lengthIn(value) })}
      </p>
      {error != null && <Refusal id={`${id}-error`}>{error}</Refusal>}
    </div>
  );
}

function SaveForm() {
  const { ui, set, tell } = useSeating();
  const { lay } = ui;
  const saving = lay.saving;

  if (saving == null || ui.plan.room == null) return null;
  const change = (next: Partial<NonNullable<typeof saving>>) =>
    set((now) =>
      now.lay.saving == null
        ? now
        : { ...now, lay: { ...now.lay, saving: { ...now.lay.saving, ...next } } },
    );

  function save(): void {
    if (saving == null) return;
    const error = nameRefusal(saving.name, lay.saved);

    if (error != null) {
      change({ error, limit: false });
      document.querySelector<HTMLElement>('[data-focus="layoutName"]')?.focus();
      return;
    }
    if (lay.saved.length >= LAYOUT_LIMIT) {
      change({ limit: true });
      return;
    }
    const fresh = layoutOf(ui.plan, `lay-${Date.now()}`, saving.name);

    set((now) => ({ ...now, lay: { ...now.lay, saved: [...now.lay.saved, fresh], saving: null } }));
    tell(LW.savedAs);
  }

  return (
    <form
      className="st-stack is-tight lay-save"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h3 className="lay-sub">{LW.saveAs}</h3>
      <NameField
        fieldKey="layoutName"
        label={LW.name}
        value={saving.name}
        error={saving.error}
        onChange={(name) => change({ name, error: null })}
      />
      <dl className="lay-holds">
        <dt>{LW.saved}</dt>
        <dd>{LW.savedLine}</dd>
        <dt>{LW.never}</dt>
        <dd>{LW.neverLine}</dd>
      </dl>
      {saving.limit && (
        <p className="st-alert is-red" role="alert">
          <Icon name="alert" size={15} weight={2.2} />
          <span>{LW.limit}</span>
        </p>
      )}
      <div className="lay-buttons">
        <button type="submit" className="button button-primary">
          {LW.save}
        </button>
        <button
          type="button"
          className="button"
          onClick={() => set((now) => ({ ...now, lay: { ...now.lay, saving: null } }))}
        >
          {LW.cancel}
        </button>
      </div>
    </form>
  );
}

function Row({ layout }: { layout: Layout }) {
  const { ui, set, ask } = useSeating();
  const renaming = ui.lay.renaming?.id === layout.id ? ui.lay.renaming : null;

  if (renaming != null) {
    const change = (name: string, error: string | null) =>
      set((now) => ({ ...now, lay: { ...now.lay, renaming: { id: layout.id, name, error } } }));
    const done = () => set((now) => ({ ...now, lay: { ...now.lay, renaming: null } }));

    return (
      <li className="lay-row is-renaming">
        <form
          className="st-stack is-tight"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const error = nameRefusal(renaming.name, ui.lay.saved, layout.id);

            if (error != null) {
              change(renaming.name, error);
              return;
            }
            set((now) => ({
              ...now,
              lay: {
                ...now.lay,
                renaming: null,
                saved: now.lay.saved.map((one) =>
                  one.id === layout.id ? { ...one, name: renaming.name.trim() } : one,
                ),
              },
            }));
          }}
        >
          <NameField
            fieldKey="layoutRename"
            label={say(LW.renameNamed, { name: layout.name })}
            value={renaming.name}
            error={renaming.error}
            onChange={(name) => change(name, null)}
          />
          <div className="lay-buttons">
            <button type="submit" className="button button-primary">
              {LW.save}
            </button>
            <button type="button" className="button" onClick={done}>
              {LW.cancel}
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="lay-row">
      <LayoutPicture layout={layout} units={ui.units} />
      <Words layout={layout} units={ui.units} />
      <span className="lay-row-acts">
        <button
          type="button"
          className="desk-text"
          aria-label={say(LW.renameNamed, { name: layout.name })}
          onClick={() =>
            set((now) => ({
              ...now,
              lay: {
                ...now.lay,
                saving: null,
                renaming: { id: layout.id, name: layout.name, error: null },
              },
              focus: 'layoutRename',
            }))
          }
        >
          {LW.rename}
        </button>
        <button
          type="button"
          className="desk-text is-red"
          aria-label={say(LW.deleteNamed, { name: layout.name })}
          onClick={() => ask({ kind: 'deleteLayout', id: layout.id })}
        >
          {LW.deleteShort}
        </button>
      </span>
    </li>
  );
}

export function LayoutsPanel() {
  const { ui, set, open } = useSeating();
  const { lay } = ui;
  const { i18n } = useTranslation();
  const saved = byName(lay.saved, i18n.resolvedLanguage ?? i18n.language);

  return (
    <>
      <BackHead
        title={LW.layouts}
        line={many('layoutsLine', saved.length)}
        onClose={() => open(null)}
      />
      {lay.saving == null ? (
        <div className="st-stack is-tight">
          <button
            type="button"
            className="button button-primary st-wide"
            onClick={() =>
              set((now) => ({
                ...now,
                lay: {
                  ...now.lay,
                  renaming: null,
                  saving: {
                    name: nameDefault(now.plan.room?.name ?? '', now.lay.venue),
                    error: null,
                    limit: false,
                  },
                },
                focus: 'layoutName',
              }))
            }
          >
            {LW.saveAs}
          </button>
          <Line>{LW.saveLine}</Line>
        </div>
      ) : (
        <SaveForm />
      )}
      {saved.length === 0 ? (
        <div>
          <Line tone="ink">{LW.noLayouts}</Line>
          <Line>{LW.noLayoutsLine}</Line>
        </div>
      ) : (
        <ul className="lay-list">
          {saved.map((layout) => (
            <Row key={layout.id} layout={layout} />
          ))}
        </ul>
      )}
    </>
  );
}

export function FromLayoutPanel() {
  const { ui, set, open, commit, tell } = useSeating();
  const { lay } = ui;
  const { i18n } = useTranslation();
  const saved = byName(lay.saved, i18n.resolvedLanguage ?? i18n.language);
  const legend = useId();

  function use(): void {
    const layout = lay.saved.find((one) => one.id === lay.chosen);

    if (layout == null) {
      set((now) => ({ ...now, lay: { ...now.lay, chooseError: true } }));
      document.querySelector<HTMLElement>('[data-focus="layoutChoice"]')?.focus();
      return;
    }
    if (lay.planMeanwhile) {
      set((now) => ({ ...now, lay: { ...now.lay, conflict: true } }));
      return;
    }
    commit(null, () => planFrom(layout), { panel: null, people: [], chosen: [] });
    tell(say(LW.used, { name: layout.name }));
  }

  if (saved.length === 0)
    return (
      <>
        <BackHead title={LW.startFrom} onClose={() => open(null)} />
        <div>
          <Line tone="ink">{LW.noneSaved}</Line>
          <Line>{LW.noneSavedLine}</Line>
        </div>
        <button type="button" className="button st-wide" onClick={() => open(null)}>
          {LW.close}
        </button>
      </>
    );

  return (
    <form
      className="st-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        use();
      }}
    >
      <BackHead title={LW.startFrom} line={LW.startFromLine} onClose={() => open(null)} />
      <fieldset
        className="lay-choices"
        aria-labelledby={legend}
        aria-invalid={lay.chooseError || undefined}
      >
        <legend id={legend} className="st-label">
          {LW.chooseLegend}
        </legend>
        {saved.map((layout, index) => (
          <Choice key={layout.id} layout={layout} first={index === 0} />
        ))}
      </fieldset>
      {lay.chooseError && <Refusal>{LW.choose}</Refusal>}
      {lay.conflict ? (
        <>
          <p className="st-alert is-red" role="alert">
            <Icon name="alert" size={15} weight={2.2} />
            <span>{LW.conflict}</span>
          </p>
          <button
            type="button"
            className="button button-primary st-wide"
            onClick={() =>
              commit(null, () => samplePlan(), {
                panel: null,
                lay: { ...lay, conflict: false, planMeanwhile: false, chosen: null },
              })
            }
          >
            {LW.showPlan}
          </button>
        </>
      ) : (
        <div className="lay-buttons">
          <button type="submit" className="button button-primary">
            {LW.use}
          </button>
          <button type="button" className="button" onClick={() => open(null)}>
            {LW.cancel}
          </button>
        </div>
      )}
    </form>
  );
}

export function LayoutPreview() {
  const { ui } = useSeating();
  const layout = ui.lay.saved.find((one) => one.id === ui.lay.chosen);

  return (
    <div className="lay-preview">
      {layout == null ? (
        <p className="lay-preview-hint">{LW.chooseHint}</p>
      ) : (
        <figure className="lay-preview-room">
          <LayoutPicture layout={layout} units={ui.units} big />
          <figcaption>
            <Words layout={layout} units={ui.units} />
          </figcaption>
        </figure>
      )}
    </div>
  );
}

export function LayoutAsk({ id }: { id: string }) {
  const { ui, set, tell } = useSeating();
  const layout = ui.lay.saved.find((one) => one.id === id);

  if (layout == null) return null;
  return (
    <Ask
      title={say(LW.deleteAsk, { name: layout.name })}
      line={LW.deleteLine}
      keep={LW.keep}
      go={LW.delete}
      onKeep={() => set((now) => ({ ...now, asking: null }))}
      onGo={() => {
        set((now) => ({
          ...now,
          asking: null,
          lay: { ...now.lay, saved: now.lay.saved.filter((one) => one.id !== id) },
        }));
        tell(say(LW.deleted, { name: layout.name }));
      }}
    />
  );
}
