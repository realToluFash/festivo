import { Glyph } from '../components/Glyph.tsx';
import {
  type CourseErrors,
  type CourseForm,
  type EvCourse,
  type EvDish,
  type LibraryPrice,
  COURSE_NAME_MAX,
  CW,
  lengthOf,
  offersLibrary,
  onCourse,
} from './menuCourses.ts';
import {
  type DishForm,
  type FormErrors,
  type Lang,
  type LibDish,
  LW,
  dietName,
  readPrice,
  shownDishes,
} from './menuLibrary.ts';
import { ContainsMark, DishFields } from './MenuLibrary.tsx';
import { VW, hasVariants, moneyLine, waysName } from './dishVariants.ts';
import { type CostNote, CostField, NameDescFields } from './DishVariants.tsx';
import type { Open } from './MenuCourses.tsx';

export interface Told {
  words: string;
  /** A second line under it, beside the amber ring: the allergen line, or Guests choose again. */
  more?: string | readonly string[] | null;
  tone?: 'done' | 'fail';
}

const moreOf = (more: Told['more']): readonly string[] =>
  more == null ? [] : typeof more === 'string' ? [more] : more;

/** The page's one polite status line; focus moves here after a save, so a screen reader hears it once. */
export function Said({ said }: { said: Told | null }) {
  return (
    <div id="mc-said" className="mc-said" role="status" tabIndex={-1}>
      {said != null && (
        <>
          <p className={said.tone === 'fail' ? 'mc-said-line is-fail' : 'mc-said-line'}>
            <Glyph name={said.tone === 'fail' ? 'alert' : 'tick'} size={17} weight={2.6} />
            {said.words}
          </p>
          {moreOf(said.more).map((one) => (
            <p key={one} className="mc-said-more">
              <span className="mc-ring is-warn" aria-hidden="true">
                !
              </span>
              {one}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

export function Wrong({ id, words }: { id: string; words: string }) {
  return (
    <p id={id} className="desk-error">
      <Glyph name="alert" size={15} weight={2.2} />
      {words}
    </p>
  );
}

const described = (...ids: (string | null | false)[]): string | undefined => {
  const joined = ids.filter(Boolean).join(' ');

  return joined === '' ? undefined : joined;
};

export function CourseFields({
  form,
  adding,
  errors,
  linked = null,
  onPatch,
}: {
  form: CourseForm;
  adding: boolean;
  errors: CourseErrors | null;
  linked?: { title: string; at: string } | null;
  onPatch: (next: Partial<CourseForm>) => void;
}) {
  const length = lengthOf(form.name);

  return (
    <>
      <div className="desk-field">
        <label htmlFor="mc-name" className="desk-label gs-label">
          {CW.name}
        </label>
        <div className={errors?.name == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            id="mc-name"
            type="text"
            value={form.name}
            autoComplete="off"
            aria-invalid={errors?.name != null}
            aria-describedby={described('mc-name-count', errors?.name != null && 'mc-name-error')}
            onChange={(event) => onPatch({ name: event.target.value })}
          />
        </div>
        <p
          id="mc-name-count"
          className={length > COURSE_NAME_MAX ? 'lib-counter is-over' : 'lib-counter'}
        >
          {CW.counter(length, COURSE_NAME_MAX)}
        </p>
        {errors?.name != null && <Wrong id="mc-name-error" words={errors.name} />}
        <div className="mc-suggest" role="group" aria-label={CW.suggestions}>
          {CW.suggested.map((one) => (
            <button
              key={one}
              type="button"
              className="gs-pill is-secondary mc-suggestion"
              onClick={() => onPatch({ name: one })}
            >
              {one}
            </button>
          ))}
        </div>
      </div>
      {linked != null ? (
        <div className="desk-field">
          <p id="mc-served-label" className="desk-label gs-label">
            {CW.servedAt}
          </p>
          <p id="mc-served" className="mc-linked-time">
            {CW.fromSchedule(linked.at, linked.title)}
          </p>
          <p className="desk-help">{CW.fromScheduleHelp}</p>
        </div>
      ) : (
        <div className="desk-field">
          <label htmlFor="mc-served" className="desk-label gs-label">
            {CW.servedAt}
            <span className="gs-optional">{CW.optional}</span>
          </label>
          <div
            className={errors?.servedAt == null ? 'desk-box mc-time' : 'desk-box mc-time is-wrong'}
          >
            <input
              id="mc-served"
              type="text"
              inputMode="numeric"
              value={form.servedAt}
              autoComplete="off"
              aria-invalid={errors?.servedAt != null}
              aria-describedby={described(
                'mc-served-help',
                errors?.servedAt != null && 'mc-served-error',
              )}
              onChange={(event) => onPatch({ servedAt: event.target.value })}
            />
          </div>
          <p id="mc-served-help" className="desk-help">
            {CW.servedHelp}
          </p>
          {errors?.servedAt != null && <Wrong id="mc-served-error" words={errors.servedAt} />}
        </div>
      )}
      {adding && <p className="desk-help">{CW.goesLast}</p>}
    </>
  );
}

type AddDishOpen = Extract<Open, { kind: 'addDish' }>;

export function AddDishPanel({
  open,
  course,
  lang,
  budget,
  library,
  loading,
  failed,
  errors,
  onRetry,
  onTab,
  onFind,
  onAdd,
  onSetCost,
  onStartNew,
  onPatch,
  onOnlyEvent,
  outside,
}: {
  open: AddDishOpen;
  course: EvCourse;
  lang: Lang;
  budget: boolean;
  library: readonly LibDish[];
  loading: boolean;
  failed: boolean;
  errors: FormErrors | null;
  onRetry: () => void;
  onTab: (tab: 'library' | 'new') => void;
  onFind: (q: string) => void;
  onAdd: (libraryId: string) => void;
  onSetCost: () => void;
  onStartNew: (name: string) => void;
  onPatch: (next: Partial<DishForm>) => void;
  onOnlyEvent: (onlyEvent: boolean) => void;
  /** sc-95116: held from outside at Can edit the event, so the library is neither read nor added to. */
  outside: boolean;
}) {
  const shown = shownDishes(library, open.q, []);
  const looking = open.q.trim() !== '';

  if (outside)
    return (
      <DishFields
        form={open.form}
        errors={errors}
        notStated={false}
        editing={false}
        budget={false}
        lang={lang}
        onPatch={onPatch}
        beforePrice={
          <div className="desk-field mc-only">
            <p id="mc-only-help" className="desk-help">
              {CW.notLibrary}
            </p>
          </div>
        }
      />
    );

  return (
    <>
      <div className="lib-tabs mc-tabs" role="tablist" aria-label={CW.dishTabs}>
        {(['library', 'new'] as const).map((one) => (
          <button
            key={one}
            id={`mc-tab-${one}`}
            type="button"
            role="tab"
            aria-selected={open.tab === one}
            aria-controls="mc-tabpanel"
            className={open.tab === one ? 'lib-tab is-on' : 'lib-tab'}
            onClick={() => onTab(one)}
          >
            {one === 'library' ? CW.fromLibrary : CW.newDish}
          </button>
        ))}
      </div>
      <div id="mc-tabpanel" role="tabpanel" aria-labelledby={`mc-tab-${open.tab}`}>
        {open.tab === 'library' ? (
          <div className="mc-library">
            <div className="desk-field">
              <label htmlFor="mc-find" className="desk-label gs-label">
                {CW.find}
              </label>
              <div className="desk-box">
                <Glyph name="search" size={16} weight={2.4} />
                <input
                  id="mc-find"
                  type="search"
                  value={open.q}
                  autoComplete="off"
                  aria-describedby="mc-found"
                  onChange={(event) => onFind(event.target.value)}
                />
              </div>
              <p id="mc-found" className="desk-help" role="status">
                {loading
                  ? CW.libraryLoading
                  : failed
                    ? CW.libraryFailed
                    : looking
                      ? CW.foundOf(shown.length, library.length)
                      : CW.inLibrary(library.length)}
              </p>
            </div>
            <p className="mc-added" role="status">
              {open.added !== '' && (
                <>
                  <Glyph name="tick" size={16} weight={2.6} />
                  {open.added}
                </>
              )}
            </p>
            {open.costDish != null && (
              <button
                type="button"
                className="gs-pill is-secondary mc-set-cost"
                onClick={onSetCost}
              >
                {CW.setTheCost}
              </button>
            )}
            {loading ? (
              <div className="lib-loading" aria-busy="true">
                {[0, 1, 2].map((one) => (
                  <div key={one} className="lib-bone" aria-hidden="true" />
                ))}
              </div>
            ) : failed ? (
              <div className="mc-no-match">
                <p>{CW.libraryFailedBody}</p>
                <button type="button" className="gs-pill is-secondary" onClick={onRetry}>
                  {CW.tryAgain}
                </button>
              </div>
            ) : shown.length === 0 ? (
              <div className="mc-no-match">
                <p>{looking ? CW.noMatch(open.q.trim()) : CW.libraryEmpty}</p>
                <button
                  type="button"
                  className="gs-pill is-secondary"
                  onClick={() => onStartNew(open.q.trim())}
                >
                  {looking ? CW.startNew(open.q.trim()) : CW.startNewBlank}
                </button>
              </div>
            ) : (
              <ul className="mc-picks">
                {shown.map((dish) => (
                  <li key={dish.id} className="mc-pick">
                    <div className="mc-pick-words">
                      <h3>{waysName(dish)}</h3>
                      {hasVariants(dish) ? (
                        <p className="mn-quiet">{VW.eachOwn}</p>
                      ) : (
                        <ContainsMark dish={dish} lang={lang} />
                      )}
                      {!hasVariants(dish) && dish.diets.length > 0 && (
                        <ul className="lib-tags" aria-label={`${LW.suitableFor} · ${dish.name}`}>
                          {dish.diets.map((diet) => (
                            <li key={diet} className="lib-tag">
                              {dietName(diet, lang)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {onCourse(course, dish.id) ? (
                      <p className="mc-on-course">
                        <Glyph name="tick" size={16} weight={2.6} />
                        {CW.onCourse}
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="gs-pill is-secondary mc-pick-add"
                        aria-label={CW.addAria(dish.name)}
                        onClick={() => onAdd(dish.id)}
                      >
                        {CW.add}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <DishFields
            form={open.form}
            errors={errors}
            notStated={false}
            editing={false}
            budget={budget && !open.onlyEvent}
            lang={lang}
            onPatch={onPatch}
            beforePrice={
              <div className="desk-field mc-only">
                <label className="gs-tick lib-tick">
                  <input
                    id="mc-only"
                    type="checkbox"
                    className="gs-box"
                    checked={open.onlyEvent}
                    aria-describedby="mc-only-help"
                    onChange={() => onOnlyEvent(!open.onlyEvent)}
                  />
                  {CW.onlyEvent}
                </label>
                <p id="mc-only-help" className="desk-help">
                  {open.onlyEvent ? CW.notLibrary : CW.alsoLibrary}
                </p>
              </div>
            }
          />
        )}
      </div>
    </>
  );
}

/** sc-100: Edit dish's Cost section, for a member with budget.read; null without it. */
export interface DishCost {
  library: LibraryPrice;
  toLibrary: boolean;
  /** The event's currency now, once the Cost was refused for the old one. */
  stale: string | null;
  onToLibrary: (toLibrary: boolean) => void;
}

export function EditDishFields({
  form,
  dish,
  lang,
  errors,
  cost = null,
  nameLock = null,
  onPatch,
}: {
  form: DishForm;
  dish: EvDish | null;
  lang: Lang;
  errors: FormErrors | null;
  cost?: DishCost | null;
  nameLock?: string | null;
  onPatch: (next: Partial<DishForm>) => void;
}) {
  if (dish != null && hasVariants(dish))
    return (
      <>
        <NameDescFields form={form} errors={errors} nameLock={nameLock} onPatch={onPatch} />
        <p className="lib-own-copy">{dish.libraryId == null ? CW.eventOnly : CW.copyOnly}</p>
      </>
    );

  return (
    <>
      <DishFields
        form={form}
        errors={errors}
        notStated={dish?.contains == null}
        editing={false}
        budget={false}
        lang={lang}
        nameLock={nameLock}
        onPatch={onPatch}
      />
      {cost != null && dish != null && (
        <CostSection
          form={form}
          dish={dish}
          lang={lang}
          error={errors?.amount ?? null}
          cost={cost}
          onPatch={onPatch}
        />
      )}
      <p className="lib-own-copy">{dish?.libraryId == null ? CW.eventOnly : CW.copyOnly}</p>
    </>
  );
}

function costNotes(form: DishForm, dish: EvDish, lang: Lang): CostNote[] {
  const typed = form.amount.trim();
  if (dish.pricedIn != null)
    return [
      typed === ''
        ? { key: 'priced-in', words: VW.pricedIn(dish.pricedIn), warn: true }
        : { key: 'priced-in', words: CW.pricedInTyped(dish.pricedIn), warn: false },
    ];
  const filledFrom =
    dish.filled === true && dish.cost != null && readPrice(typed, lang, form.currency);
  if (filledFrom !== false && 'minor' in filledFrom && filledFrom.minor === dish.cost?.minor)
    return [{ key: 'filled', words: CW.costFilled, warn: false }];

  return typed === '' ? [{ key: 'blank', words: CW.costBlank, warn: false }] : [];
}

/** sc-100: Cost per cover after Suitable for, in the event's currency; its library checkbox only when ticking it would change the library's Last price. */
function CostSection({
  form,
  dish,
  lang,
  error,
  cost,
  onPatch,
}: {
  form: DishForm;
  dish: EvDish;
  lang: Lang;
  error: string | null;
  cost: DishCost;
  onPatch: (next: Partial<DishForm>) => void;
}) {
  const read = form.amount.trim() === '' ? null : readPrice(form.amount, lang, form.currency);
  const typed =
    read != null && 'minor' in read ? { minor: read.minor, currency: form.currency } : null;
  const offers = offersLibrary(typed, cost.library);
  const was = cost.library.price;

  return (
    <fieldset className="lib-set mc-cost">
      <legend className="desk-label gs-label">{CW.costSection}</legend>
      <CostField
        id="lib-amount"
        label={CW.costPerCover}
        currency={form.currency}
        amount={form.amount}
        lang={lang}
        error={
          error ??
          (cost.stale != null && form.amount.trim() !== '' ? VW.staleCurrency(cost.stale) : null)
        }
        notes={costNotes(form, dish, lang)}
        help={CW.costLock}
        placeholder={CW.noCostYet}
        onChange={(amount) => onPatch({ amount })}
      />
      {offers && (
        <div className="desk-field">
          <label className="gs-tick lib-tick">
            <input
              id="mc-to-library"
              type="checkbox"
              className="gs-box"
              checked={cost.toLibrary}
              aria-describedby="mc-to-library-help"
              onChange={() => cost.onToLibrary(!cost.toLibrary)}
            />
            {CW.toLibrary}
          </label>
          <p id="mc-to-library-help" className="desk-help">
            {was == null ? CW.toLibraryNone : CW.toLibraryReplaces(moneyLine(was, lang))}
          </p>
        </div>
      )}
    </fieldset>
  );
}
