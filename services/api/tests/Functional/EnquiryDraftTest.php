<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\InteractionEraser;
use App\AI\Interfaces\AssistantInterface;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Event\EventCreator;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\UsageKind;
use App\Http\Exception\ApiException;
use App\Repository\MembershipRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\RecordingAssistant;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-31233: the assistant reads an enquiry and its newest notes, never the client's phone or email, and proposes New event's fields, each checked against New event's rules and the note it quotes. */
final class EnquiryDraftTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'session-31233';

    private User $owner;

    private Organisation $organisation;

    private int $minute = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-01-10T09:00:00Z'));
        $this->owner = $this->registered('folake@ire.events', 'Folake Ade');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        $entityManager->flush();
        $this->signIn($this->owner);
    }

    #[Test]
    public function theModelReadsTheEnquiryAndItsNotesWithEveryPhoneAndEmailReplaced(): void
    {
        $enquiry = $this->enquiry();
        $this->note($enquiry, 'Her mum wants the Civic Centre. Call Kemi on +234 803 555 0101 or kemi.ojo@example.com.');
        $this->note($enquiry, "They've moved it to the 19th. Folake's number is 0803 999 1234, the deposit is 2027-02-01.");
        $this->note($enquiry, 'Her cell is 999 1234, the office 803 999 123.');
        $this->note($enquiry, 'Reception 18.00 - 23.00, setup 10.30-16.30. They stay 19.06.2027 - 21.06.2027, or 19-21.06.2027. UK: +44 7700 900123 or 07700900123.');
        $this->note($enquiry, 'Call 0803/123/4567. They stay 19/06/2027 - 21/06/2027.');
        $assistant = new RecordingAssistant();
        self::getContainer()->set(AssistantInterface::class, $assistant);

        $this->chat($enquiry);
        self::assertResponseIsSuccessful();

        $sent = $assistant->asked?->resourceContext ?? self::fail('nothing was sent');
        foreach (['8031234567', '0803 123 4567', 'bisi@example.com', '+234 803 555 0101', 'kemi.ojo@example.com', '0803 999 1234', '999 1234', '803 999 123', '+44 7700 900123', '07700900123', '0803/123/4567', '123/4567'] as $contact) {
            self::assertStringNotContainsString($contact, $sent);
        }
        self::assertStringContainsString('Call Kemi on [phone] or [email].', $sent);
        self::assertStringContainsString("Folake's number is [phone], the deposit is 2027-02-01.", $sent);
        self::assertStringContainsString('Her cell is [phone], the office [phone].', $sent);
        self::assertStringContainsString('Reception 18.00 - 23.00, setup 10.30-16.30. They stay 19.06.2027 - 21.06.2027, or 19-21.06.2027. UK: [phone] or [phone].', $sent);
        self::assertStringContainsString('Call [phone]. They stay 19/06/2027 - 21/06/2027.', $sent);
        self::assertStringContainsString('Bisi Adeyemi', $sent);
        self::assertLessThan(Str\search($sent, 'Civic Centre') ?? 0, Str\search($sent, 'moved it to the 19th') ?? \PHP_INT_MAX, 'the newest note goes first');
        self::assertSame(['the enquiry and its notes'], $this->decode()['data']['lookedAt'] ?? null);
    }

    #[Test]
    public function theNewestNotesGoWholeUpToTwentyFourThousandCharactersAndTheRestAreCounted(): void
    {
        $five = $this->enquiry();
        foreach (['a', 'b', 'c', 'd', 'e'] as $letter) {
            $this->note($five, Str\repeat($letter, 5_000));
        }

        $drafted = $this->draft($five, []);
        self::assertSame([4, 1], [$drafted['about']['notesRead'], $drafted['about']['notesNotRead']]);

        $exactly = $this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com']);
        foreach ([5_000, 5_000, 5_000, 5_000, 4_000] as $length) {
            $this->note($exactly, Str\repeat('x', $length));
        }

        self::assertSame(5, $this->draft($exactly, [])['about']['notesRead']);
        self::assertSame(0, $this->draft($exactly, [])['about']['notesNotRead']);
    }

    #[Test]
    public function anEnquiryWithNoNotesIsDraftedFromItsFields(): void
    {
        $enquiry = $this->enquiry();
        $drafted = $this->draft($enquiry, [['field' => 'timeZone', 'value' => 'Africa/Lagos', 'noteId' => '', 'quote' => '']]);

        self::assertSame([['field' => 'timeZone', 'value' => 'Africa/Lagos', 'noteId' => '', 'writtenAt' => '', 'quote' => '']], $drafted['parts']);
        self::assertSame(0, $drafted['about']['notesRead']);
        self::assertSame(0, $drafted['about']['notesNotRead']);
    }

    #[Test]
    public function anEnquiryWithABudgetReadBackFromTheDatabaseIsDrafted(): void
    {
        $enquiry = $this->enquiry(['budgetAmount' => '5000000', 'budgetCurrency' => 'NGN']);
        self::service(EntityManagerInterface::class)->clear();
        $drafted = $this->draft($enquiry, [['field' => 'timeZone', 'value' => 'Africa/Lagos', 'noteId' => '', 'quote' => '']]);

        self::assertSame([['field' => 'timeZone', 'value' => 'Africa/Lagos', 'noteId' => '', 'writtenAt' => '', 'quote' => '']], $drafted['parts']);
    }

    #[Test]
    public function whatNewEventWouldRefuseIsLeftOutAndTooLongIsCutAtAWholeCharacter(): void
    {
        $enquiry = $this->enquiry();
        $noteId = $this->note($enquiry, "They've moved it to the 19th, at 14:00. Venue is the Civic Centre.");
        $from = static fn (string $field, string $value): array => ['field' => $field, 'value' => $value, 'noteId' => '', 'quote' => ''];

        $drafted = $this->draft($enquiry, [
            $from('type', 'housewarming'),
            $from('timeZone', 'Mars/Olympus'),
            $from('startsAt', '2027-02-30T14:00'),
            $from('endsAt', '2027-06-13'),
            $from('name', Str\repeat('a', 119) . '👩‍👩‍👧'),
            $from('venueName', Str\repeat('e', 119) . "e\u{301}" . 'z'),
            $from('host', Str\repeat('h', 61)),
            $from('budget', '5,000,000'),
            ['field' => 'startsAt', 'value' => '2027-06-19T14:00', 'noteId' => $noteId, 'quote' => "They've moved it  to the\n19th, at 14:00."],
        ]);

        self::assertSame([
            ['name', Str\repeat('a', 119) . '👩‍👩‍👧'],
            ['venueName', Str\repeat('e', 119) . "e\u{301}"],
            ['host', Str\repeat('h', 60)],
            ['startsAt', '2027-06-19T14:00'],
        ], Vec\map($drafted['parts'], static fn (array $part): array => [$part['field'], $part['value']]));
        self::assertCount(5, $drafted['leftOut']);
        self::assertSame(['it was incomplete'], Vec\unique(Vec\map($drafted['leftOut'], static fn (array $out): string => $out['reason'])));
    }

    #[Test]
    public function anEndBeforeTheEnquirysDayIsLeftOut(): void
    {
        $drafted = $this->draft($this->enquiry(), [['field' => 'endsAt', 'value' => '2027-06-13', 'noteId' => '', 'quote' => '']]);

        self::assertSame([], $drafted['parts']);
        self::assertCount(1, $drafted['leftOut']);
    }

    #[Test]
    public function aQuoteNotInASentNoteIsLeftOutWithItsProposal(): void
    {
        $enquiry = $this->enquiry();
        $old = $this->note($enquiry, 'Venue: the Civic Centre. ' . Str\repeat('o', 4_960));
        foreach (['a', 'b', 'c', 'd'] as $letter) {
            $this->note($enquiry, Str\repeat($letter, 5_000));
        }
        $newest = $this->note($enquiry, 'Moved it to the 19th.');

        $drafted = $this->draft($enquiry, [
            ['field' => 'venueName', 'value' => 'Civic Centre', 'noteId' => $old, 'quote' => 'Venue: the Civic Centre.'],
            ['field' => 'startsAt', 'value' => '2027-06-19', 'noteId' => $newest, 'quote' => 'Moved it to the 20th.'],
            ['field' => 'endsAt', 'value' => '2027-06-19', 'noteId' => $newest, 'quote' => Str\repeat('Moved it to the 19th. ', 10)],
            ['field' => 'name', 'value' => 'Ada', 'noteId' => Uuid::v7()->toRfc4122(), 'quote' => 'Moved it'],
            ['field' => 'host', 'value' => 'Ada', 'noteId' => $newest, 'quote' => 'Moved it to the 19th.'],
        ]);

        self::assertSame([['field' => 'host', 'value' => 'Ada', 'noteId' => $newest, 'writtenAt' => $drafted['parts'][0]['writtenAt'] ?? '', 'quote' => 'Moved it to the 19th.']], $drafted['parts']);
        self::assertCount(4, $drafted['leftOut']);
    }

    #[Test]
    public function aDraftThatProposesNothingIsChargedAndOneWithEveryPartLeftOutIsNot(): void
    {
        $enquiry = $this->enquiry();
        $before = $this->charged();

        $this->draft($enquiry, [['field' => 'type', 'value' => 'housewarming', 'noteId' => '', 'quote' => '']]);
        self::assertSame($before, $this->charged());

        $this->draft($enquiry, []);
        self::assertSame($before + 1, $this->charged());
    }

    #[Test]
    public function aMembersDraftIsRefusedWithNothingSentOrCharged(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry(['assignedTo' => $this->membershipOf($member)->getId()->toRfc4122()]);
        $assistant = new RecordingAssistant();
        self::getContainer()->set(AssistantInterface::class, $assistant);
        $before = $this->charged();

        $this->signIn($member);
        $this->chat($enquiry);

        self::assertResponseStatusCodeSame(403);
        self::assertSame(0, $assistant->sent);
        self::assertSame($before, $this->charged());
    }

    #[Test]
    public function withNoDraftLeftToPayForTheChatIsRefusedBeforeAnythingIsSent(): void
    {
        $enquiry = $this->enquiry();
        $assistant = new RecordingAssistant();
        self::getContainer()->set(AssistantInterface::class, $assistant);
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = 12 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        );
        $this->useEveryIncludedDraft();

        $this->chat($enquiry);

        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::DraftingOff->type(), $this->decode()['type'] ?? null);
        self::assertSame(0, $assistant->sent);
    }

    #[Test]
    public function anEventMadeWithTheDraftsCallIsAuditedAsTheAssistantsProposalAndOneWithoutAsByHand(): void
    {
        $proposed = $this->enquiry();
        $callId = $this->chat($proposed);
        $this->send('POST', $this->toolsPath() . '/call', ['sessionId' => self::SESSION, 'callId' => $callId, 'name' => 'propose_event', 'args' => ['enquiryId' => $proposed, 'fields' => [['field' => 'name', 'value' => 'Bisi’s wedding', 'noteId' => '', 'quote' => '']]]]);
        self::assertResponseIsSuccessful();

        $assisted = $this->make($proposed, ['HTTP_ASSISTANT_CALL_ID' => $callId]);
        $byHand = $this->make($this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com']), []);

        $interaction = $this->audited($assisted)->getAssistantProposedIn() ?? self::fail('the assisted create names no interaction');
        self::assertTrue($interaction->equals(Uuid::fromString(Type\string()->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT id FROM assistant_interactions ORDER BY occurred_at DESC LIMIT 1')))));
        self::assertNull($this->audited($byHand)->getAssistantProposedIn());
    }

    #[Test]
    public function onlyTheEventTheAssistantProposedSaysSoNotTheWonEnquiryOrTheLeadThePersonChose(): void
    {
        $lead = $this->membershipOf($this->joined('tunde@ire.events', 'Tunde Bello', SeededRole::Member))->getId()->toRfc4122();
        $this->signIn($this->owner);
        $proposed = $this->enquiry();
        $callId = $this->chat($proposed);
        $this->send('POST', $this->toolsPath() . '/call', ['sessionId' => self::SESSION, 'callId' => $callId, 'name' => 'propose_event', 'args' => ['enquiryId' => $proposed, 'fields' => [['field' => 'name', 'value' => 'Bisi’s wedding', 'noteId' => '', 'quote' => '']]]]);
        self::assertResponseIsSuccessful();
        $assisted = $this->make($proposed, ['HTTP_ASSISTANT_CALL_ID' => $callId], $lead);
        $interaction = Type\string()->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT id FROM assistant_interactions ORDER BY occurred_at DESC LIMIT 1'));
        $actions = ['event.created', 'event_person.added', 'event.made_from_enquiry', 'enquiry.won'];
        $assistedSays = ['event.created' => $interaction, 'event_person.added' => null, 'event.made_from_enquiry' => null, 'enquiry.won' => null];

        self::assertSame($assistedSays, $this->ofRequest($this->listed(), $assisted, $actions, 'assistantProposedIn'), 'all four share the reference of the event.created');
        self::assertSame($assistedSays, $this->ofRequest($this->exportedJsonLines(), $assisted, $actions, 'assistant_proposed_in'));
        self::assertSame(['event.created' => $interaction, 'event_person.added' => '', 'event.made_from_enquiry' => '', 'enquiry.won' => ''], $this->ofRequest($this->exportedCsv(), $assisted, $actions, 'assistant_proposed_in'));

        $byHand = $this->make($this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com']), [], $lead);
        self::assertSame(\array_fill_keys($actions, null), $this->ofRequest($this->listed(), $byHand, $actions, 'assistantProposedIn'));
    }

    #[Test]
    public function aDraftMadeForAnotherEnquiryIsRefusedOnCreateEventWithNothingCreated(): void
    {
        $drafted = $this->enquiry();
        $other = $this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com']);
        $callId = $this->proposed($drafted);

        $this->refusedOn($other, $callId);
    }

    #[Test]
    public function aBudgetLineProposalsCallFromTheOrganisationsConversationIsRefusedOnCreateEvent(): void
    {
        $eventId = $this->make($this->enquiry(), []);
        $this->send('POST', Str\format('/api/assistant/organisations/%s/chat', $this->organisation->getId()->toRfc4122()), ['context' => 'budget', 'sessionId' => self::SESSION, 'messages' => [['role' => 'user', 'content' => '!tool propose_budget_lines']], 'resources' => []]);
        self::assertResponseIsSuccessful();
        $called = $this->send('POST', $this->toolsPath() . '/call', ['sessionId' => self::SESSION, 'callId' => 'scripted_call_1', 'name' => 'propose_budget_lines', 'args' => ['eventId' => $eventId, 'lines' => '[]']]);
        self::assertResponseIsSuccessful(Json\encode($called));

        $this->refusedOn($this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com']), 'scripted_call_1');
    }

    #[Test]
    public function aDraftForThisEnquiryWhoseArgumentsWereErasedAfterThirtyDaysIsRefused(): void
    {
        $enquiry = $this->enquiry();
        $callId = $this->proposed($enquiry);
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement("UPDATE assistant_tool_calls SET occurred_at = occurred_at - INTERVAL '31 days'");
        self::service(InteractionEraser::class)->eraseDue();

        $this->refusedOn($enquiry, $callId);
    }

    /** @return string the propose_event call answered for this enquiry */
    private function proposed(string $enquiryId): string
    {
        $callId = $this->chat($enquiryId);
        $this->send('POST', $this->toolsPath() . '/call', ['sessionId' => self::SESSION, 'callId' => $callId, 'name' => 'propose_event', 'args' => ['enquiryId' => $enquiryId, 'fields' => [['field' => 'name', 'value' => 'Bisi’s wedding', 'noteId' => '', 'quote' => '']]]]);
        self::assertResponseIsSuccessful();

        return $callId;
    }

    /** Refused as a call the server does not know, with no event, no entry, and the enquiry still Open with no event (sc-170796). */
    private function refusedOn(string $enquiryId, string $callId): void
    {
        $connection = self::service(EntityManagerInterface::class)->getConnection();
        $before = [$connection->fetchOne('SELECT COUNT(*) FROM events'), $connection->fetchOne('SELECT COUNT(*) FROM audit_entries')];

        $this->client->request('POST', $this->enquiriesPath() . '/' . $enquiryId . '/event', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ASSISTANT_CALL_ID' => $callId], content: Json\encode([
            'name' => 'Tayo',
            'type' => 'wedding',
            'startsAt' => '2027-06-14T14:00',
            'endsAt' => '2027-06-14T23:00',
        ]));

        self::assertResponseStatusCodeSame(400);
        $body = $this->decode();
        self::assertSame(ErrorCode::BadRequest->type(), $body['type'] ?? null);
        self::assertSame(self::worded(new ApiException(ErrorCode::BadRequest, 'assistant.call_unknown', parameters: ['{callId}' => $callId])), $body['detail'] ?? null);
        self::assertSame($before, [$connection->fetchOne('SELECT COUNT(*) FROM events'), $connection->fetchOne('SELECT COUNT(*) FROM audit_entries')]);
        $page = $this->send('GET', $this->enquiriesPath() . '/' . $enquiryId, []);
        self::assertSame(['open', null], [$page['status'] ?? null, Iter\contains_key($page, 'event') ? $page['event'] : 'missing']);
    }

    /**
     * @param list<array<string, string>> $fields
     *
     * @return array{parts: list<array<string, string>>, leftOut: list<array{part: mixed, reason: string}>, about: array<string, mixed>}
     */
    private function draft(string $enquiryId, array $fields): array
    {
        $callId = $this->chat($enquiryId);
        $called = $this->send('POST', $this->toolsPath() . '/call', [
            'sessionId' => self::SESSION,
            'callId' => $callId,
            'name' => 'propose_event',
            'args' => ['enquiryId' => $enquiryId, 'fields' => $fields, 'stillToSettle' => ['the start time']],
        ]);
        self::assertResponseIsSuccessful(Json\encode($called));

        return Type\shape([
            'parts' => Type\vec(Type\dict(Type\string(), Type\string())),
            'leftOut' => Type\vec(Type\shape(['part' => Type\mixed(), 'reason' => Type\string()])),
            'about' => Type\dict(Type\string(), Type\mixed()),
        ])->coerce(Type\shape(['data' => Type\shape(['result' => Type\mixed()], true)], true)->coerce($called)['data']['result']);
    }

    /** @return string the propose call the stand-in answered with */
    private function chat(string $enquiryId): string
    {
        $answer = $this->send('POST', Str\format('/api/assistant/organisations/%s/chat', $this->organisation->getId()->toRfc4122()), [
            'context' => 'enquiry_event',
            'sessionId' => self::SESSION,
            'resources' => ['soirely://enquiries/' . $enquiryId],
            'messages' => [['role' => 'user', 'content' => 'Draft the event from this enquiry.']],
        ]);

        return Type\string()->coerce($answer['data']['toolCall']['callId'] ?? '');
    }

    /** @param array<string, mixed> $fields */
    private function enquiry(array $fields = []): string
    {
        $body = $this->send('POST', $this->enquiriesPath(), [
            'clientName' => 'Bisi Adeyemi',
            'phoneNumber' => '0803 123 4567',
            'phoneCountryCode' => 'NG',
            'email' => 'bisi@example.com',
            'eventType' => 'wedding',
            'date' => '2027-06-14',
            ...$fields,
        ]);
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return Type\string()->coerce($body['id']);
    }

    /** @return string the note's id, written a minute after the last */
    private function note(string $enquiryId, string $text): string
    {
        ++$this->minute;
        self::mockTime(new DateTimeImmutable('2027-01-10T09:00:00Z')->modify("+{$this->minute} minutes"));
        $page = $this->send('POST', $this->enquiriesPath() . '/' . $enquiryId . '/notes', ['text' => $text]);
        self::assertResponseStatusCodeSame(201, Json\encode($page));

        return Type\shape(['notes' => Type\vec(Type\shape(['id' => Type\string()], true))], true)->coerce($page)['notes'][0]['id'];
    }

    /** @param array<string, string> $server */
    private function make(string $enquiryId, array $server, ?string $lead = null): string
    {
        $this->client->request('POST', $this->enquiriesPath() . '/' . $enquiryId . '/event', server: ['CONTENT_TYPE' => 'application/json', ...$server], content: Json\encode([
            'name' => 'Bisi’s wedding',
            'type' => 'wedding',
            'startsAt' => '2027-06-14T14:00',
            'endsAt' => '2027-06-14T23:00',
            'lead' => $lead,
        ]));
        self::assertResponseStatusCodeSame(201, (string) $this->client->getResponse()->getContent());

        return Type\string()->coerce($this->decode()['event']['id'] ?? null);
    }

    private function audited(string $eventId): AuditEntry
    {
        return Type\instance_of(AuditEntry::class)->coerce(
            self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findOneBy(['action' => EventCreator::CREATED, 'subjectType' => 'Event', 'subjectId' => $eventId]),
        );
    }

    /** @return list<array<string, mixed>> */
    private function listed(): array
    {
        $body = $this->send('GET', Str\format('/api/orgs/%s/audit-log', $this->organisation->getId()->toRfc4122()), []);
        self::assertResponseIsSuccessful(Json\encode($body));

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($body['entries'] ?? null);
    }

    /** @return list<array<string, mixed>> */
    private function exportedJsonLines(): array
    {
        $lines = Vec\filter(Str\split(Str\trim($this->exported('jsonl')), "\n"), static fn (string $line): bool => '' !== $line);

        return Vec\map($lines, static fn (string $line): array => Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($line)));
    }

    /** @return list<array<string, mixed>> */
    private function exportedCsv(): array
    {
        $lines = Str\split(Str\trim(Str\strip_prefix($this->exported('csv'), "\u{FEFF}")), "\r\n");
        $columns = Type\vec(Type\string())->coerce(\str_getcsv($lines[0], escape: ''));

        return Vec\map(Vec\drop($lines, 1), static fn (string $line): array => Type\dict(Type\string(), Type\mixed())->coerce(Dict\associate($columns, \str_getcsv($line, escape: ''))));
    }

    private function exported(string $format): string
    {
        $this->client->request('POST', Str\format('/api/orgs/%s/audit-log/exports', $this->organisation->getId()->toRfc4122()), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['format' => $format]));
        self::assertResponseStatusCodeSame(200);

        return (string) $this->client->getResponse()->getContent();
    }

    /**
     * @param list<array<string, mixed>> $rows
     * @param list<string>               $actions
     *
     * @return list<array<string, mixed>> the rows of the Create event that made this event, by the reference its event.created carries
     */
    private function rowsOf(array $rows, string $eventId, array $actions): array
    {
        $created = $this->audited($eventId);
        $reference = $created->getCorrelationId() ?? $created->getId()->toRfc4122();

        return Vec\filter($rows, static fn (array $row): bool => Iter\contains($actions, $row['action']) && $reference === $row['reference']);
    }

    /**
     * @param list<array<string, mixed>> $rows
     * @param list<string>               $actions
     *
     * @return array<string, mixed> action => what the field says
     */
    private function ofRequest(array $rows, string $eventId, array $actions, string $field): array
    {
        $said = [];

        foreach ($this->rowsOf($rows, $eventId, $actions) as $row) {
            $said[Type\string()->coerce($row['action'])] = $row[$field];
        }

        return Dict\merge(\array_fill_keys($actions, 'missing'), $said);
    }

    private function charged(): int
    {
        return Type\int()->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT COUNT(*) FROM assistant_interactions WHERE usage_record_id IS NOT NULL'));
    }

    private function useEveryIncludedDraft(): void
    {
        $this->client->request('GET', $this->toolsPath() . '?context=enquiry_event');
        $left = Type\int()->coerce($this->decode()['data']['drafting']['includedLeft'] ?? 0);
        $meter = self::service(UsageMeter::class);

        for ($n = 0; $n < $left; ++$n) {
            $hold = $meter->reserve($this->organisation->getId(), new MeteredUse(UsageKind::AiRequest));
            $meter->settle($hold->reservationId, 'earlier-draft-' . Uuid::v7()->toRfc4122(), new MeteredUse(UsageKind::AiRequest));
        }
    }

    private function toolsPath(): string
    {
        return Str\format('/api/assistant/organisations/%s/tools', $this->organisation->getId()->toRfc4122());
    }

    private function enquiriesPath(): string
    {
        return Str\format('/api/orgs/%s/enquiries', $this->organisation->getId()->toRfc4122());
    }

    private function registered(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function joined(string $address, string $name, SeededRole $as): User
    {
        $user = $this->registered($address, $name);
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        $role = Type\instance_of(Role::class)->coerce($entityManager->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        $entityManager->flush();

        return $user;
    }

    private function membershipOf(User $user): Membership
    {
        return self::service(MembershipRepository::class)->findActive($user, $this->organisation->getId()) ?? self::fail('not a member');
    }

    private function signIn(User $user): void
    {
        self::service(EntityManagerInterface::class)->flush();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    /** @return array<string, mixed> */
    private function decode(): array
    {
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $uri, array $body): array
    {
        $this->client->request($method, $uri, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));

        return $this->decode();
    }
}
