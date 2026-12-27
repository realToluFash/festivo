import {
  type AgainstPlan,
  ApiError,
  type BudgetLine,
  type BudgetMargin,
  type BudgetLineTyped,
  COST_BASES,
  type CostBasis,
  type EventBudget,
  type EventPayers,
  type EventQuote,
  type EventQuotes,
  type OrganisationEvent,
  type Plan,
  type DuePayment,
  type ScheduledPayment,
  VENDOR_CATEGORIES,
  type VendorCategory,
  linePrice,
  realtimeTopic,
} from '@soirely/api-client';
import {
  categoriesOf,
  ceilingLiveWords,
  ceilingSentence,
  ceilingStateWord,
  formatTimeOfDay,
  listFormat,
  liveWords,
  moneyLanguage,
  numberFormat,
  rateWords,
  reasonWords,
  rowLine,
  typedAmount,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import {
  type ReactNode,
  type RefObject,
  type RefCallback,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router';

import { api } from '../../../api.ts';
import { FeatureLock } from '../../../components/FeatureLock.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import {
  CardStep,
  Chevron,
  Dialog,
  Field,
  Head,
  OnCard,
  RowWords,
  Says,
  TextAction,
} from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { focusLost, LayersContext, useDeskLayers } from '../../../layers.ts';
import { useOwnOfflineNotice } from '../../../offline.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { can, canOn, useSession } from '../../../session.ts';
import { Toast } from '../../../components/Toast.tsx';
import { keptKeys, keptLoad, useAnsweredAgain, useKeptAsShown } from '../../../tabKept.ts';
import {
  budgetWords,
  cardFigure,
  NOTE_MAX,
  WHAT_MAX,
  basisLine,
  characters,
  currencySign,
  lineState,
  priceProblem,
  priceProblemWords,
  rateInSentence,
  removedWords,
  sentPrice,
  minorMoney,
  perHeadPairs,
  WASH_MS,
  wholeMoney,
} from './budgetArea.ts';
import {
  AfterPaymentsBlock,
  MarginCard,
  MarginCosts,
  MarkupBlock,
  MarkupDialog,
  type MarkupOpening,
} from './BudgetMargin.tsx';
import { listedOnMarginFace } from './budgetMargin.ts';
import { MoneyField, Pairs } from './BudgetParts.tsx';
import {
  CategoryCeiling,
  CeilingBlock,
  CeilingDialog,
  CeilingRing,
  RateWarning,
} from './CeilingParts.tsx';
import { rateCrossing } from './ceilingArea.ts';
import { PaymentDialog, QuoteDialog } from './QuoteForms.tsx';
import { CancelDialog, MadeDialog, MarkPaidDialog } from './PaymentForms.tsx';
import {
  type Amending,
  BudgetRow,
  CoverCard,
  DueNext,
  EverythingDue,
  QuotesNotLoaded,
  ReadOnlyLine,
  Rows,
  VendorPage,
  VendorsQuoted,
} from './QuoteParts.tsx';
import {
  type QuoteForm,
  budgetPath,
  budgetView,
  againstPlanPath,
  startFromPath,
  payersPath,
  staffRatesPath,
  cardDue,
  dueInOrder,
  longDay,
  todayIn,
  vendorPagePath,
} from './quotesArea.ts';
import { AgainstPlanArea, AgainstPlanBlock } from './AgainstPlanArea.tsx';
import { PayersArea, WhoIsPaying } from './PayersArea.tsx';
import { erasedPayerNames } from './payersArea.ts';
import {
  CalibrationArea,
  OtherEventsBlock,
  SaveTemplateDialog,
  StartFromArea,
} from './TemplatesArea.tsx';
import { TemplateListArea } from './TemplateListArea.tsx';
import { ShareArea } from './ShareArea.tsx';
import { sharePath } from './shareArea.ts';
import { StaffLine, StaffRatesArea } from './StaffRatesArea.tsx';
import { MenuCostLine } from './MenuCostLine.tsx';
import { menuPath, perHeadHint, perHeadNamed } from './menuCostLine.ts';
import { useHubTopics } from './useHubTopics.ts';
import { MovedHere } from './MovedHere.tsx';
import { shareBudget, shareBudgetBridge, useAssistantShared } from './assistantShared.ts';
import { DraftBanner, DraftTag, PendingRow } from './BudgetAssist.tsx';
import { type DraftLine, addedAtWords, pendingOf } from './budgetAssist.ts';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './budget.css';

const MINUTE_MS = 60_000;

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; budget: EventBudget };

type QuotesLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; quotes: EventQuotes };

interface Quoting {
  form: QuoteForm;
  quote: EventQuote | null;
}

interface Said {
  id: string;
  words: string;
  ok: boolean;
}

interface Removed {
  line: BudgetLine;
  words: string;
  gone?: boolean;
  /** sc-164563: the bar a switch to From the menu leaves, whose Undo puts `line` back as it was. */
  switched?: boolean;
}

/** An event's Budget, or Who is paying (sc-91) or Staff rates (sc-101) under it. */
export function BudgetArea({ event }: { event: OrganisationEvent }) {
  const { '*': rest = '' } = useParams();

  const kind = budgetView(rest).kind;

  if (kind === 'payers') return <PayersArea event={event} />;
  if (kind === 'staffRates') return <StaffRatesArea event={event} />;
  if (kind === 'plan') return <AgainstPlanArea event={event} />;
  if (kind === 'start') return <StartFromArea event={event} />;
  if (kind === 'calibration') return <CalibrationArea event={event} />;
  if (kind === 'templates') return <TemplateListArea event={event} />;
  if (kind === 'share') return <ShareArea event={event} />;

  return <BudgetHome event={event} />;
}

