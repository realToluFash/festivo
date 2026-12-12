import type { AssistantState } from './assistantModel.ts';

export interface AssistantBoard {
  title: string;
  what: string;
  href: string;
}

const at = (state: AssistantState, title: string, what: string): AssistantBoard => ({
  title,
  what,
  href: `/demo/assistant?state=${state}`,
});

/** Over Guests, the sheet on a phone and upright, the panel beside the area on a tablet on its side; Questions only and Off are for the flows. */
export const ASSISTANT_BOARDS: readonly AssistantBoard[] = [
  at('closed', 'Guests · closed', 'The Assistant button in the header'),
  at('empty', 'Empty', 'The AI line, Explains only, the input, Ask disabled'),
  at('answered', 'Answered', 'Looked at: 14 guests with no reply · invitation dates'),
  at('nothing', 'Answered, looked at nothing', 'Looked at: nothing from this event'),
  at('guests', 'A guest, and one you can’t see', 'Dr Kofi Asante, and a guest you can’t see'),
  at('plain', 'Plain text only', 'An outside link, an image and HTML, each shown as words'),
  at('working', 'Working', 'Working… from the third second'),
  at('busy', 'Busy', 'The question kept, Try again'),
  at('busy429', 'Busy after a 429', 'Try again held until Retry-After, no countdown'),
  at('refused', 'Refused', 'The question back in the input, no Try again'),
  at('failed', 'Could not answer', 'The question kept, Try again at once'),
  at('unavailable', 'Unavailable', 'The button disabled, with its line'),
  at('offline', 'Offline', 'Ask disabled, the question kept'),
  at('full', 'Full', '200 messages: Start again in place of the input'),
  at('questionsOnly', 'Questions only · billing.manage', 'Credits cannot be added in the app.'),
  at('questionsOnlyAsk', 'Questions only · anyone else', 'Ask an owner'),
  at('questionsOnlyAsked', 'Questions only · asked', 'The owner has been sent the link'),
  at('off', 'Off', 'No Assistant button in any area'),
];

/** sc-108 in the app: no drafting (sc-93), and a cost question answered by sc-86's what-if, over Budget. */
export const BUDGET_ASSISTANT_BOARDS: readonly AssistantBoard[] = [
  at('budget', 'Budget · ready', 'The two cost chips over the input, no Draft chip, no price'),
  at(
    'onComputer',
    'A draft asked for (on_computer)',
    'Budgets are drafted on the web, nothing charged',
  ),
  at('costAnswered', '20 more guests', '+£1,800 · If all come, Asked as, What it used'),
  at('costDays', 'One more day', '+£2,100 · Settled and if all come'),
  at('costNoChange', 'One more day, nothing per day', 'No change'),
  at('costNotKnown', 'A cost with no price', 'At least +£1,360, full cost not known'),
  at('costUnmatched', 'A change it cannot cost', 'No figure, nothing charged'),
  at('costRefused', 'A change sc-86 refuses (422)', 'I could not cost that change, with the limit'),
  at('costWorking', 'Working', 'Working… from the third second'),
  at('costNoRead', 'No budget.read, asked in Guests', 'I cannot see this event’s budget'),
];
