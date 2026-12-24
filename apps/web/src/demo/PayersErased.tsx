import { type EventPayers, type Payer } from '@soirely/api-client';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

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
import { Amount, Rows } from '../routes/app/events/QuoteParts.tsx';
import { PayersScreen } from '../routes/app/events/PayersArea.tsx';
import {
  type ChooseStart,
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
  applyChoice,
  bookSource,
  chosen,
  served,
} from './payers.ts';
import { useSending } from './Payers.tsx';
import { ERASED_CLOCK, STAFF_ERASED } from './staffingErased.ts';

const NOTHING_LEFT = 'only';
type Staffing = 'none' | 'some' | typeof NOTHING_LEFT;

const isErased = (book: Book, lineId: string) =>
  book.lines.some((line) => line.id === lineId && line.erased);

function staffingOf(book: Book, payer: Payer): Staffing {
  const erased = payer.covers.filter((one) => isErased(book, one.lineId)).length;

  return erased === 0 ? 'none' : erased === payer.covers.length ? NOTHING_LEFT : 'some';
}

/** Who is paying once staff pay is erased (sc-206777): the product's page, with the Staff line and what it alone made up Not counted. */
export function PayersErasedPage({ event, state }: { event: SampleEvent; state: string }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(
    state === 'payers_staff_erased_only' ? ERASED_ONLY_BOOK : ERASED_BOOK,
  );
  const [choosing, setChoosing] = useState<ChooseStart | null>(
    state === 'choose_staff_erased'
      ? { ticked: ['dj', 'cars'], mode: 'one', payer: 'couple' }
      : null,
  );
  const title = useRef<HTMLHeadingElement>(null);
  const left = useRef(false);
  const payers = served(book, PAYMENTS, true);
  const [openId, setOpenId] = useState(params.get('payer') ?? openFirst(payers.payers, null));
  const { rowLine, pane } = useSending(event, book);
  const open = payers.payers.find((one) => one.id === openId) ?? payers.payers[0];
  const go = (to: string) => () => void navigate(budgetAt(to));

  useEffect(() => {
    if (choosing == null && left.current) title.current?.focus();
    left.current = choosing != null;
  }, [choosing]);

  if (choosing != null)
    return (
      <ErasedChoose
        event={event}
        book={book}
        start={choosing}
        onBook={setBook}
        onBack={() => setChoosing(null)}
        onAdd={go('add_payer')}
      />
    );

  return (
    <BudgetShell
      event={event}
      now={ERASED_CLOCK}
      trail={[{ label: t('budget.title'), to: budgetAt() }, { label: t('payers.title') }]}
    >
      {() => (
        <>
          <div className="bt-title-row">
            <h1 ref={title} className="bt-title" tabIndex={-1}>
              {t('payers.title')}
            </h1>
            <div className="bt-title-actions">
              <TextAction label={t('payers.addAPayer')} before="plus" onClick={go('add_payer')} />
              {!onlyErased(book.lines) && (
                <TextAction
                  label={t('payers.chooseWhoPays')}
                  onClick={() => setChoosing({ ticked: [], mode: 'one' })}
                />
              )}
            </div>
          </div>
          <div className="ev-columns">
            <div className="ev-left">
              <ErasedCard
                event={event}
                payers={payers}
                none={onlyErased(book.lines)}
                onChoose={(lineId) => setChoosing({ ticked: [lineId], mode: 'one' })}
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
                            `${one.note} · ${rowLine(one)}`,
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
                  onEdit={go('payer_edit')}
                  onRemove={go('remove_refused')}
                />
              )}
            </div>
          </div>
        </>
      )}
    </BudgetShell>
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
      home={budgetAt()}
      titleTail={[t('budget.title'), event.name]}
      start={{ choosing: start }}
      renderCard={() => null}
      renderFrame={({ choosing, back, body, dialog }) => (
        <BudgetShell
          event={event}
          now={ERASED_CLOCK}
          trail={[
            { label: t('budget.title'), to: budgetAt() },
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
  of: Payer['share'];
  staffing: Staffing;
}) {
  const { t } = useTranslation();

  return staffing === NOTHING_LEFT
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
  const range = ({ confirmed, potential }: Payer['share']) => {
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
      <p className="bt-figure">{none ? STAFF_ERASED.notCounted : range(payers.hasPayer)}</p>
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
  const still = payer.stillToCome ?? payer.share;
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
                      Number(payer.share.confirmed) === Number(payer.share.potential)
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
      {send}
      <div className="py-actions">
        <TextAction label={t('payers.edit')} onClick={onEdit} />
        {staffing === 'none' && <TextAction label={t('payers.remove')} red onClick={onRemove} />}
      </div>
    </section>
  );
}
