import { type EventPayers, type Payer, type PayerPair } from '@soirely/api-client';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  CardStep,
  Chevron,
  Head,
  OnCard,
  RowWords,
  TextAction,
} from '../components/SettingsParts.tsx';
import { dateLocale } from '../i18n/index.ts';
import { minorMoney, wholeMoney } from '../routes/app/events/budgetArea.ts';
import { CardFigure } from '../routes/app/events/BudgetParts.tsx';
import { Amount, Rows } from '../routes/app/events/QuoteParts.tsx';
import {
  type PayersNotice,
  PayersScreen,
  type PayersStart,
} from '../routes/app/events/PayersArea.tsx';
import {
  type ChooseStart,
  coveredBy,
  howWords,
  moneyRange,
  openFirst,
} from '../routes/app/events/payersArea.ts';
import { PAYMENTS, onlyErased } from './budget.ts';
import { BudgetCard, BudgetShell } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { type SampleEvent } from './events.ts';
import {
  type Book,
  ERASED_BOOK,
  ERASED_ONLY_BOOK,
  addPayer,
  applyChoice,
  bookSource,
  chosen,
  editPayer,
  served,
} from './payers.ts';
import { useSending } from './Payers.tsx';
import { ERASED_CLOCK, STAFF_ERASED } from './staffingErased.ts';

const NOTHING_LEFT = 'only';
const NOTHING: PayerPair = { confirmed: '0', potential: '0' };
type Staffing = 'none' | 'some' | typeof NOTHING_LEFT;
type Form = NonNullable<PayersStart['form']>;
type Notice =
  | Extract<PayersNotice, { kind: 'refused' }>
  | { kind: 'removed'; id: string; name: string; before: Book };

const NEW_PAYER: Form = { id: null, name: '', note: '', error: null, noteError: null };

const isErased = (book: Book, lineId: string) =>
  book.lines.some((line) => line.id === lineId && line.erased);

/** The Budget this book belongs to, so a crumb stays on the erased event. */
const homeOf = (book: Book) =>
  budgetAt(onlyErased(book.lines) ? 'staff_erased_only' : 'staff_erased');

function staffingOf(book: Book, payer: Payer): Staffing {
  const erased = payer.covers.filter((one) => isErased(book, one.lineId)).length;

  return erased === 0 ? 'none' : erased === payer.covers.length ? NOTHING_LEFT : 'some';
}

