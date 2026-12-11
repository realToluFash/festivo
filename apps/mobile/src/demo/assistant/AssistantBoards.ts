import type { AssistantState } from './assistantModel.ts';
import type { DraftState } from './draftMessageModel.ts';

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
