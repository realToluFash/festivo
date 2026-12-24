import { type EventPayers, type Payer } from '@soirely/api-client';
import { type ReactNode, useId, useState } from 'react';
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
import { howWords, moneyRange, openFirst } from '../routes/app/events/payersArea.ts';
import { PAYMENTS, onlyErased } from './budget.ts';
import { BudgetCard, BudgetShell } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { type SampleEvent } from './events.ts';
import { type Book, ERASED_BOOK, ERASED_ONLY_BOOK, served } from './payers.ts';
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
  const book = state === 'payers_staff_erased_only' ? ERASED_ONLY_BOOK : ERASED_BOOK;
  const [payers] = useState(() => served(book, PAYMENTS, true));
  const [openId, setOpenId] = useState(params.get('payer') ?? openFirst(payers.payers, null));
  const { rowLine, pane } = useSending(event, book);
  const open = payers.payers.find((one) => one.id === openId) ?? payers.payers[0];
  const go = (to: string) => () => void navigate(budgetAt(to));

  return (
    <BudgetShell
      event={event}
      now={ERASED_CLOCK}
      trail={[{ label: t('budget.title'), to: budgetAt() }, { label: t('payers.title') }]}
    >
      {() => (
        <>
          <div className="bt-title-row">
            <h1 className="bt-title" tabIndex={-1}>
              {t('payers.title')}
            </h1>
            <div className="bt-title-actions">
              <TextAction label={t('payers.addAPayer')} before="plus" onClick={go('add_payer')} />
              {!onlyErased(book.lines) && (
                <TextAction label={t('payers.chooseWhoPays')} onClick={go('choose_several')} />
              )}
            </div>
          </div>
          <div className="ev-columns">
            <div className="ev-left">
              <ErasedCard event={event} payers={payers} none={onlyErased(book.lines)} />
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
}: {
  event: SampleEvent;
  payers: EventPayers;
  none: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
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
      {payers.next != null && (
        <div className="bt-card-foot bt-card-foot-stack">
          <p className="bt-card-strong">{t('payers.next', { cost: payers.next.label })}</p>
          <CardStep
            label={t('payers.chooseWhoPays')}
            onClick={() => void navigate(budgetAt('choose_one'))}
          />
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
        <TextAction label={t('payers.remove')} red onClick={onRemove} />
      </div>
    </section>
  );
}
