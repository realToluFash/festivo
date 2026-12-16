<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Interfaces\AssistantInterface;
use App\AI\Reference\GuestReferences;
use App\AI\Resource\Reading;
use App\AI\Resource\ResourceRegistry;
use App\AI\Tool\ToolScope;
use App\Domain\Guest\Assistant\AssistantGuest;
use App\Domain\Guest\Assistant\GuestMapper;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\MembershipStatus;
use App\Enum\NeedKind;
use App\Enum\SeededRole;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\RecordingAssistant;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Guests reach the model as references, with only the facts the context needs, and their names are swapped before anything leaves (sc-3984). */
final class AssistantGuestReferencesTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private Event $event;

    private RecordingAssistant $assistant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->account('owner@example.com');
        self::onboard($this->owner);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->owner->getId()]) ?? self::fail('no membership');
        $this->organisation = $membership->getOrganisation();
        $this->event = $this->anEvent($this->organisation);
        $this->assistant = new RecordingAssistant();
        $this->client->disableReboot();
        self::getContainer()->set(AssistantInterface::class, $this->assistant);
        $this->signIn($this->owner);
    }

    #[Test]
    public function aGuestReachesTheModelWithExactlyTheseKeysAndNoNameOrContact(): void
    {
        $adaeze = $this->aGuest('Adaeze Okafor', email: 'adaeze@example.com', mobile: '+2348012345678');
        $adaeze->setGreetAs('Mama Ada');
        $adaeze->reply(GuestReply::Coming, new DateTimeImmutable(), GuestReplySource::Host);
        $family = new GuestGroup($this->event, 'Family', NameNormaliser::key('Family'));
        self::em()->persist($family);
        $adaeze->setGroup($family);
        $tobi = Guest::companionOf($adaeze, 'Tobi Okafor', NameNormaliser::key('Tobi Okafor'), 1, $this->owner);
        self::em()->persist($tobi);
        self::em()->flush();
        self::service(GuestNeedsRecord::class)->write($adaeze, new GuestNeeds(
            [NeedKind::Allergen->value => ['peanuts', 'other'], NeedKind::Diet->value => ['halal'], NeedKind::Access->value => []],
            [NeedKind::Allergen->value => 'kiwi fruit', NeedKind::Diet->value => null, NeedKind::Access->value => null],
            'Prefers the quiet side',
        ), $this->owner);
        $this->seat($adaeze, 'Table 4');

        $this->chat(self::eventChat($this->event), 'Who is coming?', [$this->guestsUri()]);

        self::assertResponseIsSuccessful();
        $rows = $this->rowsSent();
        self::assertCount(2, $rows);
        self::assertSame(['ref', 'companions', 'group', 'reply', 'seat', 'allergies', 'diet', 'access'], Vec\keys($rows[0]));
        self::assertSame(['ref', 'companions', 'group', 'reply', 'seat', 'allergies', 'diet', 'access'], Vec\keys($rows[1]));
        self::assertMatchesRegularExpression('/^g\d+$/', $rows[0]['ref']);
        self::assertSame([$rows[1]['ref']], $rows[0]['companions']);
        self::assertSame([], $rows[1]['companions'], 'a companion has none');
        self::assertSame('Family', $rows[0]['group']);
        self::assertSame('coming', $rows[0]['reply']);
        self::assertSame(['kind' => 'table', 'name' => 'Table 4'], $rows[0]['seat']);
        self::assertNull($rows[1]['seat'], 'unseated');
        self::assertSame(['peanuts', 'other'], $rows[0]['allergies']);
        self::assertSame(['halal'], $rows[0]['diet']);

        $sent = $this->lastInteraction()->getResourceContext() ?? '';
        foreach (['Adaeze', 'Okafor', 'Tobi', 'Mama Ada', 'adaeze@example.com', '2348012345678', 'kiwi', 'quiet side', $adaeze->getId()->toRfc4122(), $adaeze->getCheckInCode() ?? 'no code'] as $never) {
            self::assertStringNotContainsString($never, $sent);
        }
    }

    #[Test]
    public function removedAndErasedGuestsAreLeftOut(): void
    {
        $this->aGuest('Kept Person');
        $this->aGuest('Gone Person')->remove(new DateTimeImmutable(), $this->owner);
        self::em()->flush();

        $this->chat(self::eventChat($this->event), 'Who?', [$this->guestsUri()]);

        self::assertResponseIsSuccessful();
        self::assertCount(1, $this->rowsSent());
    }

    #[Test]
    public function aSeatIsAbsentForAReaderWithoutSeatingRead(): void
    {
        $guest = new AssistantGuest(Uuid::v7(), $this->event->getId(), [], null, GuestReply::Coming, null, null);
        $references = self::service(GuestReferences::class)->open($this->owner, $this->organisation->getId(), null);

        $without = self::service(GuestMapper::class)->map($guest, $references, seating: false);
        $with = self::service(GuestMapper::class)->map($guest, $references, seating: true);

        self::assertArrayNotHasKey('seat', $without, 'absent, never null, so it never reads as unseated');
        self::assertArrayHasKey('seat', $with);
        self::assertNull($with['seat']);
    }

    #[Test]
    public function needCodesAreAbsentInAContextThatDoesNotReadThem(): void
    {
        $this->aGuest('Adaeze Okafor');
        $resolver = self::service(ResourceRegistry::class)->all()['soirely://events/{eventId}/guests'] ?? self::fail('no guests resource');
        $scope = new ToolScope($this->owner, $this->organisation->getId(), $this->event->getId());
        $ids = $resolver->match($this->guestsUri()) ?? self::fail('the URI does not fit');
        $references = self::service(GuestReferences::class)->open($this->owner, $this->organisation->getId(), null);

        $notReading = $resolver->read($scope, new Reading($references, readsNeedCodes: false, locale: 'en'), $ids)->data;
        $reading = $resolver->read($scope, new Reading($references, readsNeedCodes: true, locale: 'en'), $ids)->data;

        self::assertSame(['ref', 'companions', 'group', 'reply', 'seat'], Vec\keys(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($notReading['guests'])[0]));
        self::assertSame(['ref', 'companions', 'group', 'reply', 'seat', 'allergies', 'diet', 'access'], Vec\keys(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($reading['guests'])[0]));
    }

    #[Test]
    public function aGuestKeepsTheirReferenceAcrossTurnsAndAnotherConversationGivesOthers(): void
    {
        foreach (Vec\range(1, 6) as $n) {
            $this->aGuest('Person Number' . $n);
        }

        $refs = function (string $session): array {
            $this->chat(self::eventChat($this->event), 'Who?', [$this->guestsUri()], $session);
            self::assertResponseIsSuccessful();

            return Vec\map($this->rowsSent(), static fn (array $row): string => Type\string()->coerce($row['ref']));
        };

        $first = $refs('conversation-one');
        $again = $refs('conversation-one');
        $other = $refs('conversation-two');

        self::assertSame($first, $again);
        self::assertCount(6, Vec\unique($first));
        self::assertNotSame($first, $other);
    }

    #[Test]
    public function namesAreSwappedInTheQuestionTheEarlierTurnsToolResultsAndTheResources(): void
    {
        $adaeze = $this->aGuest('Adaeze Okafor');
        $adaeze->setGreetAs('Mama Ada');
        $grace = $this->aGuest('Grace Obi');
        $chloe = $this->aGuest('Chloé Martin');
        $group = new GuestGroup($this->event, 'Grace’s friends, Grace-Anne and Adaeze Okafor', NameNormaliser::key('Grace friends'));
        self::em()->persist($group);
        $grace->setGroup($group);
        self::em()->flush();

        $this->chat(self::eventChat($this->event), 'Put adaeze okafor beside Mama Ada, Grace near a door and chloe martin too; a grace period applies, Gracefully. Okafor alone and Adaze stay.', [$this->guestsUri()], 'swap', [
            ['role' => 'user', 'content' => 'Where is Adaeze Okafor?'],
            ['role' => 'assistant', 'content' => 'Grace Obi is at table 4.'],
            ['role' => 'tool_call', 'callId' => 'c1', 'name' => 'get_event', 'args' => ['note' => 'for Chloé Martin']],
            ['role' => 'tool_result', 'callId' => 'c1', 'result' => ['who' => ['Adaeze Okafor']]],
        ]);

        self::assertResponseIsSuccessful();
        $rows = $this->rowsSent();
        [$a, $g, $c] = Vec\map($rows, static fn (array $row): string => Type\string()->coerce($row['ref']));
        $turns = $this->assistant->asked?->conversation ?? self::fail('nothing was sent');

        self::assertSame(Str\format('Put %s beside %s, %s near a door and %s too; a grace period applies, Gracefully. Okafor alone and Adaze stay.', $a, $a, $g, $c), $turns[4]->text);
        self::assertSame(Str\format('Where is %s?', $a), $turns[0]->text);
        self::assertSame(Str\format('%s is at table 4.', $g), $turns[1]->text);
        self::assertSame(['note' => 'for ' . $c], $turns[2]->args);
        self::assertSame(['who' => [$a]], $turns[3]->result);
        self::assertSame(Str\format('%s’s friends, Grace-Anne and %s', $g, $a), $rows[1]['group'], 'a name joined to a word by a hyphen is that word, not the name');
        self::assertSame($turns[4]->text, $this->lastInteraction()->getUserPrompt(), 'the record keeps the turn as sent');
    }

    #[Test]
    public function aNameIsSwappedBehindAnElisionAndBeforeAPossessiveAndOneWithAnApostropheMatchesWhole(): void
    {
        $this->aGuest('Adaeze Okafor');
        $this->aGuest('Grace Obi');
        $this->aGuest('Seán O’Brien');

        $this->chat(self::eventChat($this->event), 'Where is Grace’s seat? Move Adaeze Okafor\'s plus-one to la table d’Adaeze, near L\'Adaeze Okafor and Seán O’Brien’s aunt. Est-ce qu’Adaeze vient ?', [$this->guestsUri()]);

        self::assertResponseIsSuccessful();
        [$a, $g, $o] = Vec\map($this->rowsSent(), static fn (array $row): string => Type\string()->coerce($row['ref']));
        self::assertSame(Str\format('Where is %s’s seat? Move %s\'s plus-one to la table d’%s, near L\'%s and %s’s aunt. Est-ce qu’%s vient ?', $g, $a, $a, $a, $o, $a), $this->lastQuestion());
    }

    #[Test]
    public function onTheOrganisationsChatTheOwnersGuestsOfEveryEventAreSwappedAndNamedBack(): void
    {
        $other = $this->anEvent($this->organisation);
        $adaeze = $this->aGuest('Adaeze Okafor');
        $grace = $this->aGuest('Grace Obi', event: $other);

        $this->chat($this->organisationChat(), 'Seat Adaeze Okafor beside Grace Obi', null, 'organisation');

        self::assertResponseIsSuccessful();
        $sent = $this->lastQuestion() ?? self::fail('nothing was sent');
        $match = Regex\first_match($sent, '/^Seat (g\d+) beside (g\d+)$/') ?? self::fail('names were sent: ' . $sent);
        $this->assistant->answer = Str\format('%s is beside %s.', $match[1], $match[2]);

        $body = $this->chat($this->organisationChat(), 'Done?', null, 'organisation');

        self::assertResponseIsSuccessful();
        self::assertSame([
            $match[1] => ['guestId' => $adaeze->getId()->toRfc4122(), 'name' => 'Adaeze Okafor'],
            $match[2] => ['guestId' => $grace->getId()->toRfc4122(), 'name' => 'Grace Obi'],
        ], $body['data']['references']);
    }

    #[Test]
    public function onTheOrganisationsChatAMemberHasOnlyTheGuestsOfEventsWhereTheyHoldGuestsReadSwapped(): void
    {
        $other = $this->anEvent($this->organisation);
        $this->aGuest('Adaeze Okafor');
        $this->aGuest('Grace Obi', event: $other);
        $member = $this->member('viewer@example.com');
        self::onEvent($member, $this->event->getId()->toRfc4122(), EventRole::CanView);
        $this->signIn($member);

        $this->chat($this->organisationChat(), 'Seat Adaeze Okafor beside Grace Obi', null);

        self::assertResponseIsSuccessful();
        self::assertMatchesRegularExpression('/^Seat g\d+ beside Grace Obi$/', $this->lastQuestion() ?? '');
    }

    #[Test]
    public function twoTurnsDrawingForTheSameGuestAtOnceShareTheFirstKeptReference(): void
    {
        $grace = $this->aGuest('Grace Obi');
        $references = self::service(GuestReferences::class);
        $first = $references->open($this->owner, $this->organisation->getId(), 'together');
        $second = $references->open($this->owner, $this->organisation->getId(), 'together');

        $kept = $first->of($grace->getId(), $this->event->getId());

        self::assertSame($kept, $second->of($grace->getId(), $this->event->getId()));
        self::assertSame($grace->getId()->toRfc4122(), $second->guestOf($kept)?->toRfc4122());
    }

    #[Test]
    public function aNameSharedByTwoGuestsBecomesBothReferences(): void
    {
        $this->aGuest('Grace Obi');
        $this->aGuest('Grace Adeyemi');

        $this->chat(self::eventChat($this->event), 'Move Grace to table 2', [$this->guestsUri()]);

        self::assertResponseIsSuccessful();
        [$first, $second] = Vec\map($this->rowsSent(), static fn (array $row): string => Type\string()->coerce($row['ref']));
        self::assertSame(Str\format('Move %s or %s to table 2', $first, $second), $this->lastQuestion());
    }

    #[Test]
    public function nothingIsSwappedForAMemberWithoutGuestsRead(): void
    {
        $this->aGuest('Grace Obi');
        $member = $this->member('floor@example.com');
        self::onEvent($member, $this->event->getId()->toRfc4122(), EventRole::CanWorkFloor);
        $this->signIn($member);

        $this->chat(self::eventChat($this->event), 'Is Grace Obi here?', null);

        self::assertResponseIsSuccessful();
        self::assertSame('Is Grace Obi here?', $this->lastQuestion());
    }

    #[Test]
    public function theAnswerNamesTheReferencesThatResolveAndLogsOneNeverIssued(): void
    {
        $adaeze = $this->aGuest('Adaeze Okafor');
        $log = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($log);
        $this->chat(self::eventChat($this->event), 'Where is Adaeze Okafor?', [$this->guestsUri()], 'answers');
        $ref = Type\string()->coerce($this->rowsSent()[0]['ref']);
        $this->assistant->answer = Str\format('%s is at table 4, and g99999 is not.', $ref);

        $body = $this->chat(self::eventChat($this->event), 'And now?', null, 'answers');

        self::assertResponseIsSuccessful();
        self::assertSame([$ref => ['guestId' => $adaeze->getId()->toRfc4122(), 'name' => 'Adaeze Okafor']], $body['data']['references']);
        self::assertTrue($log->hasErrorThatContains('never issued'));
        $record = Vec\filter($log->getRecords(), static fn ($record): bool => Str\contains($record->message, 'never issued'))[0] ?? self::fail('not logged');
        self::assertSame('g99999', $record->context['reference']);
        self::assertSame('answers', $record->context['sessionId']);
    }

    #[Test]
    public function theGuestsResourceIsNotFoundAlikeForAMemberWithoutGuestsReadAnotherOrganisationAndNoEvent(): void
    {
        $member = $this->member('floor@example.com');
        self::onEvent($member, $this->event->getId()->toRfc4122(), EventRole::CanWorkFloor);
        $elsewhere = $this->anEvent($this->anotherOrganisation());

        $bodies = [];
        $this->signIn($member);
        $bodies[] = $this->chat(self::eventChat($this->event), 'Who?', [$this->guestsUri()]);
        self::assertResponseStatusCodeSame(404);
        $this->signIn($this->owner);
        $bodies[] = $this->chat($this->organisationChat(), 'Who?', ['soirely://events/' . $elsewhere->getId()->toRfc4122() . '/guests']);
        self::assertResponseStatusCodeSame(404);
        $bodies[] = $this->chat($this->organisationChat(), 'Who?', ['soirely://events/' . Uuid::v7()->toRfc4122() . '/guests']);
        self::assertResponseStatusCodeSame(404);

        $bodies = Vec\map($bodies, static fn (array $body): array => Dict\diff_by_key($body, ['correlationId' => true]));
        self::assertSame($bodies[0], $bodies[1]);
        self::assertSame($bodies[0], $bodies[2]);
    }

    #[Test]
    public function needCountsAreAnObjectWhenNobodyHasACode(): void
    {
        $this->guests($this->event, 501);

        $this->chat(self::eventChat($this->event), 'Any allergies?', [$this->guestsUri()]);

        self::assertResponseIsSuccessful();
        $context = $this->lastInteraction()->getResourceContext() ?? self::fail('nothing was read');
        self::assertStringContainsString('"allergies": {}', $context);
        self::assertStringContainsString('"diet": {}', $context);
        self::assertStringContainsString('"access": {}', $context);
    }

    #[Test]
    public function fiveHundredGuestsGoAsRowsAndFiveHundredAndOneAsCounts(): void
    {
        $this->guests($this->event, 500);
        $larger = $this->anEvent($this->organisation);
        $this->guests($larger, 501);
        $largerUri = 'soirely://events/' . $larger->getId()->toRfc4122() . '/guests';

        $body = $this->chat($this->organisationChat(), 'How many?', [$this->guestsUri()]);
        self::assertResponseIsSuccessful();
        self::assertCount(500, $this->sent()[$this->guestsUri()]['guests']);
        self::assertSame(["500\u{00A0}guests"], $body['data']['lookedAt']);

        $body = $this->chat($this->organisationChat(), 'How many?', [$largerUri]);
        self::assertResponseIsSuccessful();
        $counts = $this->sent()[$largerUri]['counts'];
        self::assertSame(501, $counts['people']);
        self::assertSame(501, $counts['reply']['noReply']);
        self::assertSame(['seated' => 0, 'unseated' => 501], ['seated' => $counts['seated'], 'unseated' => $counts['unseated']]);
        self::assertSame(["counts only: 501\u{00A0}guests"], $body['data']['lookedAt']);

        $small = $this->anEvent($this->organisation);
        $this->guests($small, 1);
        $smallUri = 'soirely://events/' . $small->getId()->toRfc4122() . '/guests';
        $body = $this->chat($this->organisationChat(), 'How many?', [$this->guestsUri(), $smallUri]);
        self::assertResponseIsSuccessful();
        self::assertArrayHasKey('guests', $this->sent()[$this->guestsUri()]);
        self::assertArrayHasKey('counts', $this->sent()[$smallUri], 'the first used the 500');
        self::assertSame(["500\u{00A0}guests", "counts only: 1\u{00A0}guest"], $body['data']['lookedAt']);
    }

    #[Test]
    public function lookedAtMatchesTheResourcesInOrderInTheRequestsLanguage(): void
    {
        $this->guests($this->event, 1200);
        $eventUri = 'soirely://events/' . $this->event->getId()->toRfc4122();

        $body = $this->chat(self::eventChat($this->event), 'What?', [$eventUri, $this->guestsUri()]);
        self::assertResponseIsSuccessful();
        self::assertSame([$eventUri, $this->guestsUri()], $body['data']['resources']);
        self::assertSame(['the event’s details', "counts only: 1,200\u{00A0}guests"], $body['data']['lookedAt']);

        $body = $this->chat($this->organisationChat(), 'What?', [$this->guestsUri(), $eventUri]);
        self::assertSame(["counts only: 1,200\u{00A0}guests", 'details of Ada’s Wedding'], $body['data']['lookedAt']);

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'fr');
        $body = $this->chat(self::eventChat($this->event), 'Quoi ?', [$eventUri, $this->guestsUri()]);
        self::assertResponseIsSuccessful();
        self::assertSame(['les détails de l’événement', "totaux seulement\u{00A0}: 1\u{202f}200\u{00A0}invités"], $body['data']['lookedAt']);

        $body = $this->chat(self::eventChat($this->event), 'Quoi ?', null);
        self::assertSame([], $body['data']['lookedAt']);
    }

    private function guestsUri(): string
    {
        return 'soirely://events/' . $this->event->getId()->toRfc4122() . '/guests';
    }

    private function aGuest(string $name, ?string $email = null, ?string $mobile = null, ?Event $event = null): Guest
    {
        $guest = Guest::listed($event ?? $this->event, $name, NameNormaliser::key($name), $email, $mobile, $this->owner, Uuid::v4()->toRfc4122(), Str\slice(Uuid::v4()->toRfc4122(), 0, 8));
        self::em()->persist($guest);
        self::em()->flush();

        return $guest;
    }

    private function guests(Event $event, int $count): void
    {
        foreach (Vec\range(1, $count) as $n) {
            self::em()->persist(Guest::listed($event, 'Guest ' . $n, 'guest ' . $n, null, null, null, Uuid::v4()->toRfc4122(), Str\slice(Uuid::v4()->toRfc4122(), 0, 8)));
        }

        self::em()->flush();
        self::em()->clear();
    }

    private function seat(Guest $guest, string $table): void
    {
        $plan = new SeatingPlan($guest->getEvent(), null, 2000, 2000, null);
        $place = new SeatingTable($plan, $table, NameNormaliser::key($table), TableShape::Round, 100, 100, null);
        self::em()->persist($plan);
        self::em()->persist($place);
        self::em()->persist(new SeatAssignment($guest, $place, 1));
        self::em()->flush();
    }

    /** @return list<array<string, mixed>> the guest rows of the one guests resource the last turn sent */
    private function rowsSent(): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(Vec\values($this->sent())[0]['guests'] ?? self::fail('no rows were sent'));
    }

    /** @return array<string, array<string, mixed>> what the last turn sent of each resource, by URI */
    private function sent(): array
    {
        $section = $this->lastInteraction()->getResourceContext() ?? self::fail('nothing was read');
        $parts = Vec\drop(Str\split($section, "\n\nsoirely://"), 1);

        return Dict\from_entries(Vec\map($parts, static function (string $part): array {
            [$uri, $json] = Str\split($part, "\n", 2);

            return ['soirely://' . $uri, Json\typed($json, Type\dict(Type\string(), Type\mixed()))];
        }));
    }

    private function lastQuestion(): ?string
    {
        return $this->lastInteraction()->getUserPrompt();
    }

    private function lastInteraction(): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->getRepository(AssistantInteraction::class)->findOneBy([], ['occurredAt' => 'DESC', 'id' => 'DESC']) ?? self::fail('no turn was recorded');
    }

    /**
     * @param list<string>|null          $resources
     * @param list<array<string, mixed>> $earlier
     *
     * @return array<string, mixed>
     */
    private function chat(string $path, string $question, ?array $resources, ?string $sessionId = null, array $earlier = []): array
    {
        $payload = [
            'context' => 'organiser',
            'messages' => [...$earlier, ['role' => 'user', 'content' => $question]],
            ...null === $resources ? [] : ['resources' => $resources],
            ...null === $sessionId ? [] : ['sessionId' => $sessionId],
        ];

        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($payload));

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function organisationChat(): string
    {
        return '/api/assistant/organisations/' . $this->organisation->getId()->toRfc4122() . '/chat';
    }

    private static function eventChat(Event $event): string
    {
        return '/api/assistant/events/' . $event->getId()->toRfc4122() . '/chat';
    }

    private function anEvent(Organisation $organisation): Event
    {
        $organisation = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $lagos = new DateTimeZone('Africa/Lagos');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('2027-03-06 14:00:00', $lagos), new DateTimeImmutable('2027-03-06 22:00:00', $lagos), 'NGN');
        self::em()->persist($event);
        self::em()->flush();

        return $event;
    }

    private function anotherOrganisation(): Organisation
    {
        $founder = $this->account('founder@example.com');
        self::onboard($founder, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($founder, 'Other Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        return $organisation;
    }

    private function account(string $address): User
    {
        return self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
    }

    private function member(string $address): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