/** Who is paying once staff pay is erased (sc-206777): the product's page, with the Staff line and what it alone made up Not counted. */
export function PayersErasedPage({ event, state }: { event: SampleEvent; state: string }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [book, setBook] = useState(
    state === 'payers_staff_erased_only' ? ERASED_ONLY_BOOK : ERASED_BOOK,
  );
  const [choosing, setChoosing] = useState<ChooseStart | null>(
    state === 'choose_staff_erased'
      ? { ticked: ['dj', 'cars'], mode: 'one', payer: 'couple' }
      : null,
  );
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [heard, setHeard] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const left = useRef(false);
  const payers = served(book, PAYMENTS, true);
  const [openId, setOpenId] = useState(params.get('payer') ?? openFirst(payers.payers, null));
  const { rowLine, pane } = useSending(event, book);
  const open = payers.payers.find((one) => one.id === openId) ?? payers.payers[0];
  const home = homeOf(book);
  const choose = (start: ChooseStart) => {
    setNotice(null);
    setChoosing(start);
  };

  useEffect(() => {
    if (choosing == null && left.current && form == null) title.current?.focus();
    left.current = choosing != null;
  }, [choosing, form]);

  function removePressed(payer: Payer): void {
    const lineIds = coveredBy(payers, payer.id);
    if (lineIds.length > 0) {
      setNotice({ kind: 'refused', name: payer.name, lineIds, count: lineIds.length });

      return;
    }
    setBook({ ...book, payers: book.payers.filter((one) => one.id !== payer.id) });
    setNotice({ kind: 'removed', id: payer.id, name: payer.name, before: book });
    setOpenId(openFirst(payers.payers, null));
    title.current?.focus();
  }

  function undo({ id, name, before }: Extract<Notice, { kind: 'removed' }>): void {
    setBook(before);
    setNotice(null);
    setOpenId(id);
    setHeard(t('payers.back', { name }));
    title.current?.focus();
  }

  if (choosing != null)
    return (
      <ErasedChoose
        event={event}
        book={book}
        start={choosing}
        onBook={setBook}
        onBack={() => setChoosing(null)}
        onAdd={() => {
          setChoosing(null);
          setForm(NEW_PAYER);
        }}
      />
    );

  return (
    <BudgetShell
      event={event}
      now={ERASED_CLOCK}
      trail={[{ label: t('budget.title'), to: home }, { label: t('payers.title') }]}
    >
      {() => (
        <>
          <div aria-live="polite" aria-atomic="true" className="visually-hidden">
            {heard}
          </div>
          <div className="bt-title-row">
            <h1 ref={title} className="bt-title" tabIndex={-1}>
              {t('payers.title')}
            </h1>
            <div className="bt-title-actions">
              <TextAction
                label={t('payers.addAPayer')}
                before="plus"
                onClick={() => setForm(NEW_PAYER)}
              />
              {!onlyErased(book.lines) && (
                <TextAction
                  label={t('payers.chooseWhoPays')}
                  onClick={() => choose({ ticked: [], mode: 'one' })}
                />
              )}
            </div>
          </div>
          {notice?.kind === 'refused' && (
            <div className="py-refused">
              <div className="bt-alert" role="alert">
                <Glyph name="alert" size={16} weight={2.3} />
                <p>{t('payers.coversCosts', { name: notice.name, count: notice.count })}</p>
              </div>
              <TextAction
                label={t('payers.chooseWhoPays')}
                onClick={() => choose({ ticked: notice.lineIds, mode: 'one' })}
              />
            </div>
          )}
          {notice?.kind === 'removed' && (
            <div className="bt-undo" role="status">
              <span className="bt-undo-words">{t('payers.removed', { name: notice.name })}</span>
              <button type="button" className="bt-undo-do" onClick={() => undo(notice)}>
                <Glyph name="undo" size={16} weight={2.4} />
                {t('budget.undo')}
              </button>
            </div>
          )}
          <div className="ev-columns">
            <div className="ev-left">
              <ErasedCard
                event={event}
                payers={payers}
                none={onlyErased(book.lines)}
                onChoose={(lineId) => choose({ ticked: [lineId], mode: 'one' })}
              />
              <Rows>
                {payers.payers.map((one) => {
                  const staffing = staffingOf(book, one);

                  return (
                    <li key={one.id}>
                      <button
                        type="button"
                        className={
                          one.id === open?.id ? 'desk-row bt-row is-on' : 'desk-row bt-row'
                        }
                        aria-expanded={one.id === open?.id}
                        onClick={() => setOpenId(one.id)}
                      >
                        <RowWords
                          title={one.name}
                          lines={[
                            [one.note, rowLine(one)].filter((part) => part != null).join(' · '),
                            ...(staffing === 'none' ? [] : [STAFF_ERASED.excludes]),
                          ]}
                        />
                        <Amount
                          value={<Money payers={payers} of={one.share} staffing={staffing} />}
                        />
                        <Chevron />
                      </button>
                    </li>
                  );
                })}
              </Rows>
            </div>
            <div className="ev-right">
              {open != null && (
                <ErasedPane
                  book={book}
                  payers={payers}
                  payer={open}
                  send={pane(open)}
                  onEdit={() =>
                    setForm({ ...NEW_PAYER, id: open.id, name: open.name, note: open.note ?? '' })
                  }
                  onRemove={() => removePressed(open)}
                />
              )}
            </div>
          </div>
          {form != null && (
            <ErasedForm
              event={event}
              book={book}
              form={form}
              onSaved={(next, id) => {
                setBook(next);
                setNotice(null);
                setOpenId(id);
                setHeard(t('budget.saved'));
              }}
              onClose={() => setForm(null)}
            />
          )}
        </>
      )}
    </BudgetShell>
  );
}

