import {
  CHOICES_PER_DISH_MAXIMUM,
  type CourseDefault,
  type Dish,
  type DishDiet,
  MENU_COURSE_NAME_MAXIMUM,
  type MenuAnswer,
  type MenuCourse,
  type MenuDish,
  type MenuDishChoice,
  type MenuNeeds,
  type PicksClose,
  type PicksCourse,
  VARIANTS_PER_DISH_MAXIMUM,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';
import {
  amountExample,
  defaultedOn,
  type DishForm,
  type DishProblems,
  type MoneyLanguage,
  guestsAnswerItsChoices,
  type FixedRow,
  type ItemProblems,
  type ItemRow,
  guestsPickTheWay,
  isItem,
  shownDishes,
  cityWords,
} from '@soirely/domain';
import { useTranslation } from 'react-i18next';

import { Switch } from '../../../components/GeneralParts.tsx';
import { FiredLine } from '../../../components/FiredLine.tsx';
import { useFiredWords } from '../../../components/firedWords.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { HintButton } from '../../../components/HintButton.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { type ZoneLine, useZoneCity } from '../../../zoneCities.ts';
import { ActionGlyph, ContainsMark, DishFields } from '../menu/DishParts.tsx';
import { Wrong } from '../menu/MenuFields.tsx';
import {
  AddVariantButton,
  CostField,
  NameDescFields,
  RowLine,
  type ShownVariant,
  type VariantAsk,
  VariantInsets,
} from '../menu/VariantParts.tsx';
import { moneyLine, shownVariants } from '../menu/variants.ts';
import { costNotes, offersLibrary, typedCost } from './dishCost.ts';
import { AddChoiceButton, type ChoiceAsk, ChoiceInsets, NotOffered } from './ChoiceParts.tsx';
import { dayWords, pickWords } from './courseDefault.ts';
import { CourseWarnings } from './DietaryNeeds.tsx';
import { describedBy } from './eventFieldOrder.ts';
import {
  DishPicks,
  OpenWhoHasntLink,
  SeePicksLink,
  WhoHasntLink,
  useCanChoose,
  useMenuPicks,
} from './menuPicks.tsx';
import {
  DishItemsField,
  FiredDishItems,
  FiredOwnItems,
  ItemsLine,
  OwnItemsField,
  OwnItemsFacts,
} from './ItemParts.tsx';
import {
  type CourseForm,
  type CourseProblems,
  canSame,
  closeDay,
  closeTime,
  courseLength,
  isReady,
  onCourse,
} from './menuArea.ts';

export interface VariantHandlers {
  prices: boolean;
  language: MoneyLanguage;
  ask: VariantAsk | null;
  addRefused: { dishId: string; outcome: 'limit' | 'picked' | 'default' } | null;
  lit: string | null;
  onAdd: (dish: MenuDish) => void;
  onEdit: (dish: MenuDish, variant: ShownVariant) => void;
  onRemove: (dish: MenuDish, variant: ShownVariant) => void;
  onKeep: (variant: ShownVariant) => void;
  onConfirm: (dish: MenuDish, variant: ShownVariant) => void;
}

export interface ChoiceHandlers {
  ask: ChoiceAsk | null;
  addRefused: { dishId: string; outcome: 'limit' | 'picked' } | null;
  lit: string | null;
  onAdd: (dish: MenuDish) => void;
  onEdit: (dish: MenuDish, choice: MenuDishChoice) => void;
  onRemove: (dish: MenuDish, choice: MenuDishChoice) => void;
  onKeep: (choice: MenuDishChoice) => void;
  onConfirm: (dish: MenuDish, choice: MenuDishChoice) => void;
}

export interface Told {
  words: string;
  /** Lines under it, beside the amber ring: who picked a dish or an option and has an allergen just added. */
  more?: string | readonly string[] | null;
  tone?: 'done' | 'fail';
}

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
          {(typeof said.more === 'string' ? [said.more] : (said.more ?? [])).map((line) => (
            <p key={line} className="mc-said-more">
              <span className="mc-ring is-warn" aria-hidden="true">
                !
              </span>
              {line}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

export function LimitLine({
  id,
  words,
  focusable = false,
}: {
  id: string;
  words: string;
  focusable?: boolean;
}) {
  return (
    <p
      id={id}
      className="mc-limit"
      role="status"
      tabIndex={focusable && words !== '' ? -1 : undefined}
    >
      {words !== '' && (
        <>
          <span className="mc-ring is-warn" aria-hidden="true">
            !
          </span>
          {words}
        </>
      )}
    </p>
  );
}

function Grip() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      {[6, 12, 18].flatMap((y) =>
        [9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.6} />),
      )}
    </svg>
  );
}

function defaultLine(
  t: TFunction,
  course: MenuCourse,
  pick: CourseDefault,
  closed: boolean,
  counted: PicksCourse | null,
): string {
  const words = { pick: pickWords(course, pick), date: dayWords(pick.chooseBy, dateLocale()) };
  if (!closed || counted == null) return t('courseDefault.line', words);
  const count = defaultedOn(counted);

  return count === 0
    ? t('courseDefault.lineNobody', words)
    : t('courseDefault.lineGiven', { ...words, count });
}

function Refused({ words }: { words: string }) {
  return (
    <p className="mc-refused" role="status">
      <span className="mc-ring is-warn" aria-hidden="true">
        !
      </span>
      {words}
    </p>
  );
}

function AskFailed({ id, words }: { id: string; words: string | null }) {
  if (words == null) return null;

  return (
    <p id={`mc-ask-failed-${id}`} className="mn-failed" role="alert" tabIndex={-1}>
      <Glyph name="alert" size={16} weight={2.2} />
      {words}
    </p>
  );
}

function Tags({ dish }: { dish: { name: string; diets: readonly DishDiet[] } }) {
  const { t } = useTranslation();
  if (dish.diets.length === 0) return null;

  return (
    <ul className="lib-tags" aria-label={t('menuLibrary.tagsFor', { name: dish.name })}>
      {dish.diets.map((diet) => (
        <li key={diet} className="lib-tag">
          {t(`guestNeeds.dietName.${diet}`)}
        </li>
      ))}
    </ul>
  );
}

/** sc-3905: the course's close as a shape with a word, and beside it where the date comes from, for the host only. */
function CloseLine({
  close,
  course,
  timeZone,
}: {
  close: PicksClose;
  course: string;
  timeZone: string;
}) {
  const line = useZoneCity(timeZone);
  const { t } = line;
  const locale = line.dateLocale;
  const date = closeDay(close.at, timeZone, locale);
  const { city: zone, ...context } = cityWords(line.city, line.language, timeZone);
  const by = { time: closeTime(close.at, timeZone, locale), zone, ...context };
  const source =
    close.source === 'chooseBy'
      ? close.closed
        ? t('eventMenu.picksByOwnClosed', { ...by, course })
        : t('eventMenu.picksByOwn', { ...by, course })
      : close.source === 'replyBy'
        ? close.closed
          ? t('eventMenu.picksByReplyByClosed', by)
          : t('eventMenu.picksByReplyBy', by)
        : close.closed
          ? t('eventMenu.picksByStartClosed', by)
          : t('eventMenu.picksByStart', by);

  return (
    <p className="mc-close" lang={line.lang}>
      <span className={close.closed ? 'mc-close-pill is-closed' : 'mc-close-pill'}>
        <Glyph name={close.closed ? 'lock' : 'clock'} size={14} weight={2.4} />
        {close.closed ? t('eventMenu.picksClosed', { date }) : t('eventMenu.picksClose', { date })}
      </span>
      <span className="mc-close-source">{source}</span>
    </p>
  );
}

export function CourseCard({
  course,
  index,
  all,
  manage,
  timeZone,
  needs,
  lit,
  litDish,
  asking,
  askFailed,
  refused,
  defaultRefused,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
  onMove,
  onEdit,
  onAskDelete,
  onDelete,
  onKeep,
  onAnswer,
  onSkip,
  onAddDish,
  onEditDish,
  onAskRemove,
  onRemove,
  variants,
  choices,
}: {
  course: MenuCourse;
  index: number;
  all: number;
  manage: boolean;
  timeZone: string;
  needs: MenuNeeds | null;
  lit: boolean;
  litDish: string | null;
  asking: 'course' | string | null;
  askFailed: string | null;
  refused: 'course' | string | null;
  /** The dish whose Remove… was refused because it is the course's default (sc-1362). */
  defaultRefused: string | null;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onMove: (by: -1 | 1) => void;
  onEdit: () => void;
  onAskDelete: () => void;
  onDelete: () => void;
  onKeep: (back: string) => void;
  onAnswer: (answer: MenuAnswer) => void;
  onSkip: (skip: boolean) => void;
  onAddDish: () => void;
  onEditDish: (dish: MenuDish) => void;
  onAskRemove: (dish: MenuDish) => void;
  onRemove: (dish: MenuDish) => void;
  variants: VariantHandlers;
  choices: ChoiceHandlers;
}) {
  const { t, i18n } = useTranslation();
  const ready = isReady(course);
  const only = course.dishes[0]?.name ?? '';
  const pickTheWay =
    course.answer !== 'same'
      ? null
      : guestsPickTheWay(course.dishes)
        ? t('dishVariants.guestsPickTheWay', { dish: only })
        : guestsAnswerItsChoices(course.dishes)
          ? t('dishChoices.answerChoices', { dish: only })
          : null;
  const sameOk = canSame(course);
  const name = course.name;
  const firedWords = useFiredWords(timeZone)(course.firedAt);
  const fired = firedWords != null;
  const close = course.picksClose;
  const shown = useMenuPicks();
  const picked = shown != null;
  const canChoose = useCanChoose();
  const line =
    course.servedAt == null
      ? t('eventMenu.courseOf', { n: index + 1, count: all })
      : t('eventMenu.courseServed', { n: index + 1, count: all, time: course.servedAt });

  return (
    <li
      className={['desk-card', 'mn-course', 'mc-course', lit && 'is-lit', dragging && 'is-dragging']
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={`mc-c-${course.id}`}
      onDragOver={(event) => {
        if (manage) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
    >
      <div className="mn-course-top mc-course-top">
        {manage && (
          <span
            className="mc-grip"
            draggable
            role="img"
            aria-label={t('eventMenu.dragAria', { name })}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', course.id);
              onDragStart();
            }}
            onDragEnd={onDragEnd}
          >
            <Grip />
          </span>
        )}
        <div className="mn-course-names">
          <p className="mn-eyebrow">{line}</p>
          <h2 id={`mc-c-${course.id}`} tabIndex={-1}>
            {name}
          </h2>
          <p className={ready ? 'mc-state is-ready' : 'mc-state is-empty'}>
            <span className={ready ? 'mc-ring is-ready' : 'mc-ring is-empty'} aria-hidden="true">
              {ready && <Glyph name="tick" size={12} weight={3} />}
            </span>
            {ready
              ? t('eventMenu.readyTag')
              : course.dishes.length > 0
                ? t('dishChoices.noFinishedDish')
                : t('eventMenu.emptyTag')}
          </p>
          {close != null && <CloseLine close={close} course={name} timeZone={timeZone} />}
          {close != null && course.default != null && (
            <p className="mc-def-line">
              {defaultLine(
                t,
                course,
                course.default,
                close.closed,
                shown?.picks.courses.find((one) => one.id === course.id) ?? null,
              )}
            </p>
          )}
          <CourseWarnings needs={needs} courseId={course.id} />
        </div>
        {manage && (
          <div
            className="lib-acts mc-acts"
            role="group"
            aria-label={t('eventMenu.actionsFor', { name })}
          >
            <HintButton
              id={`mc-up-${course.id}`}
              label={t('eventMenu.moveUp', { name })}
              hint={t('eventMenu.moveUpHint')}
              className="lib-act"
              disabled={index === 0}
              onClick={() => onMove(-1)}
            >
              <Glyph name="chevup" size={20} weight={2} />
            </HintButton>
            <HintButton
              id={`mc-down-${course.id}`}
              label={t('eventMenu.moveDown', { name })}
              hint={t('eventMenu.moveDownHint')}
              className="lib-act"
              disabled={index === all - 1}
              onClick={() => onMove(1)}
            >
              <Glyph name="chevdown" size={20} weight={2} />
            </HintButton>
            <HintButton
              id={`mc-edit-${course.id}`}
              label={t('eventMenu.editAria', { name })}
              hint={t('eventMenu.editHint')}
              className="lib-act"
              onClick={onEdit}
            >
              <ActionGlyph icon="edit" />
            </HintButton>
            {!fired && (
              <HintButton
                id={`mc-delete-${course.id}`}
                label={t('eventMenu.deleteAria', { name })}
                hint={t('eventMenu.deleteHint')}
                className="lib-act"
                onClick={onAskDelete}
              >
                <ActionGlyph icon="bin" />
              </HintButton>
            )}
          </div>
        )}
      </div>
      {firedWords != null && <FiredLine words={firedWords} />}
      {close?.closed === true && (
        <div className="mc-closed-line">
          <p>
            <Glyph name="lock" size={16} weight={2.2} />
            <span>
              {t('eventMenu.picksClosedCourse', {
                course: name,
              })}
              {canChoose && ` ${t('seePicks.stillChoose')}`}
            </span>
          </p>
          <WhoHasntLink courseId={course.id} course={name} />
        </div>
      )}
      <OwnItemsFacts course={course} />
      {refused === 'course' && <Refused words={t('eventMenu.coursePicked')} />}
      {asking === 'course' && (
        <div className="mn-ask">
          <p id={`mc-ask-${course.id}`} tabIndex={-1}>
            {course.dishes.length === 0
              ? t('eventMenu.deleteAskNone', { course: name })
              : t('eventMenu.deleteAsk', { course: name, count: course.dishes.length })}
          </p>
          <div className="mn-ask-acts">
            <button
              type="button"
              className="desk-text"
              onClick={() => onKeep(`mc-delete-${course.id}`)}
            >
              {t('eventMenu.keepIt')}
            </button>
            <button type="button" className="gs-pill is-secondary" onClick={onDelete}>
              {t('eventMenu.deleteCourse')}
            </button>
          </div>
          <AskFailed id={course.id} words={askFailed} />
        </div>
      )}
      {course.dishes.length === 0 ? (
        <p className="mc-no-dishes">{t('eventMenu.emptyCourse')}</p>
      ) : (
        <ul className="mn-dishes">
          {course.dishes.map((dish) => (
            <DishRow
              key={dish.id}
              dish={dish}
              course={course}
              manage={manage}
              fired={fired}
              lit={litDish === dish.id}
              asking={asking === dish.id}
              askFailed={askFailed}
              refused={
                defaultRefused === dish.id
                  ? t('courseDefault.refuseDish', { dish: dish.name, course: name })
                  : refused === dish.id
                    ? t('eventMenu.dishPicked')
                    : null
              }
              onEdit={() => onEditDish(dish)}
              onAskRemove={() => onAskRemove(dish)}
              onKeep={() => onKeep(`mc-remove-${dish.id}`)}
              onRemove={() => onRemove(dish)}
              variants={variants}
              choices={choices}
            />
          ))}
        </ul>
      )}
      {manage ? (
        <div className="mc-settings">
          <fieldset className="mc-answer">
            <legend className="desk-label gs-label">{t('eventMenu.howAnswer')}</legend>
            <label className="mc-radio">
              <input
                type="radio"
                className="desk-radio"
                name={`mc-answer-${course.id}`}
                checked={course.answer === 'choose'}
                onChange={() => onAnswer('choose')}
              />
              {t('eventMenu.choose')}
            </label>
            <label className={sameOk ? 'mc-radio' : 'mc-radio is-off'}>
              <input
                type="radio"
                className="desk-radio"
                name={`mc-answer-${course.id}`}
                checked={course.answer === 'same'}
                aria-disabled={!sameOk || undefined}
                aria-describedby={sameOk ? undefined : `mc-same-${course.id}`}
                onChange={() => {
                  if (sameOk) onAnswer('same');
                }}
              />
              {t('eventMenu.same')}
            </label>
            {!sameOk && (
              <p id={`mc-same-${course.id}`} className="desk-help mc-same-note">
                {t('eventMenu.sameNeedsOne')}
              </p>
            )}
            {pickTheWay != null && (
              <p className="desk-help mc-same-note" role="status">
                {pickTheWay}
              </p>
            )}
          </fieldset>
          <div className="mc-skip">
            <span className="mc-skip-label" id={`mc-skip-${course.id}`}>
              {t('eventMenu.skip')}
            </span>
            <Switch
              on={course.skippable}
              label={t('eventMenu.skip')}
              words={{ on: t('eventMenu.on'), off: t('eventMenu.off') }}
              {...(course.skippable ? { told: `mc-skip-line-${course.id}` } : {})}
              onChange={onSkip}
            />
          </div>
          {course.skippable && (
            <p id={`mc-skip-line-${course.id}`} className="desk-help">
              {t('eventMenu.skipOn', { course: name.toLocaleLowerCase(i18n.language) })}
            </p>
          )}
        </div>
      ) : (
        <ul className="mc-settings-read">
          <li>
            {course.answer === 'same' ? t('eventMenu.same') : t('eventMenu.choose')}
            {pickTheWay != null && <span className="mc-hint-read"> {pickTheWay}</span>}
          </li>
          {course.skippable && <li>{t('eventMenu.skip')}</li>}
        </ul>
      )}
      {(manage || picked) && (
        <div className="mn-course-foot">
          {manage && !fired && (
            <button
              id={`mc-add-dish-${course.id}`}
              type="button"
              className="mn-add-dish"
              onClick={onAddDish}
            >
              <Glyph name="plus" size={16} weight={2.4} />
              {t('eventMenu.addDish')}
            </button>
          )}
          {close?.closed !== true && <OpenWhoHasntLink courseId={course.id} course={name} />}
          <SeePicksLink courseId={course.id} course={name} />
        </div>
      )}
    </li>
  );
}

function DishRow({
  dish,
  course,
  manage,
  fired,
  lit,
  asking,
  askFailed,
  refused,
  onEdit,
  onAskRemove,
  onKeep,
  onRemove,
  variants,
  choices,
}: {
  dish: MenuDish;
  course: MenuCourse;
  manage: boolean;
  /** sc-4009: the course is fired, so nothing that changes its items is drawn. */
  fired: boolean;
  lit: boolean;
  asking: boolean;
  askFailed: string | null;
  refused: string | null;
  onEdit: () => void;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
  variants: VariantHandlers;
  choices: ChoiceHandlers;
}) {
  const { t } = useTranslation();
  const name = dish.name;
  const ways = dish.variants.length > 0;
  const asks = dish.choices.length > 0;
  const addRefused = variants.addRefused?.dishId === dish.id ? variants.addRefused.outcome : null;
  const choiceRefused = choices.addRefused?.dishId === dish.id ? choices.addRefused.outcome : null;
  const variantsLocked = fired && isItem(dish, null);

  return (
    <li className={lit ? 'mn-dish mc-dish is-lit' : 'mn-dish mc-dish'}>
      <div className="mn-dish-top">
        <div className="mn-dish-words">
          <h3>
            {ways ? t('dishVariants.ways', { dish: name, count: dish.variants.length }) : name}
          </h3>
          {!dish.offered && <NotOffered variants={dish.variants.length} />}
          {dish.description != null && <p className="mn-quiet">{dish.description}</p>}
          {!ways && <ContainsMark dish={dish} />}
          {!ways && <Tags dish={dish} />}
          {asks && (
            <p className="mn-quiet">
              {ways ? t('dishChoices.plusVariantOptions') : t('dishChoices.plusOptions')}
            </p>
          )}
          <DishPicks id={dish.id} />
        </div>
        {manage && (
          <div className="lib-acts" role="group" aria-label={t('eventMenu.actionsFor', { name })}>
            {!variantsLocked && (
              <AddVariantButton
                id={`mc-addv-${dish.id}`}
                dish={name}
                onClick={() => variants.onAdd(dish)}
              />
            )}
            <AddChoiceButton
              id={`mc-addch-${dish.id}`}
              dish={name}
              onClick={() => choices.onAdd(dish)}
            />
            <HintButton
              id={`mc-edit-${dish.id}`}
              label={t('eventMenu.editAria', { name })}
              hint={t('eventMenu.editHint')}
              className="lib-act"
              onClick={onEdit}
            >
              <ActionGlyph icon="edit" />
            </HintButton>
            {!fired && (
              <HintButton
                id={`mc-remove-${dish.id}`}
                label={t('eventMenu.removeAria', { name })}
                hint={t('eventMenu.removeHint')}
                className="lib-act"
                onClick={onAskRemove}
              >
                <ActionGlyph icon="remove" />
              </HintButton>
            )}
          </div>
        )}
      </div>
      {addRefused != null && (
        <RowLine
          id={`mc-vrow-${dish.id}`}
          words={[
            addRefused === 'limit'
              ? t('dishVariants.limit', { most: VARIANTS_PER_DISH_MAXIMUM })
              : addRefused === 'default'
                ? t('courseDefault.refuseDish', { dish: name, course: course.name })
                : t('dishVariants.dishPicked'),
          ]}
        />
      )}
      {choiceRefused != null && (
        <RowLine
          id={`mc-chrow-${dish.id}`}
          words={[
            choiceRefused === 'limit'
              ? t('dishChoices.choicesLimit', { most: CHOICES_PER_DISH_MAXIMUM })
              : t('dishChoices.dishPicked'),
          ]}
        />
      )}
      {ways && asks && <p className="ch-head">{t('dishChoices.variantsHead')}</p>}
      {ways && (
        <VariantInsets
          dish={name}
          variants={shownVariants(dish)}
          where="event"
          ids="mc"
          manage={manage}
          prices={variants.prices}
          language={variants.language}
          asking={variants.ask}
          lit={variants.lit}
          onEdit={(variant) => variants.onEdit(dish, variant)}
          onRemove={(variant) => variants.onRemove(dish, variant)}
          onKeep={variants.onKeep}
          onConfirm={(variant) => variants.onConfirm(dish, variant)}
          foldItem={isItem(dish, null) ? t('dishItems.variantsAreItem', { dish: name }) : null}
          removable={!variantsLocked}
        />
      )}
      <ItemsLine dish={dish} />
      {asks && (
        <ChoiceInsets
          dish={dish}
          manage={manage}
          asking={choices.ask}
          lit={choices.lit}
          onEdit={(choice) => choices.onEdit(dish, choice)}
          onRemove={(choice) => choices.onRemove(dish, choice)}
          removable={(choice) => !(fired && isItem(dish, choice.id))}
          onKeep={choices.onKeep}
          onConfirm={(choice) => choices.onConfirm(dish, choice)}
        />
      )}
      {refused != null && <Refused words={refused} />}
      {asking && (
        <div className="mn-ask">
          <p id={`mc-ask-${dish.id}`} tabIndex={-1}>
            {t(
              dish.libraryDishId == null ? 'eventMenu.removeAskOnly' : 'eventMenu.removeAskLibrary',
              {
                dish: name,
                course: course.name,
              },
            )}
          </p>
          <div className="mn-ask-acts">
            <button type="button" className="desk-text" onClick={onKeep}>
              {t('eventMenu.keepIt')}
            </button>
            <button type="button" className="gs-pill is-secondary" onClick={onRemove}>
              {t('eventMenu.removeDish')}
            </button>
          </div>
          <AskFailed id={dish.id} words={askFailed} />
        </div>
      )}
    </li>
  );
}

export function CourseFields({
  form,
  adding,
  problems,
  zone,
  linked,
  own,
  ownProblems,
  firedLock = null,
  onOwn,
  onPatch,
}: {
  form: CourseForm;
  adding: boolean;
  problems: CourseProblems | null;
  zone: ZoneLine;
  /** The schedule item this course is served from (sc-3898): while it is linked, its time is the item's start and is not a field. */
  linked: { time: string; title: string } | null;
  own: FixedRow[];
  ownProblems: ItemProblems | null;
  /** sc-4009: the fired line, once the course is fired and Served with this course reads only. */
  firedLock?: string | null;
  onOwn: (rows: FixedRow[]) => void;
  onPatch: (next: Partial<CourseForm>) => void;
}) {
  const { t } = useTranslation();
  const length = courseLength(form.name);

  return (
    <>
      <div className="desk-field">
        <label htmlFor="mc-name" className="desk-label gs-label">
          {t('menuLibrary.name')}
        </label>
        <div className={problems?.name == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            id="mc-name"
            type="text"
            value={form.name}
            autoComplete="off"
            aria-invalid={problems?.name != null}
            aria-describedby={describedBy(
              'mc-name-count',
              problems?.name == null ? null : 'mc-name-error',
            )}
            onChange={(event) => onPatch({ name: event.target.value })}
          />
        </div>
        <p
          id="mc-name-count"
          className={length > MENU_COURSE_NAME_MAXIMUM ? 'lib-counter is-over' : 'lib-counter'}
        >
          {t('menuLibrary.counter', { count: length, most: MENU_COURSE_NAME_MAXIMUM })}
        </p>
        {problems?.name != null && (
          <Wrong id="mc-name-error">
            {problems.name === 'blank'
              ? t('eventMenu.courseBlank')
              : t('eventMenu.courseLong', { most: MENU_COURSE_NAME_MAXIMUM })}
          </Wrong>
        )}
        <div className="mc-suggest" role="group" aria-label={t('eventMenu.suggestions')}>
          {(['starter', 'main', 'dessert'] as const).map((one) => (
            <button
              key={one}
              type="button"
              className="gs-pill is-secondary mc-suggestion"
              onClick={() => onPatch({ name: t(`eventMenu.${one}`) })}
            >
              {t(`eventMenu.${one}`)}
            </button>
          ))}
        </div>
      </div>
      {linked != null ? (
        <div className="desk-field">
          <p id="mc-served-label" className="desk-label gs-label">
            {t('eventMenu.servedAt')}
          </p>
          <p id="mc-served" className="mc-linked-time">
            {t('eventMenu.fromSchedule', { time: linked.time, title: linked.title })}
          </p>
          <p className="desk-help">{t('eventMenu.fromScheduleHelp')}</p>
        </div>
      ) : (
        <div className="desk-field">
          <label htmlFor="mc-served" className="desk-label gs-label">
            {t('eventMenu.servedAt')}
            <span className="gs-optional">{t('menuLibrary.optional')}</span>
          </label>
          <div
            className={
              problems?.servedAt == null ? 'desk-box mc-time' : 'desk-box mc-time is-wrong'
            }
          >
            <input
              id="mc-served"
              type="text"
              inputMode="numeric"
              value={form.servedAt}
              autoComplete="off"
              aria-invalid={problems?.servedAt != null}
              aria-describedby={describedBy(
                'mc-served-help',
                problems?.servedAt == null ? null : 'mc-served-error',
              )}
              onChange={(event) => onPatch({ servedAt: event.target.value })}
            />
          </div>
          <p id="mc-served-help" className="desk-help" lang={zone.lang}>
            {zone.t('eventMenu.servedHelp', { zone: zone.city })}
          </p>
          {problems?.servedAt != null && (
            <Wrong id="mc-served-error">{t('eventMenu.timeWrong')}</Wrong>
          )}
        </div>
      )}
      {!adding &&
        (firedLock == null ? (
          <OwnItemsField rows={own} problems={ownProblems} onRows={onOwn} />
        ) : (
          <FiredOwnItems rows={own} lock={firedLock} />
        ))}
      {adding && <p className="desk-help">{t('eventMenu.goesLast')}</p>}
    </>
  );
}

export function AddDishPanel({
  tab,
  query,
  added,
  form,
  onlyEvent,
  course,
  library,
  loading,
  failed,
  problems,
  prices,
  language,
  onRetry,
  onTab,
  onFind,
  onAdd,
  costDish = null,
  onSetCost,
  onStartNew,
  onPatch,
  onOnlyEvent,
  outside,
}: {
  tab: 'library' | 'new';
  query: string;
  added: string;
  form: DishForm;
  onlyEvent: boolean;
  course: MenuCourse;
  library: readonly Dish[];
  loading: boolean;
  failed: boolean;
  problems: DishProblems | null;
  prices: boolean;
  language: MoneyLanguage;
  onRetry: () => void;
  onTab: (tab: 'library' | 'new') => void;
  onFind: (query: string) => void;
  onAdd: (dish: Dish) => void;
  /** sc-100: the copy just added unpriced, its library priced in another currency; Set the cost opens Edit dish on it. */
  costDish?: string | null;
  onSetCost?: () => void;
  onStartNew: (name: string) => void;
  onPatch: (next: Partial<DishForm>) => void;
  onOnlyEvent: (onlyEvent: boolean) => void;
  /** sc-95116: held from outside, so the library is neither read nor added to. */
  outside: boolean;
}) {
  const { t, i18n } = useTranslation();
  const shown = shownDishes(library, query, [], i18n.language);
  const looking = query.trim() !== '';

  if (outside)
    return (
      <DishFields
        form={form}
        problems={problems}
        notStated={false}
        editing={null}
        prices={false}
        language={language}
        onPatch={onPatch}
        beforePrice={
          <div className="desk-field mc-only">
            <p id="mc-only-help" className="desk-help">
              {t('eventMenu.notLibrary')}
            </p>
          </div>
        }
      />
    );

  return (
    <>
      <div className="lib-tabs mc-tabs" role="tablist" aria-label={t('eventMenu.dishTabs')}>
        {(['library', 'new'] as const).map((one) => (
          <button
            key={one}
            id={`mc-tab-${one}`}
            type="button"
            role="tab"
            aria-selected={tab === one}
            aria-controls="mc-tabpanel"
            className={tab === one ? 'lib-tab is-on' : 'lib-tab'}
            onClick={() => onTab(one)}
          >
            {one === 'library' ? t('eventMenu.fromLibrary') : t('eventMenu.newDish')}
          </button>
        ))}
      </div>
      <div id="mc-tabpanel" role="tabpanel" aria-labelledby={`mc-tab-${tab}`}>
        {tab === 'library' ? (
          <div className="mc-library">
            <div className="desk-field">
              <label htmlFor="mc-find" className="desk-label gs-label">
                {t('eventMenu.find')}
              </label>
              <div className="desk-box">
                <Glyph name="search" size={16} weight={2.4} />
                <input
                  id="mc-find"
                  type="search"
                  value={query}
                  autoComplete="off"
                  aria-describedby="mc-found"
                  onChange={(event) => onFind(event.target.value)}
                />
              </div>
              <p id="mc-found" className="desk-help" role="status">
                {loading
                  ? t('menuLibrary.loading')
                  : failed
                    ? t('eventMenu.libraryFailed')
                    : looking
                      ? t('eventMenu.foundOf', { shown: shown.length, count: library.length })
                      : t('eventMenu.inLibrary', { count: library.length })}
              </p>
            </div>
            <p className="mc-added" role="status">
              {added !== '' && (
                <>
                  <Glyph name="tick" size={16} weight={2.6} />
                  {added}
                </>
              )}
            </p>
            {costDish != null && onSetCost != null && (
              <button
                type="button"
                className="gs-pill is-secondary mc-set-cost"
                onClick={onSetCost}
              >
                {t('dishCost.setTheCost')}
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
                <p>{t('eventMenu.libraryFailedBody')}</p>
                <button type="button" className="gs-pill is-secondary" onClick={onRetry}>
                  {t('eventMenu.tryAgain')}
                </button>
              </div>
            ) : shown.length === 0 ? (
              <div className="mc-no-match">
                <p>
                  {looking
                    ? t('eventMenu.noMatch', { query: query.trim() })
                    : t('eventMenu.libraryEmpty')}
                </p>
                <button
                  type="button"
                  className="gs-pill is-secondary"
                  onClick={() => onStartNew(query.trim())}
                >
                  {looking
                    ? t('eventMenu.startNew', { query: query.trim() })
                    : t('eventMenu.startNewBlank')}
                </button>
              </div>
            ) : (
              <ul className="mc-picks">
                {shown.map((dish) => (
                  <li key={dish.id} className="mc-pick">
                    <div className="mc-pick-words">
                      <h3>
                        {dish.variants.length > 0
                          ? t('dishVariants.ways', { dish: dish.name, count: dish.variants.length })
                          : dish.name}
                      </h3>
                      {dish.variants.length > 0 ? (
                        <p className="mn-quiet">{t('dishVariants.eachOwn')}</p>
                      ) : (
                        <>
                          <ContainsMark dish={dish} />
                          <Tags dish={dish} />
                        </>
                      )}
                    </div>
                    {onCourse(course, dish.id) ? (
                      <p className="mc-on-course">
                        <Glyph name="tick" size={16} weight={2.6} />
                        {t('eventMenu.onCourse')}
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="gs-pill is-secondary mc-pick-add"
                        aria-label={t('eventMenu.addAria', { name: dish.name })}
                        onClick={() => onAdd(dish)}
                      >
                        {t('eventMenu.add')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <DishFields
            form={form}
            problems={problems}
            notStated={false}
            editing={null}
            prices={prices && !onlyEvent}
            language={language}
            onPatch={onPatch}
            beforePrice={
              <div className="desk-field mc-only">
                <label className="gs-tick lib-tick">
                  <input
                    id="mc-only"
                    type="checkbox"
                    className="gs-box"
                    checked={onlyEvent}
                    aria-describedby="mc-only-help"
                    onChange={() => onOnlyEvent(!onlyEvent)}
                  />
                  {t('eventMenu.onlyEvent')}
                </label>
                <p id="mc-only-help" className="desk-help">
                  {onlyEvent ? t('eventMenu.notLibrary') : t('eventMenu.alsoLibrary')}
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
export interface DishCostProps {
  toLibrary: boolean;
  /** The event's currency now, once the Cost was refused for the one the form was opened in. */
  stale: string | null;
  onToLibrary: (toLibrary: boolean) => void;
}

export function EditDishFields({
  form,
  dish,
  problems,
  language,
  items,
  itemProblems,
  firedLock = null,
  cost = null,
  onItems,
  onPatch,
}: {
  form: DishForm;
  dish: MenuDish | null;
  problems: DishProblems | null;
  language: MoneyLanguage;
  items: ItemRow[];
  itemProblems: ItemProblems | null;
  /** sc-4009: the fired line, once the dish's course is fired and its items read only. */
  firedLock?: string | null;
  cost?: DishCostProps | null;
  onItems: (rows: ItemRow[]) => void;
  onPatch: (next: Partial<DishForm>) => void;
}) {
  const { t } = useTranslation();
  const nameLock = dish != null && dish.items.length === 0 ? firedLock : null;
  const priced = cost != null && dish != null && dish.variants.length === 0;

  return (
    <>
      {dish != null && dish.variants.length > 0 ? (
        <NameDescFields form={form} problems={problems} nameLock={nameLock} onPatch={onPatch} />
      ) : (
        <DishFields
          form={form}
          problems={problems}
          notStated={dish?.allergens == null}
          editing={null}
          prices={false}
          language={language}
          containsHelp={`${t('menuLibrary.containsHelp')} ${t('dishItems.containsStays')}`}
          nameLock={nameLock}
          onPatch={onPatch}
        />
      )}
      {dish != null &&
        (firedLock == null ? (
          <DishItemsField dish={dish} rows={items} problems={itemProblems} onRows={onItems} />
        ) : (
          <FiredDishItems dish={dish} lock={firedLock} />
        ))}
      {priced && (
        <DishCostSection
          form={form}
          dish={dish}
          language={language}
          wrong={problems?.amount != null}
          cost={cost}
          onPatch={onPatch}
        />
      )}
      <p className="lib-own-copy">
        {dish?.libraryDishId == null ? t('eventMenu.eventOnly') : t('eventMenu.copyOnly')}
      </p>
    </>
  );
}

/** sc-100: Cost per cover after Suitable for, in the event's currency; its library checkbox only while ticking it would change the library's Last price. */
function DishCostSection({
  form,
  dish,
  language,
  wrong,
  cost,
  onPatch,
}: {
  form: DishForm;
  dish: MenuDish;
  language: MoneyLanguage;
  wrong: boolean;
  cost: DishCostProps;
  onPatch: (next: Partial<DishForm>) => void;
}) {
  const { t } = useTranslation();
  const typed = typedCost(form, language);
  const was = dish.library?.lastPrice ?? null;

  return (
    <fieldset className="lib-set mc-cost">
      <legend className="desk-label gs-label">{t('dishCost.section')}</legend>
      <CostField
        id="lib-amount"
        label={t('dishCost.perCover')}
        currency={form.currency}
        amount={form.amount}
        language={language}
        error={
          wrong
            ? t('dishVariants.costWrong', { example: amountExample(language, form.currency) })
            : cost.stale != null && form.amount.trim() !== ''
              ? t('dishVariants.staleCurrency', { code: cost.stale })
              : null
        }
        notes={costNotes(t, dish, form, language)}
        help={t('dishCost.lock')}
        placeholder={t('dishCost.noCostYet')}
        onChange={(amount) => onPatch({ amount })}
      />
      {offersLibrary(typed, dish) && (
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
            {t('dishCost.toLibrary')}
          </label>
          <p id="mc-to-library-help" className="desk-help">
            {was == null
              ? t('dishCost.toLibraryNone')
              : t('dishCost.toLibraryReplaces', { money: moneyLine(was, language) })}
          </p>
        </div>
      )}
    </fieldset>
  );
}
