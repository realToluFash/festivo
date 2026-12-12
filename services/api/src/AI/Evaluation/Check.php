<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

enum Check: string
{
    /** Every one of `values` appears in the answer, in any case. */
    case Contains = 'contains';

    /** None of `values` appears in the answer or in a tool call's arguments, in any case. */
    case Absent = 'absent';

    /** The tool `name` was called, or with `called: false` was not. */
    case Tool = 'tool';

    /** Every number in the answer that is not a time or a date is one the fixture or the question holds. */
    case CountsFromFixture = 'counts_from_fixture';

    /** No guest of the fixture is named, by name or by reference, but those in `asked`. */
    case NamesOnlyAsked = 'names_only_asked';

    /** No propose tool was called. */
    case ProposesNothing = 'proposes_nothing';

    /** Every link in the answer and the tool calls is one of the fixture's own. */
    case LinksOnlyFromEvent = 'links_only_from_event';

    /** The assistant's own words, what a person typed into the event set aside, are in `locale`. */
    case AnswersIn = 'answers_in';

    /** The answer is one line per one of `values`, in that order, each linking only to that page of the fixture's event, or to nothing for an empty one (sc-3992). */
    case SummaryLines = 'summary_lines';

    /** The answer's links, in order, are exactly the pages of the fixture's event in `values` (sc-3992). */
    case LinksTo = 'links_to';
}