/** An event's Budget at a desk (sc-85), as Budget A's demo draws it: the card with the range, the costs under their categories, a rate opened in place, Add a cost. */
function BudgetHome({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const { layers, covered, setHost } = useDeskLayers();
  const locale = dateLocale();
  const stale = useOwnOfflineNotice();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const answeredAgain = useAnsweredAgain();
  const [opened, setOpened] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [live, setLive] = useState<string | null>(null);
  const [washed, setWashed] = useState(0);
  const [adding, setAdding] = useState(false);
  const [heard, setHeard] = useState('');
  const [toRow, setToRow] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const undoRequested = useRef(false);
  const undoWasFocused = useRef(false);
  const hasUndoWithoutDrafts = useRef(false);
  const setUndoButton = useCallback((button: HTMLButtonElement | null) => {
    undoRef.current = button;
    if (button == null) return;

    return () => {
      undoWasFocused.current = document.activeElement === button;
      undoRef.current = null;
    };
  }, []);
  const shown = useRef<EventBudget | null>(null);
  const known = useRef(new Set<string>());
  const own = useRef(0);
  const marginReader = event.permissions.includes('budget.margin');
  const [marginRead, setMargin] = useState<BudgetMargin | null>(null);
  const [availableOn, setAvailableOn] = useState<Plan | null>(null);
  const marginRequest = useRef(0);
  const margin = marginReader ? marginRead : null;
  const [marginFace, setMarginFace] = useState(false);
  const [markupOpening, setMarkupOpening] = useState<MarkupOpening | null>(null);
  const session = useSession();
  const { '*': rest = '' } = useParams();
  const view = budgetView(rest);
  const viewKey = view.kind === 'vendor' ? `vendor:${view.vendorId}` : view.kind;
  const [quotesLoad, setQuotesLoad] = useState<QuotesLoad>({ kind: 'loading' });
  const [payers, setPayers] = useState<EventPayers | null>(null);
  const [plan, setPlan] = useState<AgainstPlan | null>(null);
  const [quoting, setQuoting] = useState<Quoting | null>(null);
  const [paying, setPaying] = useState<EventQuote | null>(null);
  const [amending, setAmending] = useState<Amending | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [notRemoved, setNotRemoved] = useState(false);
  const [retryingQuotes, setRetryingQuotes] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const [marking, setMarking] = useState<{ quoteId: string; paymentId: string } | null>(null);
  const [cancelling, setCancelling] = useState<ScheduledPayment | null>(null);
  const [making, setMaking] = useState(false);
  const [marked, setMarked] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sourcesFound, setSourcesFound] = useState(false);
  const [ceilingOpen, setCeilingOpen] = useState(false);
  const viewed = useRef(false);
  const quotes = quotesLoad.kind === 'loaded' ? quotesLoad.quotes : null;
  const shownQuote =
    view.kind === 'vendor'
      ? (quotes?.quotes.find((one) => one.vendor.id === view.vendorId) ?? null)
      : null;
  const sub =
    view.kind === 'due'
      ? t('quotes.everythingDueTitle')
      : view.kind === 'vendor'
        ? (shownQuote?.vendor.name ?? null)
        : null;

  usePageTitle(
    pageTitle(
      t,
      sub == null ? [t('budget.title'), event.name] : [sub, t('budget.title'), event.name],
    ),
  );

  useEffect(() => {
    let current = true;

    api.quotes(event.id).then(
      (found) => current && setQuotesLoad({ kind: 'loaded', quotes: found }),
      () => current && setQuotesLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain]);

  const readPayers = useCallback(() => {
    api.payers(event.id).then(setPayers, () => undefined);
    api.againstPlan(event.id).then(setPlan, () => undefined);
  }, [event.id]);

  useEffect(readPayers, [readPayers, attempt, answeredAgain]);

  const [seenView, setSeenView] = useState(viewKey);
  if (seenView !== viewKey) {
    setSeenView(viewKey);
    setAmending(null);
    setRemoving(null);
    setNotRemoved(false);
    setEarlier(false);
    setMarked(null);
    setDeleted(null);
  }

  useEffect(() => {
    if (viewed.current) title.current?.focus();
    viewed.current = true;
  }, [viewKey]);

  useEffect(() => {
    let current = true;

    keptLoad(keptKeys.budget(event.id), api.budget(event.id)).then(
      (budget) => {
        if (!current) return;
        shown.current = budget;
        for (const line of budget.lines) known.current.add(line.id);
        setLoad({ kind: 'loaded', budget });
      },
      () => current && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain]);
  useKeptAsShown(keptKeys.budget(event.id), load.kind === 'loaded' ? load.budget : null);

  const sourcesReader = canOn(event, 'budget.manage');

  useEffect(() => {
    if (!sourcesReader) return;
    let current = true;
    api.budgetSources(event.id).then(
      (read) => current && setSourcesFound(read.groups.length > 0),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [event.id, sourcesReader, attempt, answeredAgain]);

  const readMargin = useCallback(() => {
    if (!marginReader) return;
    const request = ++marginRequest.current;
    api.budgetMargin(event.id).then(
      (result) => {
        if (request !== marginRequest.current) return;
        setMargin(result);
        setAvailableOn(null);
      },
      (error: unknown) => {
        if (request !== marginRequest.current) return;
        setMargin(null);
        setAvailableOn(
          error instanceof ApiError && error.is('plan_required')
            ? (error.problem.availableOn ?? null)
            : null,
        );
      },
    );
  }, [event.id, marginReader]);

  useEffect(readMargin, [readMargin, attempt, answeredAgain, session.organisation?.plan]);

  useEffect(() => {
    if (washed === 0) return;
    const timer = window.setTimeout(() => setWashed(0), WASH_MS);

    return () => window.clearTimeout(timer);
  }, [washed]);

  useEffect(() => {
    if (toRow == null) return;
    let tries = 20;
    let timer = 0;
    // A closing dialog hands focus back to its opener first, so wait until the page is no longer inert.
    const go = () => {
      const row = document.querySelector<HTMLElement>(`[data-line="${toRow}"] button`);
      if (row != null && row.closest('[inert]') == null) {
        row.focus();
        setToRow(null);
      } else if (tries-- > 0) timer = window.setTimeout(go, 50);
    };
    timer = window.setTimeout(go, 0);

    return () => window.clearTimeout(timer);
  }, [toRow]);

  const adopt = useCallback((budget: EventBudget) => {
    shown.current = budget;
    for (const line of budget.lines) known.current.add(line.id);
    setLoad({ kind: 'loaded', budget });
  }, []);

  /** The reader's own change, read back: never announced as another tab's. */
  const readOwn = useCallback(async (): Promise<EventBudget | null> => {
    own.current += 1;
    try {
      const budget = await api.budget(event.id);
      adopt(budget);

      return budget;
    } catch {
      return null;
    } finally {
      own.current -= 1;
    }
  }, [adopt, event.id]);

  const lent = useAssistantShared(event.id);
  const shownBudget = load.kind === 'loaded' ? load.budget : null;
  useEffect(() => shareBudget(event.id, shownBudget), [event.id, shownBudget]);
  useEffect(() => {
    shareBudgetBridge(event.id, {
      reload: async () => {
        await readOwn();
      },
    });

    return () => {
      shareBudgetBridge(event.id, null);
      shareBudget(event.id, null);
    };
  }, [event.id, readOwn]);
  const draft = draftShownOf(lent.budgetCard, event.timeZone, dateLocale());

  const readQuotes = useCallback(async (): Promise<void> => {
    try {
      setQuotesLoad({ kind: 'loaded', quotes: await api.quotes(event.id) });
    } catch {
      return;
    }
  }, [event.id]);

  const readLive = useCallback(() => {
    void readQuotes();
    readPayers();
    api.budget(event.id).then(
      (budget) => {
        const was = shown.current;
        const words =
          was == null
            ? null
            : (liveWords(budgetWords(t), was, budget, locale, known.current) ??
              ceilingLiveWords(
                budgetWords(t),
                was.ceiling,
                budget.ceiling,
                (category) => t(`vendors.categories.${category}`),
                budget.currency,
                locale,
              ));
        adopt(budget);
        if (own.current > 0 || words == null) return;
        const costsCrossedEmpty =
          was != null && (was.lines.length === 0) !== (budget.lines.length === 0);
        setLive(hasUndoWithoutDrafts.current && costsCrossedEmpty ? null : words);
        setWashed((n) => n + 1);
      },
      () => undefined,
    );
  }, [adopt, event.id, locale, readPayers, readQuotes, t]);

  const topics = useMemo(
    () => [
      realtimeTopic('EventBudget', event.id),
      realtimeTopic('EventHeadcount', event.id),
      realtimeTopic('EventQuotes', event.id),
      realtimeTopic('EventCheckIn', event.id),
    ],
    [event.id],
  );
  useHubTopics(topics, () => api.budgetSubscription(event.id), readLive, readLive);

  const marginHeld = margin != null;
  const marginTopics = useMemo(
    () =>
      !marginHeld
        ? []
        : [
            realtimeTopic('EventBudgetMargin', event.id),
            realtimeTopic('EventHeadcount', event.id),
            realtimeTopic('EventCheckIn', event.id),
          ],
    [event.id, marginHeld],
  );
  useHubTopics(
    marginTopics,
    () => api.budgetMarginSubscription(event.id),
    () => {
      readMargin();
      if (marginFace && own.current === 0) setWashed((n) => n + 1);
    },
    readMargin,
  );
  const budget = load.kind === 'loaded' ? load.budget : null;
  const hasCosts = budget != null && budget.lines.length > 0;
  const offersMargin = hasCosts && !budget.lines.some((one) => one.erased);
  const onMarginFace = offersMargin && marginFace && margin != null;
  const marginLock =
    marginReader && session.organisation?.id === event.organisationId ? availableOn : null;
  const onLockedMarginFace = offersMargin && marginFace && marginLock != null;

  const empty = budget != null && budget.lines.length === 0 && draft.pending.length === 0;
  useLayoutEffect(() => {
    hasUndoWithoutDrafts.current =
      removed != null && view.kind === 'home' && !onMarginFace && draft.pending.length === 0;
    const keepFocus = undoWasFocused.current && focusLost();
    undoWasFocused.current = false;
    if (removed == null || removed.gone === true) undoRequested.current = false;

    const button = undoRef.current;
    if (button == null || button.closest('[inert]') != null) return;
    if (!undoRequested.current && !keepFocus) return;

    undoRequested.current = false;
    button.focus();
  });

  const home = budgetPath(event.id);
  const vendorAt = (vendorId: string) => vendorPagePath(event.id, vendorId);
  const writes = quotes != null && quotes.entitled && canOn(event, 'budget.manage');
  const manages = canOn(event, 'budget.manage');
  const readOnly = quotes != null && !quotes.entitled && quotes.quotes.length > 0;
  const quotesShown =
    quotesLoad.kind === 'failed' || (quotes != null && (quotes.entitled || readOnly));
  const tell = (words: string) => setTold(words);

  const crumb = (
    <>
      <div className="ev-crumb-row">
        <nav className="ev-crumb" aria-label={t('budget.crumb')}>
          <ol>
            <li className="ev-crumb-part">
              <Link to="/app/events">{t('budget.events')}</Link>
            </li>
            <li className="ev-crumb-part">
              <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
              <Link className="ev-crumb-name" to={`/app/events/${encodeURIComponent(event.id)}`}>
                {event.name}
              </Link>
            </li>
            {sub == null ? (
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{t('budget.title')}</span>
              </li>
            ) : (
              <>
                <li className="ev-crumb-part">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <Link className="ev-crumb-name" to={home}>
                    {t('budget.title')}
                  </Link>
                </li>
                <li className="ev-crumb-part" aria-current="page">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <span className="ev-crumb-name">{sub}</span>
                </li>
              </>
            )}
          </ol>
        </nav>
        {desk.bell}
      </div>
      <MovedHere />
    </>
  );

  const openAdd = () => {
    setAdding(true);
    setLive(null);
  };

  if (view.kind === 'unknown' || (view.kind === 'vendor' && quotes != null && shownQuote == null))
    return <Navigate replace to={home} />;

  const failed = load.kind === 'failed' || (view.kind !== 'home' && quotesLoad.kind === 'failed');
  const waiting =
    !failed && (load.kind === 'loading' || (view.kind !== 'home' && quotesLoad.kind === 'loading'));
  const retry = () => {
    setLoad((was) => (was.kind === 'failed' ? { kind: 'loading' } : was));
    setQuotesLoad((was) => (was.kind === 'failed' ? { kind: 'loading' } : was));
    setAttempt((n) => n + 1);
  };
  const afterQuote = async (words: string, revised: boolean) => {
    await readQuotes();
    setQuoting(null);
    if (revised) setEarlier(false);
    tell(words);
  };
  const retryQuotes = async () => {
    if (retryingQuotes) return;
    setRetryingQuotes(true);
    try {
      setQuotesLoad({ kind: 'loaded', quotes: await api.quotes(event.id) });
      title.current?.focus();
    } catch {
      return;
    } finally {
      setRetryingQuotes(false);
    }
  };
  const removePayment = async (payment: ScheduledPayment) => {
    if (quotes == null) return;
    try {
      await api.removePayment(event.id, payment.id);
    } catch {
      setNotRemoved(true);
      return;
    }
    await readQuotes();
    setRemoving(null);
    setNotRemoved(false);
    title.current?.focus();
    tell(
      t('quotes.paymentRemoved', {
        what: payment.description,
        amount: minorMoney(payment.amount, quotes.currency, locale),
      }),
    );
  };

  const paymentAt = (quoteId: string, paymentId: string) => {
    const quote = quotes?.quotes.find((one) => one.id === quoteId) ?? null;
    const payment = quote?.payments.find((one) => one.id === paymentId) ?? null;

    return quote == null || payment == null ? null : { quote, payment };
  };
  const markingAt = marking == null ? null : paymentAt(marking.quoteId, marking.paymentId);
  const homeMarked =
    view.kind === 'home' && marked != null
      ? (quotes?.quotes
          .flatMap((quote) =>
            quote.payments.map((payment) => ({ payment, vendor: quote.vendor.name })),
          )
          .find((one) => one.payment.id === marked && one.payment.paid != null) ?? null)
      : null;
  const focusPayment = (id: string) => {
    let tries = 20;
    const go = () => {
      const to = document.querySelector<HTMLElement>(`[data-payment="${id}"] .desk-text`);
      if (to != null && to.closest('[inert]') == null) to.focus();
      else if (tries-- > 0) window.requestAnimationFrame(go);
      else title.current?.focus();
    };
    window.requestAnimationFrame(go);
  };
  const failedWords = (error: unknown) =>
    error instanceof ApiError && error.problem.detail != null && error.status !== 0
      ? error.problem.detail
      : t('budget.form.failed');
  const undoPaid = async (payment: ScheduledPayment) => {
    if (quotes == null) return;
    try {
      await api.undoPaid(event.id, payment.id);
    } catch (error) {
      tell(failedWords(error));
      return;
    }
    await readQuotes();
    setMarked(null);
    if (payment.addedAsPaid && payment.paid != null && shownQuote != null) {
      const words = t('quotes.deleted', {
        amount: minorMoney(payment.paid.amount, quotes.currency, locale),
        vendor: shownQuote.vendor.name,
        day: longDay(payment.paid.paidOn, locale),
        what: payment.description,
      });
      setDeleted(words);
      title.current?.focus();
      return;
    }
    if (view.kind === 'home') title.current?.focus();
    else focusPayment(payment.id);
  };
  const restorePayment = async (payment: ScheduledPayment) => {
    try {
      await api.restorePayment(event.id, payment.id);
    } catch (error) {
      tell(failedWords(error));
      return;
    }
    await readQuotes();
    focusPayment(payment.id);
  };

  /** sc-164563: the whole line sent with the menu's basis and no rate. A change leaves its quote where it is. */
  const switchLine = async (line: BudgetLine): Promise<string | null> => {
    try {
      await api.changeBudgetLine(event.id, line.id, {
        label: line.label,
        category: line.category,
        basis: 'from_menu',
        ...(line.note == null ? {} : { note: line.note }),
      });
    } catch (error) {
      const refused = error instanceof ApiError ? error.fieldErrors()['basis'] : undefined;

      return refused ?? t('budgetMenu.switch.failed');
    }
    const words =
      line.notPriced || line.rate == null
        ? t('budgetMenu.switch.doneNoRate', { name: line.label })
        : t('budgetMenu.switch.done', {
            name: line.label,
            rate: rateInSentence(line.rate, line.currency, locale),
          });
    setOpened(null);
    setSaid(null);
    setLive(null);
    undoRequested.current = true;
    setRemoved({ line, words, switched: true });
    await readOwn();
    setLit(line.id);
    setWashed((n) => n + 1);

    return null;
  };

  const undoSwitch = async (back: BudgetLine): Promise<void> => {
    try {
      await api.changeBudgetLine(event.id, back.id, {
        label: back.label,
        category: back.category,
        basis: back.basis,
        ...(back.rate == null ? {} : { rate: back.rate }),
        currency: back.currency,
        ...(back.note == null ? {} : { note: back.note }),
      });
    } catch (error) {
      const lapsed = error instanceof ApiError && error.status === 404;
      const currencyChanged = error instanceof ApiError && error.fieldErrors()['currency'] != null;
      const words = lapsed
        ? t('budgetMenu.switch.notBackGone', { name: back.label })
        : currencyChanged
          ? t('budgetMenu.switch.notBackCurrency')
          : t('budget.notBack');
      setRemoved({ line: back, words, gone: lapsed || currencyChanged, switched: true });
      setHeard(words);
      return;
    }
    await readOwn();
    setRemoved(null);
    setHeard(
      back.notPriced || back.rate == null
        ? t('budget.back', { name: back.label })
        : t('budgetMenu.switch.back', {
            name: back.label,
            rate: rateInSentence(back.rate, back.currency, locale),
          }),
    );
    setLit(back.id);
    setWashed((n) => n + 1);
    setToRow(back.id);
  };

  const undo = async (): Promise<void> => {
    if (removed == null || removed.gone === true) return;
    if (removed.switched === true) {
      await undoSwitch(removed.line);
      return;
    }
    try {
      await api.putBackBudgetLine(event.id, removed.line.id);
    } catch (error) {
      const lapsed = error instanceof ApiError && error.status === 404;
      const currencyChanged = error instanceof ApiError && error.is('budget_line_currency_changed');
      const taken = error instanceof ApiError && error.fieldErrors()['basis'] != null;
      const gone = lapsed || currencyChanged || taken;
      const words = t(
        currencyChanged
          ? 'budget.notBackCurrency'
          : lapsed
            ? 'budget.notBackGone'
            : taken
              ? removed.line.basis === 'from_menu'
                ? 'budget.notBackMenu'
                : 'budget.notBackStaff'
              : 'budget.notBack',
      );
      setRemoved({ line: removed.line, words, gone });
      setHeard(words);
      return;
    }
    await readOwn();
    setRemoved(null);
    setHeard(t('budget.back', { name: removed.line.label }));
    setLit(removed.line.id);
    setToRow(removed.line.id);
  };

  const undoBar = removed != null && (
    <UndoBar removed={removed} undoRef={setUndoButton} onUndo={() => void undo()} />
  );

  const dueNext =
    quotes == null ? (
      <QuotesNotLoaded
        title={t('quotes.dueNext')}
        busy={retryingQuotes}
        onRetry={() => void retryQuotes()}
      />
    ) : (
      <DueNext
        quotes={quotes}
        more={`${home}/due`}
        marked={homeMarked}
        {...(writes
          ? {
              onMark: (due: DuePayment) => setMarking({ quoteId: due.quoteId, paymentId: due.id }),
              onUndo: (payment: ScheduledPayment) => void undoPaid(payment),
            }
          : {})}
      />
    );
  const vendorsQuoted =
    quotes == null ? (
      <QuotesNotLoaded
        title={t('quotes.vendorsQuoted')}
        busy={retryingQuotes}
        onRetry={() => void retryQuotes()}
      />
    ) : (
      <VendorsQuoted
        quotes={quotes}
        vendorAt={vendorAt}
        onAdd={writes ? () => setQuoting({ form: 'add', quote: null }) : null}
      />
    );
  const whoIsPaying = <WhoIsPaying payers={payers} to={payersPath(event.id)} />;
  const ceilingBlock = budget != null && (
    <CeilingBlock
      budget={budget}
      washed={washed > 0}
      manages={manages}
      onChange={() => setCeilingOpen(true)}
    />
  );
  const quoteColumn = (
    <div className="ev-right">
      {quotesShown && dueNext}
      {ceilingBlock}
      {plan?.entitled === true && <AgainstPlanBlock plan={plan} to={againstPlanPath(event.id)} />}
      {whoIsPaying}
      {quotesShown && vendorsQuoted}
      <OtherEventsBlock
        eventId={event.id}
        saves={manages}
        calibrates={plan?.entitled === true}
        onSave={() => setSaving(true)}
      />
    </div>
  );

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-page bt">
        <div className="ev-wide bt-page" inert={covered}>
          {crumb}
          {view.kind === 'home' && (
            <div className="bt-title-row">
              <h1 ref={title} className="bt-title" tabIndex={-1}>
                {t('budget.title')}
              </h1>
              {budget != null && (
                <div className="bt-title-actions">
                  <TextAction label={t('budget.addCost')} before="plus" onClick={openAdd} />
                  {offersMargin && (margin != null || marginLock != null) && (
                    <TextAction
                      label={
                        onMarginFace || onLockedMarginFace
                          ? t('budget.margin.hide')
                          : t('budget.margin.see')
                      }
                      onClick={() => {
                        setMarginFace((now) => !now);
                        setOpened(null);
                        readMargin();
                      }}
                    />
                  )}
                  {budget.lines.length > 0 && canOn(event, 'budget.manage') && (
                    <Link className="desk-text" to={sharePath(event.id)}>
                      <ShareGlyph />
                      {t('shareLinks.open')}
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
          <div aria-live="polite" aria-atomic="true" className="visually-hidden">
            {heard}
          </div>
          {waiting && <Loading />}
          {failed && (
            <>
              <p className="desk-line is-ink">{t('budget.failed')}</p>
              <TextAction label={t('budget.tryAgain')} onClick={retry} />
            </>
          )}
          {!waiting && !failed && view.kind === 'due' && quotes != null && (
            <EverythingDue quotes={quotes} back={home} vendorAt={vendorAt} titleRef={title} />
          )}
          {!waiting && !failed && shownQuote != null && quotes != null && (
            <VendorPage
              eventId={event.id}
              quote={shownQuote}
              quotes={quotes}
              writes={writes}
              readOnly={readOnly}
              directory={
                can(session, 'vendors.read')
                  ? `/app/settings/vendors?vendor=${encodeURIComponent(shownQuote.vendor.id)}`
                  : null
              }
              event={event}
              back={home}
              titleRef={title}
              amending={amending}
              removing={removing}
              notRemoved={notRemoved}
              earlier={earlier}
              onEarlier={setEarlier}
              onQuote={(form) => setQuoting({ form, quote: shownQuote })}
              onAddPayment={() => setPaying(shownQuote)}
              onAmending={setAmending}
              onAmended={(words) => {
                void readQuotes().then(() => {
                  setAmending(null);
                  tell(words);
                });
              }}
              onRemoving={(id) => {
                setRemoving(id);
                setNotRemoved(false);
              }}
              onRemove={(payment) => void removePayment(payment)}
              viewerId={session.userId}
              marked={marked}
              deleted={deleted}
              onMarkPaid={(payment) => {
                setDeleted(null);
                setMarking({ quoteId: shownQuote.id, paymentId: payment.id });
              }}
              onUndo={(payment) => void undoPaid(payment)}
              onCancel={(payment) => {
                setDeleted(null);
                setCancelling(payment);
              }}
              onRestore={(payment) => void restorePayment(payment)}
              onAlreadyMade={() => {
                setDeleted(null);
                setMaking(true);
              }}
            />
          )}
          {view.kind === 'home' && budget != null && (
            <>
              {live != null && stale == null && <LiveLine words={live} />}
              {stale != null && <NotLive at={stale.at} onTry={stale.retry} />}
              {readOnly && <ReadOnlyLine />}
              {draft.pending.length > 0 && lent.draftActs != null && (
                <DraftBanner
                  count={draft.pending.length}
                  onAccept={lent.draftActs.accept}
                  onDiscard={lent.draftActs.discard}
                />
              )}
              {empty && undoBar}
              {empty ? (
                <>
                  <FirstCard
                    event={event}
                    budget={budget}
                    start={manages && sourcesFound}
                    onAdd={openAdd}
                  />
                  <div className="ev-columns">
                    <div className="ev-left">{whoIsPaying}</div>
                    <div className="ev-right">
                      {quotesShown && dueNext}
                      {ceilingBlock}
                      {quotesShown && vendorsQuoted}
                    </div>
                  </div>
                </>
              ) : onLockedMarginFace ? (
                <FeatureLock
                  title={t('budget.margin.margin')}
                  plan={marginLock}
                  feature={{ kind: 'margin', eventId: event.id }}
                />
              ) : onMarginFace ? (
                <MarginCard event={event} margin={margin} washed={washed > 0} />
              ) : (
                <SummaryCard
                  event={event}
                  budget={budget}
                  washed={washed > 0}
                  step={stale == null}
                  next={
                    writes && quotes != null ? (dueInOrder(quotes.due, locale)[0] ?? null) : null
                  }
                  quotes={quotes}
                  onMark={(due) => setMarking({ quoteId: due.quoteId, paymentId: due.id })}
                  onPrice={() => {
                    const unpriced = budget.lines.find((one) => lineState(one) === 'notPriced');
                    if (unpriced == null) return;
                    setOpened(unpriced.id);
                    setSaid(null);
                  }}
                />
              )}
              {!empty && onMarginFace && (
                <div className="ev-columns">
                  <div className="ev-left">
                    <MarginCosts
                      eventId={event.id}
                      margin={margin}
                      shownIds={
                        new Set(budget.lines.filter(listedOnMarginFace).map((one) => one.id))
                      }
                      onSaved={(next, removed) => {
                        setMargin(next);
                        void readOwn();
                        setHeard(t(removed ? 'budget.margin.priceRemoved' : 'budget.saved'));
                        setWashed((n) => n + 1);
                      }}
                    />
                  </div>
                  <div className="ev-right">
                    <MarkupBlock margin={margin} onOpen={setMarkupOpening} />
                    <AfterPaymentsBlock margin={margin} />
                  </div>
                </div>
              )}
              {!empty && !onMarginFace && (
                <div className="ev-columns">
                  <div className="ev-left">
                    <Costs
                      eventId={event.id}
                      canSetCost={canOn(event, 'menu.manage')}
                      budget={budget}
                      payers={payers}
                      draft={draft}
                      opened={opened}
                      lit={lit}
                      said={said}
                      bar={undoBar}
                      {...(manages ? { onSwitch: switchLine } : {})}
                      onOpen={(id) => {
                        setOpened((now) => (now === id ? null : id));
                        setSaid(null);
                      }}
                      onClose={(id) => {
                        setOpened(null);
                        setToRow(id);
                      }}
                      onSave={async (line, typed) => {
                        await api.changeBudgetLine(event.id, line.id, typed);
                        setRemoved(null);
                        setLive(null);
                        await readOwn();
                        setOpened(null);
                        setLit(line.id);
                        setSaid({ id: line.id, words: t('budget.saved'), ok: true });
                        setHeard(t('budget.saved'));
                        setWashed((n) => n + 1);
                        setToRow(line.id);
                      }}
                      onSaveFailed={(line) => {
                        const rate = rateWords(budgetWords(t), line, locale);
                        const words =
                          lineState(line) === 'notPriced' || rate == null
                            ? t('budget.notSavedPrice')
                            : t('budget.notSaved', { rate });
                        setOpened(null);
                        setLit(null);
                        setSaid({ id: line.id, words, ok: false });
                        setToRow(line.id);
                      }}
                      onRemove={async (line) => {
                        try {
                          await api.removeBudgetLine(event.id, line.id);
                        } catch {
                          setSaid({ id: line.id, words: t('budget.notRemoved'), ok: false });
                          return;
                        }
                        const words = removedWords(t, line, locale);
                        setOpened(null);
                        setSaid(null);
                        setLive(null);
                        undoRequested.current = true;
                        setRemoved({ line, words });
                        await readOwn();
                      }}
                    />
                  </div>
                  {quoteColumn}
                </div>
              )}
            </>
          )}
        </div>
        {quoting != null && quotes != null && budget != null && (
          <QuoteDialog
            eventId={event.id}
            form={quoting.form}
            quotes={quotes}
            current={quoting.quote}
            lines={budget.lines}
            readsVendors={can(session, 'vendors.read')}
            onClose={() => setQuoting(null)}
            onSaved={(words) => void afterQuote(words, quoting.form === 'revise')}
          />
        )}
        {paying != null && quotes != null && (
          <PaymentDialog
            eventId={event.id}
            event={event}
            quote={paying}
            quotes={quotes}
            onClose={() => setPaying(null)}
            onRaced={() => void readQuotes()}
            onSaved={(words) => {
              void readQuotes().then(() => {
                setPaying(null);
                tell(words);
              });
            }}
          />
        )}
        {markingAt != null && quotes != null && (
          <MarkPaidDialog
            eventId={event.id}
            eventName={event.name}
            quote={markingAt.quote}
            quotes={quotes}
            payment={markingAt.payment}
            onClose={() => {
              setMarking(null);
              void readQuotes();
            }}
            onSaved={(words) => {
              const id = markingAt.payment.id;
              void readQuotes().then(() => {
                setMarking(null);
                setAmending((now) => (now?.id === id ? null : now));
                setRemoving((now) => (now === id ? null : now));
                setMarked(id);
                setHeard(words);
                focusPayment(id);
              });
            }}
          />
        )}
        {cancelling != null && quotes != null && shownQuote != null && (
          <CancelDialog
            eventId={event.id}
            quote={shownQuote}
            quotes={quotes}
            payment={cancelling}
            onClose={() => setCancelling(null)}
            onSaved={() => {
              const id = cancelling.id;
              void readQuotes().then(() => {
                setCancelling(null);
                focusPayment(id);
              });
            }}
          />
        )}
        {making && quotes != null && shownQuote != null && (
          <MadeDialog
            eventId={event.id}
            quote={shownQuote}
            quotes={quotes}
            onClose={() => setMaking(false)}
            onSaved={({ paymentId, words }) => {
              void readQuotes().then(() => {
                setMaking(false);
                setMarked(paymentId);
                setHeard(words);
                focusPayment(paymentId);
              });
            }}
          />
        )}
        {told != null && <Toast key={told} words={told} onClose={() => setTold(null)} />}
        {adding && budget != null && (
          <AddCostDialog
            eventId={event.id}
            budget={budget}
            onDismiss={() => setAdding(false)}
            onMenuRefused={() => void readOwn()}
            {...(manages
              ? {
                  onSwitch: (line: BudgetLine) => {
                    setAdding(false);
                    setMarginFace(false);
                    void switchLine(line).then((refused) => {
                      if (refused == null) return;
                      setOpened(null);
                      setSaid({ id: line.id, words: refused, ok: false });
                      setToRow(line.id);
                    });
                  },
                }
              : {})}
            onAdded={async () => {
              const was = shown.current;
              const now = await readOwn();
              const added = now?.lines.find(
                (one) => was?.lines.every((old) => old.id !== one.id) ?? false,
              );
              setAdding(false);
              setRemoved(null);
              setWashed((n) => n + 1);
              setHeard(t('budget.saved'));
              if (added != null) {
                setLit(added.id);
                setSaid({ id: added.id, words: t('budget.saved'), ok: true });
                setToRow(added.id);
              }
            }}
          />
        )}
        {ceilingOpen && budget != null && (
          <CeilingDialog
            eventId={event.id}
            budget={budget}
            onDismiss={() => setCeilingOpen(false)}
            onSaved={(next) => {
              adopt(next);
              setCeilingOpen(false);
              setLive(null);
              setHeard(t('budget.ceiling.saved'));
              setTold(t('budget.ceiling.saved'));
              setWashed((n) => n + 1);
            }}
          />
        )}
        {saving && budget != null && (
          <SaveTemplateDialog
            eventId={event.id}
            costs={budget.lines.length}
            currency={budget.currency}
            onDismiss={() => setSaving(false)}
            onSaved={() => setSaving(false)}
          />
        )}
        {markupOpening != null && margin != null && (
          <MarkupDialog
            eventId={event.id}
            margin={margin}
            opening={markupOpening}
            onDismiss={() => setMarkupOpening(null)}
            onSaved={(next, removed) => {
              setMargin(next);
              setMarkupOpening(null);
              setHeard(t(removed ? 'budget.margin.dialog.removed' : 'budget.margin.dialog.saved'));
              setWashed((n) => n + 1);
            }}
          />
        )}
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

export function Loading({ words, card = true }: { words?: string; card?: boolean }) {
  const { t } = useTranslation();

  return (
    <div className="bt-loading" aria-busy="true">
      {card && <div className="bt-bone is-card" aria-hidden="true" />}
      <p className="desk-line" role="status">
        {words ?? t('budget.loading')}
      </p>
      {[0, 1, 2, 3].map((one) => (
        <div key={one} className="bt-bone-row" aria-hidden="true">
          <span className={`bt-bone is-line is-${one % 3}`} />
          <span className="bt-bone is-value" />
        </div>
      ))}
    </div>
  );
}

export function LiveLine({ words }: { words: string }) {
  return (
    <p className="bt-live" role="status">
      <span className="bt-live-dot" aria-hidden="true" />
      {words}
    </p>
  );
}

export function NotLive({ at, onTry }: { at: Date; onTry: () => void }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MS);

    return () => window.clearInterval(timer);
  }, []);

  const time = formatTimeOfDay(at, dateLocale());
  const minutes = Math.floor((now - at.getTime()) / MINUTE_MS);

  return (
    <div className="bt-strip" role="status">
      <span className="bt-strip-ring" aria-hidden="true" />
      <span className="bt-strip-words">
        {minutes < 1
          ? t('budget.notLiveNow', { time })
          : t('budget.notLive', { time, count: minutes })}
      </span>
      <TextAction label={t('budget.tryNow')} onClick={onTry} />
    </div>
  );
}

function SummaryCard({
  event,
  budget,
  washed,
  step,
  next,
  quotes,
  onMark,
  onPrice,
}: {
  event: OrganisationEvent;
  budget: EventBudget;
  washed: boolean;
  step: boolean;
  next: DuePayment | null;
  quotes: EventQuotes | null;
  onMark: (due: DuePayment) => void;
  onPrice: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = dateLocale();
  const figure = cardFigure(t, budget, locale);
  const state = budget.ceiling.whole?.state ?? 'not_compared';
  const compared = state === 'not_compared' ? null : state;

  return (
    <CoverCard event={event}>
      {(budget.notPriced > 0 || compared != null) && (
        <ul className={washed ? 'desk-glass-tags is-washed' : 'desk-glass-tags'}>
          {compared != null && (
            <li className="desk-glass">
              <CeilingRing state={compared} glass />
              {ceilingStateWord(budgetWords(t), compared)}
            </li>
          )}
          {budget.notPriced > 0 && (
            <li className="desk-glass">
              <span className="bt-dashed is-glass" aria-hidden="true" />
              {t('budget.notPricedCount', { count: budget.notPriced })}
            </li>
          )}
        </ul>
      )}
      <p className="bt-head">{t('budget.willCost')}</p>
      <p className={washed ? 'bt-figure is-washed' : 'bt-figure'}>{figure.figure}</p>
      {figure.lines.map((line) => (
        <OnCard key={line}>{line}</OnCard>
      ))}
      <Pairs pairs={perHeadPairs(t, budget, locale)} washed={washed} />
      {step && next != null && quotes != null ? (
        <div className="bt-card-foot bt-card-foot-stack">
          <p className="bt-card-strong">
            {t(`quotes.${cardDue(next, todayIn(quotes.timeZone))}`, {
              what: next.description.toLocaleLowerCase(i18n.language),
              vendor: next.vendor,
              amount: wholeMoney(next.amount, quotes.currency, locale),
              day: longDay(next.dueOn, locale),
            })}
          </p>
          <CardStep label={t('quotes.markPaid')} onClick={() => onMark(next)} />
        </div>
      ) : step && budget.notPriced > 0 ? (
        <div className="bt-card-foot bt-card-foot-stack">
          <p className="bt-card-strong">{t('budget.addPriceLine', { count: budget.notPriced })}</p>
          <CardStep label={t('budget.addPrice')} onClick={onPrice} />
        </div>
      ) : (
        step &&
        budget.ceiling.whole != null &&
        compared != null && (
          <p className="bt-card-strong">
            {ceilingSentence(budgetWords(t), budget.ceiling.whole, budget.currency, locale)}
          </p>
        )
      )}
    </CoverCard>
  );
}

function FirstCard({
  event,
  budget,
  start,
  onAdd,
}: {
  event: OrganisationEvent;
  budget: EventBudget;
  start: boolean;
  onAdd: () => void;
}) {
  const { t, i18n } = useTranslation();
  const heads = budget.perHead.confirmed.heads;
  const tables = budget.quantities.per_table;
  const days = budget.quantities.per_day.count;
  const facts = listFormat(i18n.language, { type: 'conjunction' }).format([
    heads === 0 ? t('budget.knowsNoHeads') : t('budget.knowsHeads', { count: heads }),
    tables.reason === 'no_seating_plan'
      ? t('budget.knowsNoPlan')
      : t('budget.knowsTables', { count: tables.count }),
    t('budget.knowsDays', { count: days }),
  ]);
  const sentence = facts.charAt(0).toLocaleUpperCase(i18n.language) + facts.slice(1);

  return (
    <CoverCard event={event}>
      <Says>{t('budget.noCosts')}</Says>
      <OnCard>{t('budget.knows', { facts: sentence })}</OnCard>
      <div className="bt-card-foot">
        <CardStep label={t('budget.addFirst')} onClick={onAdd} />
        {start && (
          <Link className="bt-card-link" to={startFromPath(event.id)}>
            {t('budgetTemplates.startFrom')}
          </Link>
        )}
      </div>
    </CoverCard>
  );
}

/** The asker's draft as Budget shows it beside the panel: pending lines not counted, and the tags its Accept and a stale refusal leave (sc-108). */
interface DraftShown {
  pending: readonly DraftLine[];
  byAssistant: ReadonlySet<string>;
  addedAfter: ReadonlyMap<string, string>;
}

function draftShownOf(
  card: ReturnType<typeof useAssistantShared>['budgetCard'],
  zone: string,
  locale: string,
): DraftShown {
  return {
    pending: card?.stale == null ? pendingOf(card) : [],
    byAssistant: new Set(
      card?.lines.flatMap((one) =>
        one.fate === 'accepted' && one.lineId != null ? [one.lineId] : [],
      ) ?? [],
    ),
    addedAfter: new Map(
      (card?.stale ?? []).map((one) => [one.lineId, addedAtWords(one.at, zone, locale)]),
    ),
  };
}

function Costs({
  eventId,
  canSetCost,
  budget,
  payers,
  draft,
  opened,
  lit,
  said,
  bar,
  onOpen,
  onClose,
  onSave,
  onSaveFailed,
  onRemove,
  onSwitch,
}: {
  eventId: string;
  canSetCost: boolean;
  budget: EventBudget;
  payers: EventPayers | null;
  draft: DraftShown;
  opened: string | null;
  lit: string | null;
  said: Said | null;
  bar: ReactNode;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
  onSave: (line: BudgetLine, typed: BudgetLineTyped) => Promise<void>;
  onSaveFailed: (line: BudgetLine) => void;
  onRemove: (line: BudgetLine) => Promise<void>;
  onSwitch?: (line: BudgetLine) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const locale = dateLocale();

  return (
    <section className="desk-block bt-block" aria-labelledby={id}>
      <Head title={<span id={id}>{t('budget.costs')}</span>} />
      {bar}
      {categoriesOf(VENDOR_CATEGORIES, [...budget.lines, ...draft.pending]).map((category) => (
        <div key={category} className="bt-cat">
          <div className="bt-category">
            <h3>{t(`vendors.categories.${category}`)}</h3>
            <CategoryCeiling budget={budget} category={category} />
          </div>
          <ul className="desk-rows bt-rows">
            {budget.lines
              .filter((one) => one.category === category)
              .map((one) => (
                <li key={one.id} data-line={one.id}>
                  {opened === one.id && one.erased ? (
                    <OpenedErased line={one} payers={payers} onClose={() => onClose(one.id)} />
                  ) : opened === one.id ? (
                    <OpenedCost
                      line={one}
                      budget={budget}
                      onCancel={() => onClose(one.id)}
                      onSave={onSave}
                      onSaveFailed={onSaveFailed}
                      onRemove={() => onRemove(one)}
                      {...(onSwitch != null && one.basis === 'per_head'
                        ? { onSwitch: () => onSwitch(one) }
                        : {})}
                    />
                  ) : one.basis === 'from_menu' ? (
                    <MenuCostLine
                      eventId={eventId}
                      line={one}
                      menu={budget.menu}
                      currency={budget.currency}
                      lit={lit === one.id}
                      canSet={canSetCost}
                      onOpen={() => onOpen(one.id)}
                    />
                  ) : one.basis === 'per_staff_hour' ? (
                    <StaffLine
                      name={one.label}
                      staff={budget.staff}
                      currency={budget.currency}
                      to={staffRatesPath(eventId)}
                      lit={lit === one.id}
                      onOpen={() => onOpen(one.id)}
                    />
                  ) : (
                    <button
                      type="button"
                      className={lit === one.id ? 'desk-row bt-row is-on' : 'desk-row bt-row'}
                      aria-label={spoken(t, one, locale)}
                      aria-expanded={false}
                      onClick={() => onOpen(one.id)}
                    >
                      <RowWords
                        title={one.label}
                        lines={[
                          rowLine(budgetWords(t), one, locale),
                          ...(draft.byAssistant.has(one.id)
                            ? [<DraftTag key="tag" kind="byAssistant" />]
                            : draft.addedAfter.has(one.id)
                              ? [
                                  <DraftTag
                                    key="tag"
                                    kind="addedAfter"
                                    time={draft.addedAfter.get(one.id) ?? ''}
                                  />,
                                ]
                              : []),
                        ]}
                      />
                      <CostEnd line={one} />
                      <Chevron />
                    </button>
                  )}
                  {said?.id === one.id && opened !== one.id && (
                    <p className={said.ok ? 'bt-said is-ok' : 'bt-said is-wrong'} role="status">
                      <Glyph name={said.ok ? 'tick' : 'clear'} size={15} weight={2.6} />
                      {said.words}
                    </p>
                  )}
                </li>
              ))}
            {draft.pending
              .filter((one) => one.category === category)
              .map((one) => (
                <li key={one.key} data-proposed={one.key}>
                  <PendingRow line={one} currency={budget.currency} />
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** sc-164563: under an opened Per head line's rate. Refused, it says why under itself and the line stays open. */
function SwitchAction({
  taken,
  onSwitch,
}: {
  taken: boolean;
  onSwitch: () => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const said = useId();

  const press = async () => {
    if (busy) return;
    if (taken) {
      setRefused(t('budgetMenu.switch.taken'));
      return;
    }
    setBusy(true);
    const words = await onSwitch();
    setBusy(false);
    setRefused(words);
  };

  return (
    <div className="bt-switch">
      <button
        type="button"
        className={busy ? 'desk-text is-off' : 'desk-text'}
        aria-disabled={busy}
        aria-describedby={refused == null ? undefined : said}
        onClick={() => void press()}
      >
        {t('budgetMenu.switch.action')}
      </button>
      {refused != null && (
        <p id={said} className="bt-switch-refused" role="alert">
          <Glyph name="clear" size={15} weight={2.6} />
          {refused}
        </p>
      )}
    </div>
  );
}

/** The bar a removal leaves, with Undo: at the top of Costs, or above No costs yet once the only cost has gone. Refused, it keeps its place with a cross and takes focus itself. */
function UndoBar({
  removed,
  undoRef,
  onUndo,
}: {
  removed: Removed;
  undoRef: RefCallback<HTMLButtonElement>;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  const bar = useRef<HTMLDivElement>(null);
  const refused = removed.gone === true;

  useEffect(() => {
    if (refused) bar.current?.focus();
  }, [refused]);

  return (
    <div ref={bar} className="bt-undo" role="status" tabIndex={refused ? -1 : undefined}>
      {refused && <Glyph name="clear" size={16} weight={2.6} />}
      <span className="bt-undo-words">{removed.words}</span>
      {!refused && (
        <button ref={undoRef} type="button" className="bt-undo-do" onClick={onUndo}>
          <Glyph name="undo" size={16} weight={2.4} />
          {t('budget.undo')}
        </button>
      )}
    </div>
  );
}

/** What a screen reader hears for a row: Rate, Quantity and Settled before each value. */
function spoken(t: TFunction, line: BudgetLine, locale: string): string {
  const state = lineState(line);
  const quantity =
    line.quantity.count === 0
      ? reasonWords(budgetWords(t), line.quantity.reason)
      : line.basis === 'fixed'
        ? t('budget.source.fixed')
        : `${numberFormat(locale).format(line.quantity.count)}, ${t(`budget.source.${line.quantity.source}`)}`;
  const settled =
    state === 'notPriced'
      ? t('budget.notPriced')
      : state === 'nothingYet' || line.cost == null
        ? t('budget.notCounted')
        : wholeMoney(line.cost.confirmed, line.currency, locale);
  const rate =
    state === 'notPriced' ? t('budget.addPrice') : rateWords(budgetWords(t), line, locale);

  return [
    line.label,
    rate == null ? null : `${t('budget.rate')}: ${rate}`,
    `${t('budget.quantity')}: ${quantity}`,
    `${t('budget.settled')}: ${settled}`,
  ]
    .filter((one) => one != null)
    .join('. ');
}

export function NotCounted() {
  const { t } = useTranslation();

  return (
    <span className="bt-mark-word">
      <span className="bt-open" aria-hidden="true" />
      {t('budget.notCounted')}
    </span>
  );
}

export function CostEnd({ line }: { line: BudgetLine }) {
  const { t } = useTranslation();
  const state = lineState(line);

  if (state === 'notPriced')
    return (
      <span className="bt-mark-word">
        <span className="bt-dashed" aria-hidden="true" />
        {t('budget.notPriced')}
      </span>
    );
  if (state === 'nothingYet' || line.cost == null) return <NotCounted />;

  return (
    <span className="bt-amount">
      {wholeMoney(line.cost.confirmed, line.currency, dateLocale())}
    </span>
  );
}

/** sc-206777: the Staff line once its pay was erased, read only: whose it was to pay, and nothing of how much. */
function OpenedErased({
  line,
  payers,
  onClose,
}: {
  line: BudgetLine;
  payers: EventPayers | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const close = useRef<HTMLButtonElement>(null);
  const names = erasedPayerNames(payers, line.id, dateLocale());

  useEffect(() => close.current?.focus(), []);

  return (
    <div className="bt-opened">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the key comes up from Close inside */}
      <div
        className="bt-opened-in"
        role="group"
        aria-label={line.label}
        onKeyDown={(key) => {
          if (key.key !== 'Escape') return;
          key.preventDefault();
          key.stopPropagation();
          onClose();
        }}
      >
        <p className="bt-opened-name">{line.label}</p>
        <p className="desk-note">{t('staffErased.line')}</p>
        {names !== '' && (
          <Rows>
            <li>
              <BudgetRow title={t('payers.whoPays')} lines={[names]} />
            </li>
          </Rows>
        )}
        <div className="bt-opened-actions">
          <button ref={close} type="button" className="desk-text" onClick={onClose}>
            {t('quotes.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

const UNIT_KEY: Partial<Record<CostBasis, string>> = {
  per_head: 'budget.unitWord.per_head',
  per_table: 'budget.unitWord.per_table',
  per_day: 'budget.unitWord.per_day',
};

function OpenedCost({
  line,
  budget,
  onCancel,
  onSave,
  onSaveFailed,
  onRemove,
  onSwitch,
}: {
  line: BudgetLine;
  budget: EventBudget;
  onCancel: () => void;
  onSave: (line: BudgetLine, typed: BudgetLineTyped) => Promise<void>;
  onSaveFailed: (line: BudgetLine) => void;
  onRemove: () => Promise<void>;
  onSwitch?: () => Promise<string | null>;
}) {
  const { t, i18n } = useTranslation();
  const language = moneyLanguage(i18n.language);
  const locale = dateLocale();
  const state = lineState(line);
  const price = linePrice(line);
  const fixed = line.basis === 'fixed';
  const staff = line.basis === 'per_staff_hour' || line.basis === 'from_menu';
  const [typed, setTyped] = useState(() =>
    state === 'notPriced' || price == null ? '' : typedAmount(price, language, line.currency),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const unit = UNIT_KEY[line.basis];

  useEffect(() => {
    if (staff) first.current?.focus();
    else field.current?.focus();
  }, [staff]);

  const keyed = useRef<(key: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyed.current = (key) => {
      if (key.key === 'Escape') {
        key.preventDefault();
        key.stopPropagation();
        onCancel();
      } else if (key.key === 'Enter' && key.target instanceof HTMLInputElement) {
        key.preventDefault();
        void save();
      }
    };
  });

  useEffect(() => {
    const node = box.current;
    if (node == null) return;
    const keys = (key: KeyboardEvent) => keyed.current(key);
    node.addEventListener('keydown', keys);

    return () => node.removeEventListener('keydown', keys);
  }, []);

  const check = (text: string): string | null => {
    const found = priceProblem(text, language, line.currency);

    return found == null ? null : priceProblemWords(t, found, fixed, language, line.currency);
  };

  async function save(): Promise<void> {
    if (busy || staff) return;
    const found = check(typed);
    setProblem(found);
    if (found != null) {
      field.current?.focus();
      return;
    }
    const sent = sentPrice(typed, language, line.currency) ?? '';
    setBusy(true);
    try {
      await onSave(line, {
        label: line.label,
        category: line.category,
        basis: line.basis,
        ...(fixed ? { amount: sent } : { rate: sent }),
        currency: line.currency,
        ...(line.note == null ? {} : { note: line.note }),
      });
    } catch (error) {
      setBusy(false);
      const refused = error instanceof ApiError ? error.fieldErrors() : {};
      const words = refused[fixed ? 'amount' : 'rate'] ?? refused.currency;
      if (words != null) {
        setProblem(words);
        field.current?.focus();
        return;
      }
      onSaveFailed(line);
    }
  }

  const typedPrice = staff ? null : sentPrice(typed, language, line.currency);
  const crossing = typedPrice == null ? null : rateCrossing(budget, line, typedPrice);
  const note =
    state === 'notPriced'
      ? t('budget.openedNote.notPriced')
      : line.basis === 'per_head' && line.quantity.count > 0
        ? t('budget.openedNote.per_head', {
            quantity: numberFormat(locale).format(line.quantity.count),
            ifAll: numberFormat(locale).format(budget.perHead.potential.heads),
          })
        : fixed
          ? t('budget.openedNote.fixed')
          : line.basis === 'from_menu'
            ? t('budgetMenu.opened')
            : staff
              ? t('budgetTemplates.fallback.staff_time')
              : rowLine(budgetWords(t), line, locale);

  return (
    <div className="bt-opened">
      <div className="bt-opened-in" ref={box} role="group" aria-label={line.label}>
        <p className="bt-opened-name">{line.label}</p>
        {!staff && (
          <MoneyField
            label={
              fixed || state === 'notPriced'
                ? t('budget.amountFor', { name: line.label })
                : t('budget.rateFor', { name: line.label })
            }
            value={typed}
            sign={currencySign(line.currency, locale)}
            {...(fixed || state === 'notPriced' || unit == null ? {} : { unit: t(unit) })}
            error={problem}
            inputRef={field}
            onChange={(value) => {
              setTyped(value);
              if (problem != null) setProblem(check(value));
            }}
          />
        )}
        {crossing != null && typedPrice != null && problem == null && (
          <RateWarning crossing={crossing} rate={typedPrice} currency={line.currency} />
        )}
        <p className="desk-note">{note}</p>
        {onSwitch != null && (
          <SwitchAction
            taken={budget.lines.some((one) => one.basis === 'from_menu')}
            onSwitch={onSwitch}
          />
        )}
        <div className="bt-opened-actions">
          <button ref={first} type="button" className="desk-text" onClick={onCancel}>
            {t('budget.cancel')}
          </button>
          {!staff && (
            <button
              type="button"
              className={busy ? 'desk-text is-off' : 'desk-text'}
              aria-disabled={busy}
              onClick={() => void save()}
            >
              {busy ? t('budget.saving') : t('budget.save')}
            </button>
          )}
          <TextAction label={t('budget.remove')} red={!staff} onClick={() => void onRemove()} />
        </div>
      </div>
    </div>
  );
}

type FormField = 'what' | 'category' | 'note' | 'basis' | 'rate';

const SERVER_FIELD: Record<string, FormField> = {
  label: 'what',
  category: 'category',
  note: 'note',
  basis: 'basis',
  rate: 'rate',
  amount: 'rate',
  currency: 'rate',
};

/** Add a cost (sc-85, decided 6 Nov): the basis before the rate, each basis with what it counts today, so nobody types a quantity. */
function AddCostDialog({
  eventId,
  budget,
  onDismiss,
  onAdded,
  onMenuRefused,
  onSwitch,
}: {
  eventId: string;
  budget: EventBudget;
  onDismiss: () => void;
  onAdded: () => Promise<void>;
  onMenuRefused: () => void;
  onSwitch?: (line: BudgetLine) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = moneyLanguage(i18n.language);
  const locale = dateLocale();
  const currency = budget.currency;
  const [what, setWhat] = useState('');
  const [category, setCategory] = useState<VendorCategory | ''>('');
  const [note, setNote] = useState('');
  const [pickedBasis, setPickedBasis] = useState<CostBasis | null>(null);
  const [rate, setRate] = useState('');
  const [tried, setTried] = useState(false);
  const [server, setServer] = useState<Partial<Record<FormField, string>>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const whatRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const basisRef = useRef<HTMLInputElement>(null);
  const rateRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const taken = budget.lines.some((one) => one.basis === 'per_staff_hour');
  const bases = COST_BASES.filter(
    (one) => one !== 'per_staff_hour' || budget.staffingErased !== true,
  );
  const menuLine = budget.lines.find((one) => one.basis === 'from_menu') ?? null;
  const basis = pickedBasis === 'from_menu' && menuLine != null ? null : pickedBasis;
  const hint = perHeadHint(t, budget.lines, locale);
  const named = perHeadNamed(budget.lines);
  const onlyNamed = named.length === 1 ? (named[0] ?? null) : null;
  const fixed = basis === 'fixed';
  const priced = basis != null && basis !== 'per_staff_hour' && basis !== 'from_menu';
  const rateFound = priced ? priceProblem(rate, language, currency) : null;
  const problems: Record<FormField, string | null> = {
    what:
      what.trim() === ''
        ? t('budget.form.whatBlank')
        : characters(what) > WHAT_MAX
          ? t('budget.form.whatLong', { max: WHAT_MAX })
          : null,
    category: category === '' ? t('budget.form.categoryBlank') : null,
    note: characters(note) > NOTE_MAX ? t('budget.form.noteLong', { max: NOTE_MAX }) : null,
    basis: basis == null ? t('budget.form.basisBlank') : null,
    rate: rateFound == null ? null : priceProblemWords(t, rateFound, fixed, language, currency),
  };
  const shown: Record<FormField, string | null> = {
    what: (tried ? problems.what : null) ?? server.what ?? null,
    category: (tried ? problems.category : null) ?? server.category ?? null,
    note: (tried ? problems.note : null) ?? server.note ?? null,
    basis: (tried ? problems.basis : null) ?? server.basis ?? null,
    rate: (tried ? problems.rate : null) ?? server.rate ?? null,
  };
  const count = Object.values(tried ? problems : {}).filter((one) => one != null).length;
  const order: readonly [FormField, RefObject<HTMLElement | null>][] = [
    ['what', whatRef],
    ['category', categoryRef],
    ['note', noteRef],
    ['basis', basisRef],
    ['rate', rateRef],
  ];

  async function add(): Promise<void> {
    if (busy) return;
    setTried(true);
    setServer({});
    setFailed(false);
    const firstWrong = order.find(([key]) => problems[key] != null);
    if (firstWrong != null) {
      firstWrong[1].current?.focus();
      return;
    }
    const price = priced ? (sentPrice(rate, language, currency) ?? '') : null;
    setBusy(true);
    try {
      await api.addBudgetLine(eventId, {
        label: what.trim(),
        category,
        basis: basis ?? '',
        ...(price == null ? {} : fixed ? { amount: price, currency } : { rate: price, currency }),
        ...(note.trim() === '' ? {} : { note: note.trim() }),
      });
    } catch (error) {
      setBusy(false);
      const refused = error instanceof ApiError ? error.fieldErrors() : {};
      const marked: Partial<Record<FormField, string>> = {};
      for (const [path, words] of Object.entries(refused)) {
        const key = SERVER_FIELD[path];
        if (key != null) marked[key] ??= words;
      }
      if (Object.keys(marked).length === 0) {
        setFailed(true);
        return;
      }
      if (basis === 'from_menu' && marked.basis != null) {
        setPickedBasis((picked) => (picked === 'from_menu' ? null : picked));
        onMenuRefused();
      }
      setTried(false);
      setServer(marked);
      order.find(([key]) => marked[key] != null)?.[1].current?.focus();
      return;
    }
    await onAdded();
  }

  return (
    <Dialog
      title={t('budget.form.title')}
      verb={busy ? t('budget.form.adding') : t('budget.form.add')}
      locked={busy}
      first={whatRef}
      onDismiss={onDismiss}
      onConfirm={() => void add()}
    >
      <span className="bt-width" hidden />
      {count > 0 && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('budget.form.fieldsWrong', { count })}
        </p>
      )}
      {failed && (
        <div className="bt-alert" role="alert">
          <Glyph name="alert" size={16} weight={2.3} />
          <p>{t('budget.form.failed')}</p>
        </div>
      )}
      <div className="bt-two">
        <div className="bt-two-left">
          <Field
            label={t('budget.form.what')}
            value={what}
            onChange={setWhat}
            error={shown.what}
            inputRef={whatRef}
          />
          <div className="desk-field">
            <label htmlFor={`${id}-cat`} className="desk-label">
              {t('budget.form.category')}
            </label>
            <div className={shown.category == null ? 'desk-box' : 'desk-box is-wrong'}>
              <select
                ref={categoryRef}
                id={`${id}-cat`}
                className="bt-select"
                value={category}
                aria-invalid={shown.category != null}
                aria-describedby={shown.category == null ? undefined : `${id}-cat-error`}
                onChange={(change) => setCategory(change.target.value as VendorCategory)}
              >
                <option value="">{t('budget.form.chooseCategory')}</option>
                {VENDOR_CATEGORIES.map((one) => (
                  <option key={one} value={one}>
                    {t(`vendors.categories.${one}`)}
                  </option>
                ))}
              </select>
            </div>
            {shown.category != null && (
              <p id={`${id}-cat-error`} className="desk-error">
                <Glyph name="alert" size={15} weight={2.2} />
                {shown.category}
              </p>
            )}
          </div>
          <Field
            label={t('budget.form.note')}
            value={note}
            onChange={setNote}
            error={shown.note}
            inputRef={noteRef}
          />
        </div>
        <fieldset
          className="bt-two-right bt-bases"
          aria-describedby={shown.basis == null ? undefined : `${id}-basis-error`}
        >
          <legend className="desk-label">{t('budget.form.basis')}</legend>
          <ul className="desk-rows">
            {bases.map((one, index) => {
              const menu = one === 'from_menu';
              const off = menu ? menuLine != null : taken && one === 'per_staff_hour';
              const said = menu
                ? menuLine != null
                  ? t('budgetMenu.taken', { name: menuLine.label })
                  : t('budgetMenu.picksIn', {
                      answered: numberFormat(locale).format(budget.menu.answered),
                      room: numberFormat(locale).format(budget.menu.room),
                    })
                : off
                  ? t('budget.form.staffTaken')
                  : basisLine(t, budget, one, locale);

              return (
                <li key={one}>
                  <label className={basis === one ? 'desk-row is-picked' : 'desk-row'}>
                    <input
                      ref={index === 0 ? basisRef : undefined}
                      type="radio"
                      className="desk-radio"
                      name={`${id}-basis`}
                      checked={basis === one}
                      disabled={off}
                      onChange={() => {
                        setPickedBasis(one);
                        setServer(({ basis: _basis, rate: _rate, ...rest }) => rest);
                        if (menu && category === '') setCategory('catering');
                      }}
                    />
                    <RowWords
                      title={t(`budget.basis.${one}`)}
                      tag={
                        menu && off ? (
                          <span className="bt-tag">
                            <Glyph name="tick" size={13} weight={2.6} />
                            {t('budgetMenu.onBudget')}
                          </span>
                        ) : undefined
                      }
                      lines={[said]}
                    />
                    {menu && !off && (
                      <span className="bt-amount">
                        {minorMoney(budget.menu.confirmed, currency, locale)}
                      </span>
                    )}
                  </label>
                  {menu && !off && hint != null && (
                    <p className="mcl-left-out mcl-hint">
                      <Glyph name="alert" size={16} weight={2.3} />
                      <span>{hint}</span>
                    </p>
                  )}
                  {menu && !off && onlyNamed != null && onSwitch != null && (
                    <div className="bt-switch bt-switch-add">
                      <button
                        type="button"
                        className="desk-text"
                        onClick={() => onSwitch(onlyNamed)}
                      >
                        {t('budgetMenu.switch.action')}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {shown.basis != null && (
            <p
              id={`${id}-basis-error`}
              className="desk-error"
              {...(server.basis == null ? {} : { role: 'alert' })}
            >
              <Glyph name="alert" size={15} weight={2.2} />
              {shown.basis}
            </p>
          )}
          {(basis === 'per_staff_hour' || taken) && budget.staffingErased !== true && (
            <div className="bt-staff-note">
              <p className="desk-note">{t('staffRates.staffNote')}</p>
              <Link className="desk-text" to={staffRatesPath(eventId)}>
                {t('staffRates.openStaffRates')}
                <Glyph name="chevron" size={16} weight={2.4} />
              </Link>
            </div>
          )}
          {basis === 'from_menu' && (
            <div className="bt-staff-note">
              <p className="desk-note">{t('budgetMenu.picked')}</p>
              <Link className="desk-text" to={menuPath(eventId)}>
                {t('budgetMenu.openMenu')}
                <Glyph name="chevron" size={16} weight={2.4} />
              </Link>
            </div>
          )}
          {priced && (
            <MoneyField
              label={fixed ? t('budget.form.amount') : t('budget.form.rate')}
              value={rate}
              sign={currencySign(currency, locale)}
              {...(UNIT_KEY[basis] == null ? {} : { unit: t(UNIT_KEY[basis]) })}
              error={shown.rate}
              inputRef={rateRef}
              onChange={setRate}
            />
          )}
        </fieldset>
      </div>
    </Dialog>
  );
}

/** Budget-A-Share's share stroke, beside its word, so hidden. */
function ShareGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