/** Add a payer and Edit on the product's own dialog, over the erased book. */
function ErasedForm({
  event,
  book,
  form,
  onSaved,
  onClose,
}: {
  event: SampleEvent;
  book: Book;
  form: Form;
  onSaved: (book: Book, id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [source] = useState(() => {
    const inner = bookSource(book, PAYMENTS, true);

    return {
      ...inner,
      add: (typed: Parameters<typeof inner.add>[0]) => {
        const added = addPayer(book, typed.name, typed.note ?? '');
        onSaved(added.book, added.id);

        return inner.add(typed);
      },
      change: (...[id, typed]: Parameters<typeof inner.change>) => {
        onSaved(editPayer(book, id, typed.name, typed.note ?? ''), id);

        return inner.change(id, typed);
      },
    };
  });

  return (
    <PayersScreen
      source={source}
      writes
      home={homeOf(book)}
      titleTail={[t('budget.title'), event.name]}
      start={{ form }}
      renderCard={() => null}
      renderFrame={({ dialog }) => dialog ?? <Leave then={onClose} />}
    />
  );
}

/** Choose who pays on the product's own form, with no erased line to tick, split or warn about. */
function ErasedChoose({
  event,
  book,
  start,
  onBook,
  onBack,
  onAdd,
}: {
  event: SampleEvent;
  book: Book;
  start: ChooseStart;
  onBook: (change: (book: Book) => Book) => void;
  onBack: () => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const [source] = useState(() => {
    const kept = { ...book, lines: book.lines.filter((line) => !line.erased) };
    const inner = bookSource(kept, PAYMENTS, true);

    return {
      ...inner,
      choose: (...[lineIds, split, currency]: Parameters<typeof inner.choose>) => {
        onBook((now) => applyChoice(now, lineIds, chosen(split)));

        return inner.choose(lineIds, split, currency);
      },
    };
  });

  return (
    <PayersScreen
      source={source}
      writes
      home={homeOf(book)}
      titleTail={[t('budget.title'), event.name]}
      start={{ choosing: start }}
      renderCard={() => null}
      renderFrame={({ choosing, back, body, dialog }) => (
        <BudgetShell
          event={event}
          now={ERASED_CLOCK}
          trail={[
            { label: t('budget.title'), to: homeOf(book) },
            { label: t('payers.title'), to: budgetAt('payers_staff_erased'), onClick: back },
            { label: t('payers.chooseTitle') },
          ]}
        >
          {() => (choosing ? body : <Leave then={dialog == null ? onBack : onAdd} />)}
        </BudgetShell>
      )}
    />
  );
}

function Leave({ then }: { then: () => void }) {
  const go = useRef(then);

  useEffect(() => go.current(), []);

  return null;
}

function Money({
  payers,
  of,
  staffing,
}: {
  payers: EventPayers;
  of: PayerPair | null;
  staffing: Staffing;
}) {
  const { t } = useTranslation();

  return staffing === NOTHING_LEFT || of == null
    ? STAFF_ERASED.notCounted
    : moneyRange(t, of.confirmed, of.potential, payers.currency, dateLocale());
}

function ErasedCard({
  event,
  payers,
  none,
  onChoose,
}: {
  event: SampleEvent;
  payers: EventPayers;
  none: boolean;
  onChoose: (lineId: string) => void;
}) {
  const { t } = useTranslation();
  const next = payers.next;
  const locale = dateLocale();
  const range = (pair: PayerPair | null) => {
    const { confirmed, potential } = pair ?? NOTHING;
    const [low, high] = [confirmed, potential].map((one) =>
      wholeMoney(one, payers.currency, locale),
    ) as [string, string];

    return low === high ? low : t('budget.range', { low, high });
  };

  return (
    <BudgetCard event={event} label={t('payers.hasAPayer')}>
      <ul className="desk-glass-tags glass-wraps">
        <li className="desk-glass">{t('payers.count', { count: payers.payers.length })}</li>
      </ul>
      <p className="bt-head">{t('payers.hasAPayer')}</p>
      <CardFigure figure={none ? STAFF_ERASED.notCounted : range(payers.hasPayer)} />
      {!none && (
        <OnCard>
          {t('payers.outOfNone', {
            range: range(payers.total),
            none: range(payers.noPayer),
            count: payers.noPayer.costs,
          })}
        </OnCard>
      )}
      <OnCard>{STAFF_ERASED.excludes}</OnCard>
      {next != null && (
        <div className="bt-card-foot bt-card-foot-stack">
          <p className="bt-card-strong">{t('payers.next', { cost: next.label })}</p>
          <CardStep label={t('payers.chooseWhoPays')} onClick={() => onChoose(next.id)} />
        </div>
      )}
    </BudgetCard>
  );
}

function ErasedPane({
  book,
  payers,
  payer,
  send,
  onEdit,
  onRemove,
}: {
  book: Book;
  payers: EventPayers;
  payer: Payer;
  send: ReactNode;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const head = useId();
  const locale = dateLocale();
  const staffing = staffingOf(book, payer);
  const excludes = staffing === 'none' ? [] : [STAFF_ERASED.excludes];
  const share = payer.share ?? NOTHING;
  const still = payer.stillToCome ?? share;
  const settled = Number(still.confirmed) === 0 && Number(still.potential) === 0;

  return (
    <section className="py-pane" aria-label={payer.name}>
      <h2 className="py-name">{payer.name}</h2>
      {payer.note != null && <p className="py-note">{payer.note}</p>}
      <Rows>
        <li>
          <div className="desk-row bt-row">
            <RowWords
              title={t('payers.theirShare')}
              lines={[
                ...(staffing === NOTHING_LEFT
                  ? []
                  : [
                      Number(share.confirmed) === Number(share.potential)
                        ? t('payers.fixedShare')
                        : t('budget.rangeLine'),
                    ]),
                ...excludes,
              ]}
            />
            <Amount value={<Money payers={payers} of={payer.share} staffing={staffing} />} />
          </div>
        </li>
        <li>
          <div className="desk-row bt-row">
            <RowWords title={t('payers.paid')} />
            <Amount value={minorMoney(payer.paid ?? '0', payers.currency, locale)} />
          </div>
        </li>
        <li>
          <div className="desk-row bt-row">
            <RowWords title={t('payers.stillToCome')} lines={excludes} />
            <Amount
              value={
                staffing !== NOTHING_LEFT && settled ? (
                  t('payers.nothingStillToCome')
                ) : (
                  <Money payers={payers} of={still} staffing={staffing} />
                )
              }
            />
          </div>
        </li>
      </Rows>
      {payer.covers.length > 0 && (
        <section className="desk-block" aria-labelledby={head}>
          <Head title={<span id={head}>{t('payers.covers')}</span>} level={3} />
          <Rows>
            {payer.covers.map((one) => {
              const erased = isErased(book, one.lineId);

              return (
                <li key={one.lineId}>
                  <div className="desk-row bt-row">
                    <RowWords
                      title={one.label}
                      lines={[erased ? STAFF_ERASED.pay : howWords(t, payers, one, locale)]}
                    />
                    <Amount
                      value={
                        <Money
                          payers={payers}
                          of={one.part}
                          staffing={erased ? NOTHING_LEFT : 'none'}
                        />
                      }
                    />
                  </div>
                </li>
              );
            })}
          </Rows>
        </section>
      )}
      {send}
      <div className="py-actions">
        <TextAction label={t('payers.edit')} onClick={onEdit} />
        {staffing === 'none' && <TextAction label={t('payers.remove')} red onClick={onRemove} />}
      </div>
    </section>
  );
}
