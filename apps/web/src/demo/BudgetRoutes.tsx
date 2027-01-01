import { useSearchParams } from 'react-router';

import { NotAvailablePage } from './BudgetHome.tsx';
import { viewerOf } from './budgetSample.ts';
import { DECIDE_STATES } from './decide.ts';
import { DecidePage } from './Decide.tsx';
import { type SampleEvent } from './events.ts';
import { LongAmountsPage } from './LongAmounts.tsx';
import { LONG_STATES } from './longAmounts.ts';
import { PAYERS_ERASED_STATES, PAYERS_STATES } from './payers.ts';
import { PayersErasedPage } from './PayersErased.tsx';
import { PayersPage } from './Payers.tsx';
import { PLANNING_STATES, PLAN_STATES } from './plan.ts';
import { PlanPage } from './Plan.tsx';
import { PlanningPage } from './Planning.tsx';
import { BudgetArea } from './Quotes.tsx';
import { SHARE_STATES } from './share.ts';
import { SharePage } from './Share.tsx';
import { STAFF_RATES_STATES } from './staffRates.ts';
import { StaffRatesPage } from './StaffRates.tsx';
import { TEMPLATE_LIST_STATES } from './templateList.ts';
import { TemplateListPage } from './TemplateList.tsx';
import { TEMPLATES_STATES } from './templates.ts';
import { TemplatesPage } from './Templates.tsx';

/** An event's Budget at `?area=budget`: each `?state=` opens the page its board draws it on. */
export function BudgetEntry({ event }: { event: SampleEvent }) {
  const [params] = useSearchParams();
  const state = params.get('state') ?? '';
  const key = params.toString();

  if (DECIDE_STATES.includes(state)) return <DecidePage key={key} event={event} state={state} />;
  if (state === 'not_found' || !viewerOf(params.get('as')).seesBudget)
    return <NotAvailablePage key={key} event={event} />;

  if (LONG_STATES.includes(state)) return <LongAmountsPage key={key} event={event} state={state} />;
  if (PAYERS_STATES.includes(state)) return <PayersPage key={key} event={event} state={state} />;
  if (PAYERS_ERASED_STATES.includes(state))
    return <PayersErasedPage key={key} event={event} state={state} />;
  if (SHARE_STATES.includes(state)) return <SharePage key={key} event={event} state={state} />;
  if (PLAN_STATES.includes(state)) return <PlanPage key={key} event={event} state={state} />;
  if (PLANNING_STATES.includes(state))
    return <PlanningPage key={key} event={event} state={state} />;
  if (STAFF_RATES_STATES.includes(state))
    return <StaffRatesPage key={key} event={event} state={state} />;
  if (TEMPLATE_LIST_STATES.includes(state))
    return <TemplateListPage key={key} event={event} state={state} />;
  if (TEMPLATES_STATES.includes(state))
    return <TemplatesPage key={key} event={event} state={state} />;
  return <BudgetArea event={event} />;
}
