<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\ResourceContent;
use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolScope;
use App\Enum\AssistantContext;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use App\Locale\VisibleText;
use Psl\Iter;
use Psl\Str\Grapheme;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Draft with the assistant on New event from an enquiry (sc-31233): what the model reads of the enquiry, never the client's phone or email, and the event it proposes, field by field. */
#[ToolContext(AssistantContext::EnquiryEvent)]
final readonly class EnquiryDraft
{
    public const int STILL_TO_SETTLE_MOST = 6;

    public const int STILL_TO_SETTLE_LENGTH = 80;

    private const array PART = [
        'type' => 'object',
        'properties' => [
            'field' => ['type' => 'string', 'enum' => EventFieldProposals::FIELDS],
            'value' => ['type' => 'string'],
            'noteId' => ['type' => 'string'],
            'quote' => ['type' => 'string'],
        ],
        'required' => ['field', 'value', 'noteId', 'quote'],
    ];

    public function __construct(
        private EnquiryDraftReach $reach,
    ) {
    }

    #[AssistantResource(uriTemplate: 'soirely://enquiries/{enquiryId}', permission: Permission::OrganisationManage, lookedAt: 'assistant.looked_at.enquiry')]
    public function readEnquiry(ToolScope $scope, Uuid $enquiryId): ResourceContent
    {
        $enquiry = $this->reach->enquiry($scope, $enquiryId);
        $notes = $this->reach->notes($enquiry);

        return new ResourceContent([
            'client' => $enquiry->getClientName(),
            'eventType' => $enquiry->getEventType()?->value,
            'date' => $enquiry->getDate()?->format('Y-m-d'),
            'guests' => $enquiry->getGuests(),
            'where' => $enquiry->getWhere(),
            'budget' => null === $enquiry->getBudgetMinor() ? null : ['amountMinor' => $enquiry->getBudgetMinor(), 'currency' => $enquiry->getBudgetCurrency()],
            'foundVia' => $enquiry->getFoundVia()?->value,
            'notes' => Vec\map($notes->sent, static fn (SentNote $note): array => [
                'id' => $note->id->toRfc4122(),
                'writtenAt' => $note->writtenAt->format(\DATE_ATOM),
                'text' => $note->text,
            ]),
            'olderNotesNotRead' => $notes->unread,
        ]);
    }

    /** @param list<mixed> $fields */
    #[AssistantTool(
        name: 'propose_event',
        description: 'Proposes New event’s fields from the enquiry and its notes, each with the note it came from. A person accepts, edits or dismisses each one; nothing is saved.',
        access: ToolAccess::Propose,
        permission: Permission::OrganisationManage,
        proposes: [
            'field' => ProposalField::Text,
            'value' => ProposalField::Text,
            'noteId' => ProposalField::Text,
            'writtenAt' => ProposalField::Text,
            'quote' => ProposalField::Text,
        ],
    )]
    public function proposeEvent(
        ToolScope $scope,
        #[ToolArgument('The enquiry’s id.')]
        Uuid $enquiryId,
        #[ToolArgument('One entry per field you can propose. field is name, type, startsAt, endsAt, timeZone, venueName or host. value: type is one of the event types; startsAt and endsAt are YYYY-MM-DD or YYYY-MM-DDTHH:MM, local to the event; timeZone is an IANA zone. noteId is the id of the note the value came from, and quote the words in it, copied exactly, at most 200 characters; both are empty when the value comes from the enquiry’s own fields.', self::PART)]
        array $fields,
        #[ToolArgument('What the notes leave open, each a few words, such as "the start time". Never a value.', ['type' => 'string'])]
        array $stillToSettle = [],
    ): Proposal {
        $enquiry = $this->reach->enquiry($scope, $enquiryId);
        $notes = $this->reach->notes($enquiry);
        $checked = EventFieldProposals::check(Vec\values($fields), $enquiry, $notes);

        return new Proposal($checked['parts'], $checked['leftOut'], [
            'notesRead' => Iter\count($notes->sent),
            'notesNotRead' => $notes->unread,
            'stillToSettle' => self::stillToSettle(Vec\values($stillToSettle)),
        ]);
    }

    /**
     * @param list<mixed> $open
     *
     * @return list<string>
     */
    private static function stillToSettle(array $open): array
    {
        $said = Vec\filter(Vec\map($open, static fn (mixed $one): string => \is_string($one) ? VisibleText::trim($one) : ''), static fn (string $one): bool => '' !== $one);

        return Vec\map(Vec\take($said, self::STILL_TO_SETTLE_MOST), static fn (string $one): string => VisibleText::length($one) > self::STILL_TO_SETTLE_LENGTH ? Grapheme\slice($one, 0, self::STILL_TO_SETTLE_LENGTH) : $one);
    }
}
