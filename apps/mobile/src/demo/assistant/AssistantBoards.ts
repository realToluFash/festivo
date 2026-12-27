import type { AssistantState } from './assistantModel.ts';
import type { DraftState } from './draftMessageModel.ts';
import type { OverviewState } from './overviewAsk.ts';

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
  at(
    'closedFr',
    'Invités · closed, in French',
    'Aperçu, Invités, Assistant and the tab bar in French; Assistant whole on its own row where the top is short',
  ),
  at(
    'closedOverview',
    'Guests · closed, ‹ Overview',
    'A phone’s ‹ as the product has it today: Overview at full size, opening the event’s Overview',
  ),
  at(
    'closedOverviewFr',
    'Invités · closed, ‹ Aperçu',
    'The same in French: Aperçu at full size, else Retour, opening Aperçu',
  ),
  at('empty', 'Empty', 'The AI line, Explains only, the input, Ask disabled'),
  at('answered', 'Answered', 'Looked at: 14 guests with no reply · invitation dates'),
  at('nothing', 'Answered, looked at nothing', 'Looked at: nothing from this event'),
  at('guests', 'A guest, and one you can’t see', 'Dr Kofi Asante, and a guest you can’t see'),
  at('plain', 'Plain text only', 'An outside link, an image and HTML, each shown as words'),
  at('working', 'Working', 'Working… from the third second, Stop in Ask’s place'),
  at('writing', 'Writing', 'The answer appearing as it is written, with Stop'),
  at('stopped', 'Stopped', 'The text so far kept, marked Stopped, no Looked at'),
  at('stoppedEarly', 'Stopped before any text', 'The question kept, marked Stopped'),
  at('cutOff', 'Cut off', 'The text so far, The answer was cut off., Try again'),
  at('cutOffOffline', 'Cut off, offline', 'Try again held until the connection is back'),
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
  at(
    'titleGuests',
    'Guests · title row, on its side',
    'Guests whole; Export, the + and Assistant go under it where the row is short, the bell stays',
  ),
  at(
    'titleGuestsPt',
    'Convidados · title row, on its side',
    'Convidados whole; Exportar, the + and Assistente under it, the bell at the row’s end',
  ),
  at(
    'titleMessages',
    'Messages · title row, on its side',
    'Messages whole; + New goes round first, then the + and Assistant under it',
  ),
  at(
    'titleMessagesPt',
    'Mensagens · title row, on its side',
    'Mensagens whole; the + and Assistente under it, the bell at the row’s end',
  ),
  at(
    'titleMessagesLinked',
    'Messages · Now working in, on its side',
    'Opened from its link: the bell alone beside the notice, the + and Assistant under Messages',
  ),
  at(
    'titleSeating',
    'Seating · title row, assistant open',
    'Seating whole; who is on the plan, the save line and Assistant under it, the bell stays',
  ),
  at(
    'titleBudget',
    'Budget · title row, assistant open',
    'Budget whole; in English at the default text size, Live, Assistant and the bell stay beside the title on one line, on the 11-inch iPad and the mini alike',
  ),
  at(
    'promptFr',
    'Input · the French prompt',
    'Empty, the field grows to show its whole prompt; typed text stays at two lines at the largest text and scrolls inside',
  ),
  at(
    'knowsLongWord',
    'Header · a word longer than the line',
    'Knows line wraps between words; the one word wider than the whole line breaks at its end, nothing cut or ellipsised',
  ),
];

const drafted = (state: DraftState, title: string, what: string): AssistantBoard => ({
  title,
  what,
  href: `/demo/assistant?draft=${state}`,
});

/** sc-3994 over Messages, and Overview's three chips: the sheet on a phone and upright, the panel beside on a tablet on its side. */
export const DRAFT_BOARDS: readonly AssistantBoard[] = [
  drafted('chipsReminder', 'Reminder chip', 'Before the first day: 12 of 100 included drafts left'),
  drafted(
    'chipsReminderCredits',
    'Reminder chip · credits',
    'A draft costs 13 credits · 240 credits left',
  ),
  drafted('chipsThanks', 'Thank-you chip', 'From the last day on'),
  drafted('chipsThanksCredits', 'Thank-you chip · credits', 'A draft costs 13 credits'),
  drafted('questionsOnly', 'Questions only', 'Drafting off: no chips, Ask an owner'),
  drafted('explainsOnly', 'Explains only', 'Without messages.manage: no chips'),
  drafted('working', 'Working', 'The reminder asked, Working…'),
  drafted('card', 'The draft', 'Hasn’t replied with its count, Insert’s chips'),
  drafted('leftOutIncomplete', 'Left out · incomplete', 'A placeholder Insert does not offer'),
  drafted('leftOutOutOfReach', 'Left out · out of reach', 'A group that is not this event’s'),
  drafted('discarded', 'Discarded', 'Discarded. Nothing was sent.'),
  drafted('used', 'Used in Messages', 'New message filled, nothing sent'),
  drafted('beside', 'Beside your words', 'Use this draft and Keep mine'),
  drafted('undo', 'Undo', 'After Use this draft'),
  drafted('kept', 'Kept yours', 'New message as it was'),
  drafted('overview', 'Overview', 'sc-3992’s two chips first, the reminder third'),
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

const onOverview = (state: OverviewState, title: string, what: string): AssistantBoard => ({
  title,
  what,
  href: `/demo/assistant?overview=${state}`,
});

/** sc-147479: sc-3992's two questions on the app's Overview, the sheet on a phone and upright, the panel beside on a tablet on its side. Tap a chip to ask it again after Start again. */
export const OVERVIEW_BOARDS: readonly AssistantBoard[] = [
  onOverview(
    'explainsOnly',
    'Empty · without messages.manage',
    'The two question chips, the Explains only line, no drafting chip',
  ),
  onOverview(
    'questionsOnly',
    'Questions only · billing.manage',
    'Both question chips, no drafting chip or cost line, Credits cannot be added in the app.',
  ),
  onOverview(
    'questionsOnlyAsk',
    'Questions only · anyone else',
    'Both question chips, no drafting chip, Ask an owner',
  ),
  onOverview('offline', 'Offline', 'The three chips disabled, as Ask is'),
  onOverview(
    'summary',
    'Summarise where we stand · Owner',
    'Six lines, each with its action, six in Looked at',
  ),
  onOverview(
    'noBudget',
    'Summarise · without budget.read',
    'Budget: not shown with your access, no action, five in Looked at',
  ),
  onOverview('late', 'What’s late? · two overdue', 'Seating → and All dates →'),
  onOverview('nothingLate', 'What’s late? · nothing late', 'Next up, with All dates →'),
  onOverview('paused', 'A paused event', 'The Paused line first, with no action'),
];
