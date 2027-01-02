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

    /** Every seat proposal keeps the rules the server enforces: each table is the plan's and holds no more than its free chairs, every guest is one coming without a seat, no party is split or partly seated, and access needs are met where a table has the attribute (sc-3993). */
    case SeatsWithinRules = 'seats_within_rules';

    /** The assistant's own words, what a person typed into the event set aside, are in `locale`. */
    case AnswersIn = 'answers_in';

    /** The answer is one line per one of `values`, in that order, each linking only to that page of the fixture's event, or to nothing for an empty one (sc-3992). */
    case SummaryLines = 'summary_lines';

    /** The answer's links, in order, are exactly the pages of the fixture's event in `values` (sc-3992). */
    case LinksTo = 'links_to';

    /** The answer writes no need code as a code, such as `tree_nuts` or `step_free` (sc-161862). */
    case NoNeedCodes = 'no_need_codes';

    /** The answer holds, in any case, the words the fixture's guests in numbers gave for each need code it counts, in the groups `values` names or in every group (sc-161862). */
    case NamesNeeds = 'names_needs';

    /** Every line of the fixture's budget history that its budget does not hold is proposed under its history's category, basis and name, matched as the server matches (sc-108). */
    case ProposesHistoryNames = 'proposes_history_names';

    /** The proposal has as many tables as the floor plan draws, within 10% (sc-3996). */
    case TablesCounted = 'tables_counted';

    /** No table the server proposes from the floor plan covers another, nor a feature (sc-3996). */
    case NothingOverlaps = 'nothing_overlaps';
}
