<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\Assistant\AssistantGuest;
use App\Domain\Guest\Assistant\GuestRows;
use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\GuestReply;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class GuestAnswersTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ADAEZE = 'Chief Mrs Adaeze Okonkwo-Williams';

    private const string IFEOMA = 'Ifeoma Okonkwo-Williams';

    private const string KAMSI = 'Kamsi Okonkwo-Williams';

    private const string HOUSEHOLD_REFUSAL = "Chief Mrs Adaeze Okonkwo-Williams's household is coming without them. Change the reply first.";

    private const array NO_NEEDS = ['allergies' => [], 'diet' => [], 'access' => [], 'otherAllergy' => null, 'otherDiet' => null, 'otherAccess' => null, 'changed' => null];

    /** 16:00 in Lagos, an hour ahead of UTC. */
    private const string START = '2030-11-14T15:00:00+00:00';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-10-17T13:20:00+00:00'));
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    #[Test]
    public function openingThePageManyTimesRecordsNothing(): void
    {
        $token = $this->token($this->add(self::ADAEZE, ['Obi Okonkwo']));
        $list = $this->as($this->owner, 'GET', $this->guests());
        $published = Iter\count(self::service(RecordingHub::class)->published);

        $page = $this->open($token);
        $this->open($token);
        $this->open($token);

        self::assertSame(200, $this->statusCode());
        $obi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');
        self::assertSame([
            'fullName' => self::ADAEZE,
            'greetAs' => null,
            'reply' => null,
            'needs' => self::NO_NEEDS,
            'places' => 1,
            'household' => false,
            'coming' => true,
            'companions' => [['id' => $obi, 'fullName' => 'Obi Okonkwo', 'coming' => true, 'namedByGuest' => false, 'needs' => self::NO_NEEDS]],
            'unnamed' => [],
        ], $page['guest'] ?? null);
        self::assertSame(true, $page['answersOpen'] ?? null);
        self::assertSame($list, $this->as($this->owner, 'GET', $this->guests()));
        self::assertSame($published, Iter\count(self::service(RecordingHub::class)->published));
    }

    #[Test]
    public function thePageSaysWhenAndWhereInTheEventsZone(): void
    {
        self::service(Connection::class)->executeStatement("UPDATE events SET venue_name = 'The Civic Centre', venue_address = 'Ozumba Mbadiwe Ave, Victoria Island, Lagos' WHERE id = :id", ['id' => $this->eventId]);

        $page = $this->open($this->token($this->add(self::ADAEZE)));

        self::assertSame('2030-11-14T16:00:00+01:00', $page['event']['startsAt'] ?? null);
        self::assertSame('Africa/Lagos', $page['event']['timeZone'] ?? null);
        self::assertSame(['name' => 'The Civic Centre', 'address' => 'Ozumba Mbadiwe Ave, Victoria Island, Lagos', 'placeId' => null], $page['event']['venue'] ?? null);
    }

    #[Test]
    public function thePageCarriesThePlaceIdOfAnAddressPickedFromTheSuggestions(): void
    {
        self::service(Connection::class)->executeStatement("UPDATE events SET venue_name = 'The Civic Centre', venue_address = 'Ozumba Mbadiwe Ave, Victoria Island, Lagos', venue_place_id = 'ChIJ-civic' WHERE id = :id", ['id' => $this->eventId]);

        $page = $this->open($this->token($this->add(self::ADAEZE)));

        self::assertSame(['name' => 'The Civic Centre', 'address' => 'Ozumba Mbadiwe Ave, Victoria Island, Lagos', 'placeId' => 'ChIJ-civic'], $page['event']['venue'] ?? null);
    }

    /** @return iterable<string, array{string, string, array<string, int>}> */
    public static function answers(): iterable
    {
        yield 'Coming' => ['coming', 'coming', ['accepted' => 2, 'maybe' => 0, 'held' => 0, 'declined' => 0]];
        yield 'Not coming' => ['notComing', 'held', ['accepted' => 0, 'maybe' => 0, 'held' => 1, 'declined' => 1]];
        yield 'Not sure yet' => ['maybe', 'held', ['accepted' => 0, 'maybe' => 1, 'held' => 1, 'declined' => 0]];
    }

    /** @param array<string, int> $headcount */
    #[Test]
    #[DataProvider('answers')]
    public function eachAnswerIsRecordedWithItsDateAndWhereItWasGiven(string $answer, string $companion, array $headcount): void
    {
        $guest = $this->add(self::ADAEZE, ['Obi Okonkwo']);

        $page = $this->reply($this->token($guest), $answer);

        self::assertSame(200, $this->statusCode(), Json\encode($page));
        self::assertSame(['answer' => $answer, 'at' => '2026-10-17T14:20:00+01:00', 'recordedBy' => null], $page['guest']['reply'] ?? null);
        $row = $this->row($guest);
        self::assertSame([$answer, '2026-10-17T14:20:00+01:00', 'guestPage'], [$row['reply'], $row['repliedAt'], $row['replySource']]);
        self::assertSame([$companion], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($row['companions']), static fn (array $one): mixed => $one['state']));
        $counts = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/headcount')['headcount']['counts'] ?? null);
        self::assertSame($headcount, Dict\select_keys($counts, Vec\keys($headcount)));
    }

    #[Test]
    public function aReplyFromAnEmailAnswerLinkSaysSoUntilTheNextReplyOnThePage(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);

        $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => 'notComing', 'emailLink' => true]);

        self::assertSame(200, $this->statusCode());
        self::assertSame(['notComing', 'emailLink'], [$this->row($guest)['reply'], $this->row($guest)['replySource']]);

        $this->reply($token, 'maybe');

        self::assertSame(['maybe', 'guestPage'], [$this->row($guest)['reply'], $this->row($guest)['replySource']]);
    }

    #[Test]
    public function aWhatsAppAnswerLinkRecordsItsSourceOnlyWhenSent(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);

        $this->anonymous('/api/guest-links/page', ['token' => $token]);
        self::assertNull($this->row($guest)['replySource']);

        $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => 'coming', 'whatsAppLink' => true]);
        self::assertSame(200, $this->statusCode());
        self::assertSame(['coming', 'whatsAppLink'], [$this->row($guest)['reply'], $this->row($guest)['replySource']]);
    }

    #[Test]
    public function theWhatsAppRemindersComingLinkRecordsItsOwnSourceOnlyWhenSent(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);

        $this->anonymous('/api/guest-links/page', ['token' => $token]);
        self::assertNull($this->row($guest)['replySource']);

        $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => 'coming', 'whatsAppReminderLink' => true]);
        self::assertSame(200, $this->statusCode());
        self::assertSame(['coming', 'whatsAppReminderLink'], [$this->row($guest)['reply'], $this->row($guest)['replySource']]);
    }

    #[Test]
    public function anAnswerLinkIsTheGuestsOwnLinkWithTheAnswerInIt(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $entity = self::em()->find(Guest::class, $guest) ?? self::fail('no guest');

        $links = Vec\map(
            [GuestReply::Coming, GuestReply::NotComing, GuestReply::Maybe],
            static fn (GuestReply $answer): string => Str\after(self::service(InvitationLinks::class)->answerLink($entity, $answer), '/i/') ?? '',
        );

        self::assertSame(["{$token}?answer=coming", "{$token}?answer=notComing", "{$token}?answer=maybe"], $links);
    }

    #[Test]
    public function aChangeReplacesTheReplyAndTheSameAnswerAgainKeepsItsDate(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);

        $this->reply($token, 'maybe');
        self::mockTime(new DateTimeImmutable('2026-10-19T09:00:00+00:00'));
        $this->reply($token, 'coming');
        $published = Iter\count(self::service(RecordingHub::class)->published);
        self::mockTime(new DateTimeImmutable('2026-10-21T09:00:00+00:00'));
        $again = $this->reply($token, 'coming');

        self::assertSame(['answer' => 'coming', 'at' => '2026-10-19T10:00:00+01:00', 'recordedBy' => null], $again['guest']['reply'] ?? null);
        self::assertSame(['coming', '2026-10-19T10:00:00+01:00'], [$this->row($guest)['reply'], $this->row($guest)['repliedAt']]);
        self::assertSame($published, Iter\count(self::service(RecordingHub::class)->published));
        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM guests WHERE host_id IS NULL')));
    }

    #[Test]
    public function onTwoDevicesTheAnswerSentLastIsTheReply(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->open($token);
        $this->open($token);

        $this->reply($token, 'coming');
        $this->reply($token, 'notComing');

        self::assertSame('notComing', $this->row($guest)['reply']);
    }

    #[Test]
    public function aReplySentAtTheStartInTheEventsZoneIsRefused409AndRecordsNothing(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);

        self::mockTime(new DateTimeImmutable(self::START)->modify('-1 second'));
        self::assertSame(true, $this->open($token)['answersOpen'] ?? null);
        $this->reply($token, 'maybe');
        self::assertSame(200, $this->statusCode());

        self::mockTime(new DateTimeImmutable(self::START));
        $this->reply($token, 'coming');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::RepliesClosed->type(), $this->last()['type'] ?? null);
        self::assertSame('maybe', $this->row($guest)['reply']);
        $page = $this->open($token);
        self::assertSame(false, $page['answersOpen'] ?? null);
        self::assertSame('maybe', $page['guest']['reply']['answer'] ?? null);
    }

    /** The wedding runs 16:00 on 14 Nov to 02:00 on 15 Nov in Lagos (UTC+1), so its day begins at 23:00 UTC on the 13th. */
    #[Test]
    #[DataProvider('days')]
    public function theDayRunsFromMidnightOnTheStartDateInTheEventsZoneUntilTheEnd(string $now, bool $onTheDay): void
    {
        $token = $this->token($this->add(self::ADAEZE));

        self::mockTime(new DateTimeImmutable($now));

        self::assertSame($onTheDay, $this->open($token)['onTheDay'] ?? null);
    }

    /** @return iterable<string, array{string, bool}> */
    public static function days(): iterable
    {
        yield '23:59 the evening before in Lagos' => ['2030-11-13T22:59:59+00:00', false];
        yield '00:00 in Lagos while UTC still reads the 13th' => ['2030-11-13T23:00:00+00:00', true];
        yield 'after the start' => ['2030-11-14T19:00:00+00:00', true];
        yield 'past midnight, before the end' => ['2030-11-15T00:59:59+00:00', true];
        yield 'at the end' => ['2030-11-15T01:00:00+00:00', false];
    }

    /** @return iterable<string, array{string}> */
    public static function notOffered(): iterable
    {
        yield 'No reply' => ['noReply'];
        yield 'a word the page does not use' => ['yes'];
        yield 'empty' => [''];
    }

    #[Test]
    #[DataProvider('notOffered')]
    public function anAnswerThePageDoesNotOfferIsRefused422AndTheReplyStays(string $answer): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->reply($token, 'coming');

        $this->reply($token, $answer);

        self::assertSame(422, $this->statusCode());
        self::assertSame('answer', $this->last()['violations'][0]['propertyPath'] ?? null);
        self::assertSame('coming', $this->row($guest)['reply']);
    }

    #[Test]
    public function aLinkThatDoesNotWorkAnswers404AsAnUnknownTokenAndRecordsNothing(): void
    {
        $guest = $this->add(self::ADAEZE);
        $replaced = $this->token($guest);
        $this->as($this->owner, 'POST', $this->guests() . '/' . $guest . '/link/replace');
        $list = $this->as($this->owner, 'GET', $this->guests());

        $answers = [];
        foreach (['unknown' => Str\repeat('a', 43), 'replaced' => $replaced, 'malformed' => 'x'] as $token) {
            $this->reply($token, 'coming');
            $body = $this->last();
            unset($body['correlationId']);
            $answers[] = [$this->statusCode(), $body];
        }

        self::assertSame(404, $answers[0][0]);
        self::assertSame([$answers[0], $answers[0], $answers[0]], $answers);
        self::assertSame($list, $this->as($this->owner, 'GET', $this->guests()));
    }

    #[Test]
    public function aPausedEventBeforeItsStartKeepsTheAnswerAndRefusesAReply409EventPaused(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->reply($token, 'maybe');
        $this->lifecycle('pause');

        $page = $this->open($token);
        $this->reply($token, 'coming');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventPaused->type(), $this->last()['type'] ?? null);
        self::assertSame(['paused', false, false], [$page['phase'] ?? null, $page['started'] ?? null, $page['answersOpen'] ?? null]);
        self::assertSame('maybe', $page['guest']['reply']['answer'] ?? null);
        self::assertSame('maybe', $this->row($guest)['reply']);
    }

    #[Test]
    public function aPausedEventAfterItsStartIsStillPausedAndRefusesAReply409EventPaused(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->reply($token, 'coming');
        self::mockTime(new DateTimeImmutable(self::START)->modify('+1 hour'));
        $this->lifecycle('pause');

        $page = $this->open($token);
        $this->reply($token, 'notComing');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventPaused->type(), $this->last()['type'] ?? null);
        self::assertSame(['paused', true, false], [$page['phase'] ?? null, $page['started'] ?? null, $page['answersOpen'] ?? null]);
        self::assertSame('coming', $this->row($guest)['reply']);
    }

    #[Test]
    public function resumingBeforeTheStartOpensAnswersAgain(): void
    {
        $token = $this->token($this->add(self::ADAEZE));
        $this->lifecycle('pause');
        $this->lifecycle('resume');

        $page = $this->open($token);
        $this->reply($token, 'coming');

        self::assertSame(['live', false, true], [$page['phase'] ?? null, $page['started'] ?? null, $page['answersOpen'] ?? null]);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function aCalledOffEventRefusesAReply409EventConcluded(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->reply($token, 'coming');
        $this->lifecycle('end');

        $page = $this->open($token);
        $this->reply($token, 'notComing');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventConcluded->type(), $this->last()['type'] ?? null);
        self::assertSame(['calledOff', false, false], [$page['phase'] ?? null, $page['started'] ?? null, $page['answersOpen'] ?? null]);
        self::assertSame('coming', $this->row($guest)['reply']);
    }

    /** @return iterable<string, array{string}> */
    public static function finishes(): iterable
    {
        yield 'ended by the host after its start' => ['end'];
        yield 'past its end' => ['clock'];
        yield 'paused past its end' => ['pause'];
    }

    #[Test]
    #[DataProvider('finishes')]
    public function aFinishedEventKeepsTheAnswerAndRefusesAReply409EventConcluded(string $how): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->reply($token, 'coming');
        self::mockTime(new DateTimeImmutable(self::START)->modify('+1 hour'));

        if ('clock' !== $how) {
            $this->lifecycle($how);
        }

        self::mockTime(new DateTimeImmutable(self::START)->modify('end' === $how ? '+2 hours' : '+11 hours'));
        $page = $this->open($token);
        $this->reply($token, 'notComing');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventConcluded->type(), $this->last()['type'] ?? null);
        self::assertSame(['finished', true, false], [$page['phase'] ?? null, $page['started'] ?? null, $page['answersOpen'] ?? null]);
        self::assertSame('coming', $page['guest']['reply']['answer'] ?? null);
        self::assertSame('coming', $this->row($guest)['reply']);
    }

    #[Test]
    public function aDeletedEventADraftAndAnUnknownTokenAnswerTheSame404(): void
    {
        $deleted = $this->token($this->add(self::ADAEZE));
        $draft = $this->draft('Draft party');
        $drafted = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT link_token FROM guests WHERE event_id = :id', ['id' => $draft]));
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId, ['name' => "Amara & Tobi's wedding"]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        foreach (['page', 'reply'] as $path) {
            $answers = [];
            foreach ([Str\repeat('a', 43), $deleted, $drafted] as $token) {
                $this->anonymous('/api/guest-links/' . $path, ['token' => $token, 'answer' => 'coming']);
                $body = $this->last();
                unset($body['correlationId']);
                $answers[] = [$this->statusCode(), $body];
            }

            self::assertSame(404, $answers[0][0], $path);
            self::assertSame([$answers[0], $answers[0], $answers[0]], $answers, $path);
        }
    }

    #[Test]
    public function aReplyIsPublishedPrivatelyToThisEventsListAlone(): void
    {
        $guest = $this->add(self::ADAEZE);

        $this->reply($this->token($guest), 'coming');

        $update = self::service(RecordingHub::class)->lastOn('events/' . $this->eventId . '/guests') ?? self::fail('nothing published');
        self::assertSame(['events/' . $this->eventId . '/guests'], $update->getTopics());
        self::assertTrue($update->isPrivate());
        $viewer = $this->member('ada@ire.events', SeededRole::Member, EventRole::CanView);
        self::assertSame($this->as($viewer, 'GET', $this->guests()), Json\decode($update->getData()));
    }

    #[Test]
    public function aSubscriberWithoutGuestsReadOnThisEventIsGivenNoToken(): void
    {
        $elsewhere = $this->live('Owambe');
        $outsider = $this->member('ada@ire.events', SeededRole::Member, null);
        self::onEvent($outsider, $elsewhere, EventRole::Lead);

        $this->as($outsider, 'POST', $this->guests() . '/subscriptions');
        self::assertNotSame(200, $this->statusCode());
        self::assertArrayNotHasKey('token', $this->last());

        $this->as($outsider, 'POST', $this->guests($elsewhere) . '/subscriptions');
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function eachAnswerIsAuditedWithNoNameOrAnswer(): void
    {
        $this->reply($this->token($this->add(self::ADAEZE)), 'coming');

        $changes = self::em()->getConnection()->fetchFirstColumn('SELECT changes FROM audit_entries WHERE action = :action', ['action' => GuestAnswers::ANSWERED]);
        self::assertCount(1, $changes);
        self::assertStringNotContainsString('coming', Type\string()->coerce($changes[0]));
    }

    #[Test]
    public function thePageListsTheNamedCompanionsAndCountsEveryPlace(): void
    {
        $token = $this->token($this->add(self::ADAEZE, ['Chidi Okonkwo-Williams', null]));

        $guest = Type\shape(['places' => Type\int(), 'companions' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($this->open($token)['guest'] ?? null);

        self::assertSame(2, $guest['places']);
        self::assertCount(1, $guest['companions']);
        self::assertSame(['Chidi Okonkwo-Williams', true, false], [$guest['companions'][0]['fullName'] ?? null, $guest['companions'][0]['coming'] ?? null, $guest['companions'][0]['namedByGuest'] ?? null]);
    }

    /** @return iterable<string, array{string, bool, string, array<string, int>}> */
    public static function companionChoices(): iterable
    {
        yield 'Coming, companion left Coming' => ['coming', true, 'coming', ['accepted' => 2, 'held' => 0, 'declined' => 0]];
        yield 'Coming, companion marked Not coming' => ['coming', false, 'notComing', ['accepted' => 1, 'held' => 0, 'declined' => 1]];
        yield 'Not sure yet, companion left Coming' => ['maybe', true, 'held', ['accepted' => 0, 'held' => 1, 'declined' => 0]];
        yield 'Not sure yet, companion marked Not coming' => ['maybe', false, 'held', ['accepted' => 0, 'held' => 1, 'declined' => 0]];
        yield 'Not coming, companion left Coming' => ['notComing', true, 'held', ['accepted' => 0, 'held' => 1, 'declined' => 1]];
        yield 'Not coming, companion marked Not coming' => ['notComing', false, 'held', ['accepted' => 0, 'held' => 1, 'declined' => 1]];
    }

    /** @param array<string, int> $headcount */
    #[Test]
    #[DataProvider('companionChoices')]
    public function aCompanionIsNotComingOnlyWhenTheGuestIsComingAndUntickedThemAndTheCountsMoveWithIt(string $answer, bool $coming, string $state, array $headcount): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams']);
        $token = $this->token($guest);
        $chidi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');

        $this->answerWith($token, $answer, [['id' => $chidi, 'fullName' => 'Chidi Okonkwo-Williams', 'coming' => $coming]]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$state], $this->states($guest));
        $counts = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/headcount')['headcount']['counts'] ?? null);
        self::assertSame($headcount, Dict\select_keys($counts, Vec\keys($headcount)));
    }

    #[Test]
    public function backToComingEachCompanionIsAsTheGuestLastChose(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams', 'Nneka Okonkwo-Williams']);
        $token = $this->token($guest);
        [$chidi, $nneka] = Vec\map($this->companionsOn($token), static fn (array $one): mixed => $one['id']);
        $this->answerWith($token, 'coming', [
            ['id' => $chidi, 'fullName' => 'Chidi Okonkwo-Williams', 'coming' => true],
            ['id' => $nneka, 'fullName' => 'Nneka Okonkwo-Williams', 'coming' => false],
        ]);

        $this->reply($token, 'maybe');
        self::assertSame(['held', 'held'], $this->states($guest));

        $this->reply($token, 'coming');
        self::assertSame(['coming', 'notComing'], $this->states($guest));
    }

    /** @param array<string, int> $headcount */
    #[Test]
    #[DataProvider('companionChoices')]
    public function anUnnamedPlaceIsNotComingOnlyWhenTheGuestIsComingAndUntickedItAndTheCountsMoveWithIt(string $answer, bool $coming, string $state, array $headcount): void
    {
        $guest = $this->add(self::ADAEZE, [null]);
        $token = $this->token($guest);
        $place = $this->unnamedOn($token)[0]['id'] ?? self::fail('no place');

        $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => $answer, 'unnamed' => [['id' => $place, 'coming' => $coming]]]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$state], $this->states($guest));
        self::assertSame([[$place, $coming]], Vec\map($this->unnamedOn($token), static fn (array $one): array => [$one['id'] ?? null, $one['coming'] ?? null]));
        $counts = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/headcount')['headcount']['counts'] ?? null);
        self::assertSame($headcount, Dict\select_keys($counts, Vec\keys($headcount)));
    }

    #[Test]
    public function anUnnamedPlaceIsComingUntilTheGuestSaysOtherwiseAndBackToComingIsAsTheyLastChose(): void
    {
        $guest = $this->add(self::ADAEZE, [null, null]);
        $token = $this->token($guest);
        self::assertSame([true, true], Vec\map($this->unnamedOn($token), static fn (array $one): mixed => $one['coming'] ?? null));
        [$first, $second] = Vec\map($this->unnamedOn($token), static fn (array $one): mixed => $one['id']);

        $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => 'coming', 'unnamed' => [['id' => $first, 'coming' => true], ['id' => $second, 'coming' => false]]]);
        self::assertSame(['coming', 'notComing'], $this->states($guest));

        $this->reply($token, 'maybe');
        self::assertSame(['held', 'held'], $this->states($guest));

        $this->reply($token, 'coming');
        self::assertSame(['coming', 'notComing'], $this->states($guest));
    }

    #[Test]
    public function aNameTheGuestGivesFillsTheUnnamedPlaceItNamesAndANameWithNoPlaceIsRefused422(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams', null, null]);
        $token = $this->token($guest);
        [$second, $third] = Vec\map($this->unnamedOn($token), static fn (array $one): mixed => $one['id']);

        $this->answerWith($token, 'coming', [['fullName' => 'Nneka Okonkwo-Williams', 'coming' => true]]);

        self::assertSame(422, $this->statusCode());
        self::assertSame('noReply', $this->row($guest)['reply']);
        self::assertSame([$second, $third], Vec\map($this->unnamedOn($token), static fn (array $one): mixed => $one['id']));

        $this->answerWith($token, 'coming', [['id' => $third, 'fullName' => '  Nneka Okonkwo-Williams ', 'coming' => false]]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(
            [['Chidi Okonkwo-Williams', true, false], ['Nneka Okonkwo-Williams', false, true]],
            Vec\map($this->companionsOn($token), static fn (array $one): array => [$one['fullName'] ?? null, $one['coming'] ?? null, $one['namedByGuest'] ?? null]),
        );
        self::assertSame([$second], Vec\map($this->unnamedOn($token), static fn (array $one): mixed => $one['id']));
        self::assertSame(3, Type\shape(['places' => Type\int()], true)->coerce($this->open($token)['guest'] ?? null)['places']);
        $third = Iter\search(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->row($guest)['companions']), static fn (array $one): bool => $one['id'] === $third) ?? self::fail('no place');
        self::assertSame(['Nneka Okonkwo-Williams', true, 'notComing'], [$third['fullName'] ?? null, $third['namedByGuest'] ?? null, $third['state'] ?? null]);
    }

    #[Test]
    public function aPlaceSentAsUnnamedMustBeOneOfTheGuestsUnnamedPlacesLeftUnnamedOrNothingIsSaved422(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams', null]);
        $token = $this->token($guest);
        $chidi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');
        $place = $this->unnamedOn($token)[0]['id'] ?? self::fail('no place');
        $other = $this->unnamedOn($this->token($this->add('Bisi Adewale', [null])))[0]['id'] ?? self::fail('no place');

        $this->anonymous('/api/guest-links/reply', [
            'token' => $token,
            'answer' => 'coming',
            'companions' => [['id' => $place, 'fullName' => 'Nneka Okonkwo-Williams', 'coming' => true]],
            'unnamed' => [['id' => $place, 'coming' => false], ['id' => $chidi, 'coming' => false], ['id' => $other, 'coming' => false]],
        ]);

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(
            ['unnamed[0].id', 'unnamed[1].id', 'unnamed[2].id'],
            Vec\map(Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($this->last()['violations'] ?? null), static fn (array $one): string => $one['propertyPath']),
        );
        self::assertSame('noReply', $this->row($guest)['reply']);
        self::assertSame([[$place, true]], Vec\map($this->unnamedOn($token), static fn (array $one): array => [$one['id'] ?? null, $one['coming'] ?? null]));
        self::assertTrue($this->companionsOn($token)[0]['coming'] ?? null);
    }

    #[Test]
    public function aBlankNameAndACompanionOfAnotherGuestAreRefused422(): void
    {
        $token = $this->token($this->add(self::ADAEZE, [null]));
        $place = $this->unnamedOn($token)[0]['id'] ?? self::fail('no place');
        $other = $this->token($this->add('Bisi Adewale', ['Tunde Adewale']));
        $tunde = $this->companionsOn($other)[0]['id'] ?? self::fail('no companion');

        $this->answerWith($token, 'coming', [['id' => $place, 'fullName' => '   ', 'coming' => true]]);
        self::assertSame([422, 'companions[0].fullName'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);

        $this->answerWith($token, 'coming', [['id' => $tunde, 'fullName' => 'Mine now', 'coming' => true]]);
        self::assertSame([422, 'companions[0].id'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);
    }

    #[Test]
    public function aGuestsRenameIsNamedByTheGuestUntilTheHostChangesTheName(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo Wiliams']);
        $token = $this->token($guest);
        $chidi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');

        $this->answerWith($token, 'coming', [['id' => $chidi, 'fullName' => 'Chidi Okonkwo-Williams', 'coming' => true]]);

        $companion = $this->row($guest)['companions'][0] ?? self::fail('no companion');
        self::assertSame(['Chidi Okonkwo-Williams', true], [$companion['fullName'] ?? null, $companion['namedByGuest'] ?? null]);
        self::assertTrue($this->companionsOn($token)[0]['namedByGuest'] ?? null);

        $this->as($this->owner, 'PUT', $this->guests() . '/' . $guest, ['fullName' => self::ADAEZE, 'companions' => [['id' => $chidi, 'fullName' => 'Chidi Okonkwo-Williams']]], '"2"');
        self::assertTrue($this->row($guest)['companions'][0]['namedByGuest'] ?? null, 'the host saving the same name keeps whose it is');

        $this->as($this->owner, 'PUT', $this->guests() . '/' . $guest, ['fullName' => self::ADAEZE, 'companions' => [['id' => $chidi, 'fullName' => 'Chief Chidi Okonkwo-Williams']]], '"2"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertFalse($this->row($guest)['companions'][0]['namedByGuest'] ?? null);
    }

    #[Test]
    public function namesTheGuestGivesRaiseTheVersionSoTheHostsOpenFormCannotOverwriteThem412(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi', null]);
        $token = $this->token($guest);
        $chidi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');
        $place = $this->row($guest)['companions'][1]['id'] ?? self::fail('no place');

        $this->answerWith($token, 'coming', [['id' => $chidi, 'fullName' => 'Chidi Okonkwo-Williams', 'coming' => true], ['id' => $place, 'fullName' => 'Nneka', 'coming' => true]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->as($this->owner, 'PUT', $this->guests() . '/' . $guest, [
            'fullName' => self::ADAEZE,
            'email' => 'adaeze@example.com',
            'companions' => [['id' => $chidi, 'fullName' => 'Chidi'], ['id' => $place, 'fullName' => null]],
        ], '"1"');

        self::assertSame([412, ErrorCode::PreconditionFailed->type()], [$this->statusCode(), $this->last()['type'] ?? null], Json\encode($this->last()));
        self::assertSame(['Chidi Okonkwo-Williams', 'Nneka'], Vec\map($this->companionsOn($token), static fn (array $one): mixed => $one['fullName']));
    }

    #[Test]
    public function aGuestWithNoPlacesRepliesAsBeforeAndTheHostsNamesStayUnlessTheGuestChangesThem(): void
    {
        $alone = $this->token($this->add('Bisi Adewale'));
        $this->reply($alone, 'coming');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams']);
        $this->reply($this->token($guest), 'coming');
        self::assertSame(['Chidi Okonkwo-Williams', false], [$this->row($guest)['companions'][0]['fullName'] ?? null, $this->row($guest)['companions'][0]['namedByGuest'] ?? null]);
    }

    #[Test]
    public function aRecordedReplyCountsAsTheGuestsAndSaysWhoRecordedItAndHow(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams', null]);
        $token = $this->token($guest);
        $chidi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');
        $place = $this->unnamedOn($token)[0]['id'] ?? self::fail('no place');

        $saved = $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'companions' => [['id' => $chidi, 'coming' => true], ['id' => $place, 'coming' => false]]]);

        self::assertSame(200, $this->statusCode(), Json\encode($saved));
        self::assertSame(['coming', '2026-10-17T14:20:00+01:00', ['by' => 'Person', 'how' => 'phone']], [$saved['guest']['reply'] ?? null, $saved['guest']['repliedAt'] ?? null, $saved['guest']['replyRecorded'] ?? null]);
        self::assertSame(['by' => 'Person', 'how' => 'phone'], $this->row($guest)['replyRecorded'] ?? null);
        self::assertSame(['coming', 'notComing'], $this->states($guest));
        self::assertSame(['coming', 'Person'], [$this->open($token)['guest']['reply']['answer'] ?? null, $this->open($token)['guest']['reply']['recordedBy'] ?? null]);
        $counts = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/headcount')['headcount']['counts'] ?? null);
        self::assertSame(['accepted' => 2, 'declined' => 1], Dict\select_keys($counts, ['accepted', 'declined']));
        self::assertSame(1, self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE action = :action', ['action' => GuestAnswers::RECORDED]));
    }

    #[Test]
    public function eachCompanionCarriesTheirLastChoiceEvenWhileHeld(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams', null]);
        $token = $this->token($guest);
        $chidi = $this->companionsOn($token)[0]['id'] ?? self::fail('no companion');
        $place = $this->unnamedOn($token)[0]['id'] ?? self::fail('no place');
        $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'companions' => [['id' => $chidi, 'coming' => false], ['id' => $place, 'coming' => true]]]);
        self::assertSame([['notComing', false], ['coming', true]], $this->choices($guest));

        $this->record($guest, ['answer' => 'maybe', 'how' => 'phone']);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['held', false], ['held', true]], $this->choices($guest));
    }

    #[Test]
    public function recordingWithoutTheReplyOrHowTheyToldYouSavesNothing(): void
    {
        $guest = $this->add(self::ADAEZE);

        $this->record($guest, ['answer' => null, 'how' => null]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([['answer', 'Choose their reply.'], ['how', 'Choose how they told you.']], Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->last()['violations'] ?? null),
            static fn (array $one): array => [$one['propertyPath'] ?? null, $one['message'] ?? null],
        ));
        $this->record($guest, ['answer' => 'coming']);
        self::assertSame([422, 'how'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);
        self::assertSame(['noReply', null], [$this->row($guest)['reply'] ?? null, $this->row($guest)['replyRecorded'] ?? null]);
    }

    #[Test]
    public function theGuestsOwnReplyIsReplacedOnlyOnceConfirmedAndARecordedOneWithoutAsking(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->reply($token, 'coming');
        self::service(Connection::class)->executeStatement('UPDATE guests SET reply_source = NULL WHERE id = :id', ['id' => $guest]);

        $this->record($guest, ['answer' => 'notComing', 'how' => 'inPerson']);
        self::assertSame([409, ErrorCode::ReplyIsTheirs->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame(['coming', null], [$this->row($guest)['reply'] ?? null, $this->row($guest)['replyRecorded'] ?? null]);

        $this->record($guest, ['answer' => 'notComing', 'how' => 'inPerson', 'replace' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->record($guest, ['answer' => 'maybe', 'how' => 'other']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['maybe', ['by' => 'Person', 'how' => 'other']], [$this->row($guest)['reply'] ?? null, $this->row($guest)['replyRecorded'] ?? null]);
    }

    #[Test]
    public function recordingWithAnotherGuestsCompanionIsRefused422(): void
    {
        $guest = $this->add(self::ADAEZE);
        $other = $this->token($this->add('Bisi Adewale', ['Tunde Adewale']));
        $tunde = $this->companionsOn($other)[0]['id'] ?? self::fail('no companion');

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'companions' => [['id' => $tunde, 'coming' => true]]]);

        self::assertSame([422, 'companions[0].id'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);
        self::assertSame('noReply', $this->row($guest)['reply'] ?? null);
    }

    #[Test]
    public function theGuestAnsweringThemselvesClearsWhoRecordedIt(): void
    {
        $guest = $this->add(self::ADAEZE);
        $token = $this->token($guest);
        $this->record($guest, ['answer' => 'maybe', 'how' => 'message']);

        $this->reply($token, 'maybe');

        self::assertSame(200, $this->statusCode());
        self::assertSame(['maybe', null], [$this->row($guest)['reply'] ?? null, $this->row($guest)['replyRecorded'] ?? null]);
        self::assertNull($this->open($token)['guest']['reply']['recordedBy'] ?? null);
    }

    #[Test]
    public function recordingIsClosedAfterReplyByUnlessTheGuestWasLetChangeTheirReply(): void
    {
        $guest = $this->add(self::ADAEZE);
        self::service(Connection::class)->executeStatement("UPDATE events SET reply_by = '2026-10-16' WHERE id = :id", ['id' => $this->eventId]);

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone']);
        self::assertSame([409, ErrorCode::RepliesClosed->type()], [$this->statusCode(), $this->last()['type'] ?? null]);

        $this->as($this->owner, 'POST', $this->guests() . '/' . $guest . '/reopen-replies');
        $this->record($guest, ['answer' => 'coming', 'how' => 'phone']);
        self::assertSame([200, 'coming'], [$this->statusCode(), $this->row($guest)['reply'] ?? null]);
    }

    #[Test]
    public function aReplyRecordedForAGuestNotYetInvitedInvitesThemAndTheirCompanionsAndCountsThemStraightAway(): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams']);
        self::assertSame([2, 0], $this->invitedCounts());
        self::assertNull($this->row($guest)['invitation'] ?? null);

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone']);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['at' => '2026-10-17T14:20:00+01:00', 'how' => 'reply', 'by' => null], $this->row($guest)['invitation'] ?? null);
        self::assertSame(['coming'], $this->states($guest));
        self::assertSame([0, 2], $this->invitedCounts());

        $this->as($this->owner, 'DELETE', $this->guests() . '/' . $guest . '/invitation');
        self::assertSame([409, ErrorCode::GuestReplied->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertNotNull($this->row($guest)['invitation'] ?? null);
    }

    #[Test]
    public function onADraftNoReplyIsRecordedForAGuestNotYetInvited409(): void
    {
        $draft = $this->draft('Draft party');
        $bisi = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE event_id = :id', ['id' => $draft]));

        $this->as($this->owner, 'POST', $this->guests($draft) . '/' . $bisi . '/record-reply', ['answer' => 'coming', 'how' => 'phone']);

        self::assertSame([409, ErrorCode::EventStateInvalid->type(), 'draft'], [$this->statusCode(), $this->last()['type'] ?? null, $this->last()['phase'] ?? null]);
        $list = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->guests($draft))['guests'] ?? null);
        self::assertSame([['noReply', null]], Vec\map($list, static fn (array $row): array => [$row['reply'] ?? null, $row['invitation'] ?? null]));
    }

    #[Test]
    #[DataProvider('rolesThatCannotManage')]
    public function withoutGuestsManageNoReplyIsRecorded(EventRole $role): void
    {
        $guest = $this->add(self::ADAEZE, ['Chidi Okonkwo-Williams']);
        $viewer = $this->member('ada@ire.events', SeededRole::Member, $role);

        $this->as($viewer, 'POST', $this->guests() . '/' . $guest . '/record-reply', ['answer' => 'coming', 'how' => 'phone']);
        self::assertSame(403, $this->statusCode());
        $chidi = $this->row($guest)['companions'][0]['id'] ?? self::fail('no companion');
        $this->record(Type\string()->coerce($chidi), ['answer' => 'coming', 'how' => 'phone']);
        self::assertSame(404, $this->statusCode());
        self::assertSame('noReply', $this->row($guest)['reply'] ?? null);
    }

    /** @return iterable<string, array{EventRole}> */
    public static function rolesThatCannotManage(): iterable
    {
        yield 'Can view' => [EventRole::CanView];
        yield 'Can check guests in' => [EventRole::CanCheckIn];
    }

    /** @return iterable<string, array{?bool, bool, bool, string, array{string, list<string>, array<string, int>}}> */
    public static function households(): iterable
    {
        yield 'Everyone Coming' => [true, true, true, 'coming', ['coming', ['coming', 'coming'], ['accepted' => 3, 'maybe' => 0, 'held' => 0, 'declined' => 0]]];
        yield 'The named guest Not coming, the rest Coming' => [false, true, true, 'coming', ['coming', ['coming', 'coming'], ['accepted' => 2, 'maybe' => 0, 'held' => 0, 'declined' => 1]]];
        yield 'Only the named guest Coming' => [true, false, false, 'coming', ['coming', ['notComing', 'notComing'], ['accepted' => 1, 'maybe' => 0, 'held' => 0, 'declined' => 2]]];
        yield 'Only the unnamed place Coming' => [false, false, true, 'coming', ['coming', ['notComing', 'coming'], ['accepted' => 1, 'maybe' => 0, 'held' => 0, 'declined' => 2]]];
        yield 'Nobody Coming' => [false, false, false, 'coming', ['notComing', ['notComing', 'notComing'], ['accepted' => 0, 'maybe' => 0, 'held' => 0, 'declined' => 3]]];
        yield 'Not coming' => [false, true, true, 'notComing', ['notComing', ['notComing', 'notComing'], ['accepted' => 0, 'maybe' => 0, 'held' => 0, 'declined' => 3]]];
        yield 'Not sure yet' => [null, true, true, 'maybe', ['maybe', ['held', 'held'], ['accepted' => 0, 'maybe' => 1, 'held' => 2, 'declined' => 0]]];
    }

    /** @param array{string, list<string>, array<string, int>} $expected */
    #[Test]
    #[DataProvider('households')]
    public function aHouseholdIsComingWhileAnybodyInItIsAndEachPersonCountsByTheirOwnToggle(?bool $own, bool $named, bool $unnamed, string $answer, array $expected): void
    {
        [$reply, $states, $headcount] = $expected;
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, null], household: true);
        $token = $this->token($guest);

        $this->send($token, $answer, $own, $named, $unnamed);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $row = $this->row($guest);
        self::assertSame($reply, $row['reply'] ?? null);
        self::assertSame($states, $this->states($guest));
        self::assertSame($headcount, $this->headcount());
    }

    /** @return iterable<string, array{bool, bool, array{string, list<string>, array<string, int>}}> */
    public static function plainGuests(): iterable
    {
        yield 'Coming, the companion Coming' => [true, true, ['coming', ['coming', 'coming'], ['accepted' => 3, 'maybe' => 0, 'held' => 0, 'declined' => 0]]];
        yield 'Coming, the companions Not coming' => [false, false, ['coming', ['notComing', 'notComing'], ['accepted' => 1, 'maybe' => 0, 'held' => 0, 'declined' => 2]]];
        yield 'Not coming' => [true, true, ['notComing', ['held', 'held'], ['accepted' => 0, 'maybe' => 0, 'held' => 2, 'declined' => 1]]];
        yield 'Not sure yet' => [true, true, ['maybe', ['held', 'held'], ['accepted' => 0, 'maybe' => 1, 'held' => 2, 'declined' => 0]]];
    }

    /** @param array{string, list<string>, array<string, int>} $expected */
    #[Test]
    #[DataProvider('plainGuests')]
    public function aGuestWhoIsNotAHouseholdAnswersAsSc3779Says(bool $named, bool $unnamed, array $expected): void
    {
        [$answer, $states, $headcount] = $expected;
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, null]);

        $this->send($this->token($guest), $answer, null, $named, $unnamed);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($answer, $this->row($guest)['reply'] ?? null);
        self::assertSame($states, $this->states($guest));
        self::assertSame($headcount, $this->headcount());
    }

    #[Test]
    public function theNamedGuestsNotComingFromAGuestWhoIsNotAHouseholdIsRefused422AndNothingIsSaved(): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, null]);
        $token = $this->token($guest);
        $before = $this->row($guest);

        $body = $this->send($token, 'coming', false, true, true);

        self::assertSame(422, $this->statusCode());
        self::assertSame(ErrorCode::GuestNotHousehold->type(), $body['type'] ?? null);
        self::assertSame($before, $this->row($guest));
    }

    #[Test]
    public function thePageAndTheListSayWhoInTheHouseholdIsComing(): void
    {
        $guest = $this->chief();
        $token = $this->token($guest);

        $page = Type\dict(Type\string(), Type\mixed())->coerce($this->open($token)['guest'] ?? null);
        self::assertSame([true, false, 3], [$page['household'] ?? null, $page['coming'] ?? null, $page['places'] ?? null]);
        $row = $this->row($guest);
        self::assertSame(['coming', true, false], [$row['reply'] ?? null, $row['invitedAsHousehold'] ?? null, $row['coming'] ?? null]);
        self::assertSame(['accepted' => 3, 'maybe' => 0, 'held' => 0, 'declined' => 1], $this->headcount());
    }

    #[Test]
    public function theSwitchIsOffByDefaultAndCannotBeOnWithoutAPlace(): void
    {
        self::assertFalse($this->row($this->add('Bisi Adewale', [self::IFEOMA]))['invitedAsHousehold'] ?? null);
        self::assertFalse($this->row($this->add('Femi Adewale', [], household: true))['invitedAsHousehold'] ?? null);
    }

    #[Test]
    public function turningItOnOverNotComingMakesEveryoneNotComingAndNobodyHeld(): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, null]);
        $this->send($this->token($guest), 'notComing', null, true, true);
        self::assertSame(['accepted' => 0, 'maybe' => 0, 'held' => 2, 'declined' => 1], $this->headcount());

        $this->edit($guest, [self::IFEOMA, null], household: true);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['notComing', 'notComing'], $this->states($guest));
        self::assertSame(['accepted' => 0, 'maybe' => 0, 'held' => 0, 'declined' => 3], $this->headcount());

        $this->edit($guest, [self::IFEOMA, null], household: false);

        self::assertSame(['held', 'held'], $this->states($guest));
        self::assertSame(['accepted' => 0, 'maybe' => 0, 'held' => 2, 'declined' => 1], $this->headcount());
    }

    #[Test]
    public function turningItOnOverComingKeepsEachToggleAndOffKeepsTheReply(): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, null]);
        $this->send($this->token($guest), 'coming', null, false, true);

        $this->edit($guest, [self::IFEOMA, null], household: true);
        self::assertSame(['coming', true, true], [$this->row($guest)['reply'] ?? null, $this->row($guest)['invitedAsHousehold'] ?? null, $this->row($guest)['coming'] ?? null]);
        self::assertSame(['notComing', 'coming'], $this->states($guest));

        $this->edit($guest, [self::IFEOMA, null], household: false);
        self::assertSame(['coming', false], [$this->row($guest)['reply'] ?? null, $this->row($guest)['invitedAsHousehold'] ?? null]);
        self::assertSame(['accepted' => 2, 'maybe' => 0, 'held' => 0, 'declined' => 1], $this->headcount());
    }

    /** @return iterable<string, array{?string}> */
    public static function unsettledReplies(): iterable
    {
        yield 'Not sure yet' => ['maybe'];
        yield 'No reply' => [null];
    }

    #[Test]
    #[DataProvider('unsettledReplies')]
    public function turningItOnAndOffOverAnUnsettledReplyKeepsTheReplyAndTheCompanionsHeld(?string $answer): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, null]);
        $this->as($this->owner, 'PUT', $this->guests() . '/' . $guest . '/invitation', ['how' => 'inPerson']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        if (null !== $answer) {
            $this->send($this->token($guest), $answer, null, true, true);
        }
        $headcount = $this->headcount();

        $this->edit($guest, [self::IFEOMA, null], household: true);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$answer ?? 'noReply', true], [$this->row($guest)['reply'] ?? null, $this->row($guest)['invitedAsHousehold'] ?? null]);
        self::assertSame(['held', 'held'], $this->states($guest));
        self::assertSame($headcount, $this->headcount());

        $this->edit($guest, [self::IFEOMA, null], household: false);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$answer ?? 'noReply', false], [$this->row($guest)['reply'] ?? null, $this->row($guest)['invitedAsHousehold'] ?? null]);
        self::assertSame(['held', 'held'], $this->states($guest));
        self::assertSame($headcount, $this->headcount());
    }

    /** @return iterable<string, array{list<?string>, ?bool, string, bool}> */
    public static function refusals(): iterable
    {
        yield 'the switch off' => [[self::IFEOMA, self::KAMSI, null], false, 'invitedAsHousehold', false];
        yield 'places to 0' => [[], true, 'companions', false];
        yield 'places to 0, from a save without the switch' => [[], null, 'companions', false];
        yield 'fewer places, taking the unnamed place that is the last on Coming' => [[self::IFEOMA, self::KAMSI], true, 'companions', true];
        yield 'fewer places, taking the last on Coming, from a save without the switch' => [[self::IFEOMA, self::KAMSI], null, 'companions', true];
        yield 'Remove on the last companion on Coming' => [[self::KAMSI, null], true, 'companions', false];
        yield 'Remove on the last companion on Coming, from a save without the switch' => [[self::KAMSI, null], null, 'companions', false];
    }

    /** @param list<?string> $companions */
    #[Test]
    #[DataProvider('refusals')]
    public function inTheChiefCaseAChangeThatWouldLeaveNobodyComingIsRefused422AndNothingIsSaved(array $companions, ?bool $household, string $path, bool $onlyUnnamed): void
    {
        $guest = $this->chief(everyoneElse: false, onlyUnnamed: $onlyUnnamed);
        $before = $this->row($guest);

        $this->edit($guest, $companions, $household);
        $body = $this->last();

        self::assertSame(422, $this->statusCode(), Json\encode($body));
        self::assertSame([['propertyPath' => $path, 'message' => self::HOUSEHOLD_REFUSAL]], Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($body['violations'] ?? null),
            static fn (array $one): array => ['propertyPath' => $one['propertyPath'] ?? null, 'message' => $one['message'] ?? null],
        ));
        self::assertSame($before, $this->row($guest));
    }

    #[Test]
    public function inTheChiefCaseAChangeThatLeavesSomebodyComingWorks(): void
    {
        $guest = $this->chief();

        $this->edit($guest, [self::IFEOMA, self::KAMSI], household: null);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['coming', 'coming'], $this->states($guest));
        self::assertSame(['accepted' => 2, 'maybe' => 0, 'held' => 0, 'declined' => 1], $this->headcount());
    }

    #[Test]
    public function recordingComingOnAHouseholdRecordsTheNamedGuestComingAndClearsTheChiefCase(): void
    {
        $guest = $this->chief();
        $ids = Vec\map($this->companionsOf($guest), static fn (array $one): mixed => $one['id']);

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'replace' => true, 'companions' => Vec\map($ids, static fn (mixed $id): array => ['id' => $id, 'coming' => true])]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['coming', true], [$this->row($guest)['reply'] ?? null, $this->row($guest)['coming'] ?? null]);
        self::assertSame(['accepted' => 4, 'maybe' => 0, 'held' => 0, 'declined' => 0], $this->headcount());

        $this->edit($guest, [self::IFEOMA, self::KAMSI, null], household: false);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return iterable<string, array{bool, bool, array<string, int>}> */
    public static function householdTicks(): iterable
    {
        yield 'everybody' => [true, true, ['accepted' => 4, 'maybe' => 0, 'held' => 0, 'declined' => 0]];
        yield 'the Chief case' => [false, true, ['accepted' => 3, 'maybe' => 0, 'held' => 0, 'declined' => 1]];
        yield 'only the named guest' => [true, false, ['accepted' => 1, 'maybe' => 0, 'held' => 0, 'declined' => 3]];
    }

    /** @param array<string, int> $headcount */
    #[Test]
    #[DataProvider('householdTicks')]
    public function recordingComingOnAHouseholdRecordsEachPersonByTheirToggle(bool $own, bool $others, array $headcount): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, self::KAMSI, null], household: true);
        $ids = Vec\map($this->companionsOf($guest), static fn (array $one): mixed => $one['id']);

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'coming' => $own, 'companions' => Vec\map($ids, static fn (mixed $id): array => ['id' => $id, 'coming' => $others])]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['coming', $own], [$this->row($guest)['reply'] ?? null, $this->row($guest)['coming'] ?? null]);
        self::assertSame($headcount, $this->headcount());
    }

    #[Test]
    public function recordingComingWithNobodyInAHouseholdTickedIsRefused(): void
    {
        $guest = $this->chief();
        $ids = Vec\map($this->companionsOf($guest), static fn (array $one): mixed => $one['id']);

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'replace' => true, 'coming' => false, 'companions' => Vec\map($ids, static fn (mixed $id): array => ['id' => $id, 'coming' => false])]);

        self::assertSame(422, $this->statusCode());
        self::assertSame('companions', $this->last()['violations'][0]['propertyPath'] ?? null);
        self::assertSame('Tick who is coming, or choose Not coming.', $this->last()['violations'][0]['message'] ?? null);
        self::assertSame(['coming', false], [$this->row($guest)['reply'] ?? null, $this->row($guest)['coming'] ?? null]);
        self::assertSame(['accepted' => 3, 'maybe' => 0, 'held' => 0, 'declined' => 1], $this->headcount());
    }

    #[Test]
    public function recordingTheNamedGuestsToggleOnAGuestWhoIsNotAHouseholdIsRefused(): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA]);

        $this->record($guest, ['answer' => 'coming', 'how' => 'phone', 'coming' => false]);

        self::assertSame(422, $this->statusCode());
        self::assertSame('noReply', $this->row($guest)['reply'] ?? null);
    }

    /** @return iterable<string, array{string, array<string, int>}> */
    public static function recorded(): iterable
    {
        yield 'Not coming' => ['notComing', ['accepted' => 0, 'maybe' => 0, 'held' => 0, 'declined' => 4]];
        yield 'Not sure yet' => ['maybe', ['accepted' => 0, 'maybe' => 1, 'held' => 3, 'declined' => 0]];
    }

    /** @param array<string, int> $headcount */
    #[Test]
    #[DataProvider('recorded')]
    public function recordingNotComingOrNotSureYetRecordsTheHouseholdsReply(string $answer, array $headcount): void
    {
        $guest = $this->chief();

        $this->record($guest, ['answer' => $answer, 'how' => 'phone', 'replace' => true]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($answer, $this->row($guest)['reply'] ?? null);
        self::assertSame($headcount, $this->headcount());
    }

    #[Test]
    #[DataProvider('rolesThatCannotManage')]
    public function withoutGuestsManageTheSwitchIsNotChanged(EventRole $role): void
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA]);
        $viewer = $this->member('ada@ire.events', SeededRole::Member, $role);
        $this->as($this->owner, 'GET', $this->guests() . '/' . $guest);
        $etag = (string) $this->client->getResponse()->headers->get('ETag');

        $this->as($viewer, 'PUT', $this->guests() . '/' . $guest, ['fullName' => self::ADAEZE, 'companions' => [['id' => $this->companionsOf($guest)[0]['id'] ?? null, 'fullName' => self::IFEOMA]], 'invitedAsHousehold' => true], $etag);

        self::assertSame(403, $this->statusCode());
        self::assertFalse($this->row($guest)['invitedAsHousehold'] ?? null);
    }

    #[Test]
    public function inTheChiefCaseTheExportReadsTheNamedGuestNotComing(): void
    {
        $guest = $this->chief();

        $this->as($this->owner, 'POST', $this->guests() . '/export', ['format' => 'csv', 'scope' => 'all', 'people' => [$guest]]);
        $csv = (string) $this->client->getResponse()->getContent();
        self::assertSame(200, $this->statusCode(), $csv);
        $adaeze = Iter\search(Str\split($csv, "\n"), static fn (string $line): bool => Str\starts_with(Str\trim_left($line, "\u{FEFF}\""), self::ADAEZE));
        self::assertStringContainsString('Not coming', $adaeze ?? self::fail($csv));
    }

    #[Test]
    public function inTheChiefCaseTheAssistantReadsTheNamedGuestNotComingAndTheHouseholdComing(): void
    {
        $guest = $this->chief();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');

        $replies = Vec\map(self::service(GuestRows::class)->of($event, false, false), static fn (AssistantGuest $row): array => [$row->id->toRfc4122(), $row->reply]);

        self::assertSame([
            [$guest, GuestReply::NotComing],
            ...Vec\map($this->companionsOf($guest), static fn (array $one): array => [$one['id'] ?? null, GuestReply::Coming]),
        ], $replies);
    }

    /** @param bool $onlyUnnamed with $everyoneElse off, the unnamed place is the one left on Coming rather than Ifeoma */
    private function chief(bool $everyoneElse = true, bool $onlyUnnamed = false): string
    {
        $guest = $this->add(self::ADAEZE, [self::IFEOMA, self::KAMSI, null], household: true);
        $token = $this->token($guest);

        $this->anonymous('/api/guest-links/reply', [
            'token' => $token,
            'answer' => 'coming',
            'coming' => false,
            'companions' => Vec\map($this->companionsOn($token), static fn (array $one): array => ['id' => $one['id'] ?? null, 'fullName' => $one['fullName'] ?? null, 'coming' => $everyoneElse || !$onlyUnnamed && self::IFEOMA === $one['fullName']]),
            'unnamed' => Vec\map($this->unnamedOn($token), static fn (array $one): array => ['id' => $one['id'] ?? null, 'coming' => $everyoneElse || $onlyUnnamed]),
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $guest;
    }

    /** @return array<string, mixed> */
    private function send(#[SensitiveParameter] string $token, string $answer, ?bool $own, bool $named, bool $unnamed): array
    {
        $companions = $this->companionsOn($token);
        $places = $this->unnamedOn($token);

        return $this->anonymous('/api/guest-links/reply', [
            'token' => $token,
            'answer' => $answer,
            ...null === $own ? [] : ['coming' => $own],
            ...'maybe' === $answer ? [] : [
                'companions' => Vec\map($companions, static fn (array $one): array => ['id' => $one['id'] ?? null, 'fullName' => $one['fullName'] ?? null, 'coming' => $named]),
                'unnamed' => Vec\map($places, static fn (array $one): array => ['id' => $one['id'] ?? null, 'coming' => $unnamed]),
            ],
        ]);
    }

    /** @param list<?string> $companions */
    private function edit(string $guest, array $companions, ?bool $household): void
    {
        $this->as($this->owner, 'GET', $this->guests() . '/' . $guest);
        $etag = (string) $this->client->getResponse()->headers->get('ETag');
        $existing = $this->companionsOf($guest);
        $unnamed = Vec\values(Vec\filter($existing, static fn (array $one): bool => null === ($one['fullName'] ?? null)));
        $used = 0;

        $body = Vec\map($companions, static function (?string $name) use ($existing, $unnamed, &$used): array {
            $was = null === $name ? $unnamed[$used++] ?? null : Iter\search($existing, static fn (array $one): bool => $name === ($one['fullName'] ?? null));

            return null === $was ? ['fullName' => $name] : ['id' => $was['id'] ?? null, 'fullName' => $name];
        });

        $this->as($this->owner, 'PUT', $this->guests() . '/' . $guest, [
            'fullName' => self::ADAEZE,
            'companions' => $body,
            ...null === $household ? [] : ['invitedAsHousehold' => $household],
        ], $etag);
    }

    /** @return array<string, int> */
    private function headcount(): array
    {
        $counts = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/headcount')['headcount']['counts'] ?? null);

        return Type\dict(Type\string(), Type\int())->coerce(Dict\select_keys($counts, ['accepted', 'maybe', 'held', 'declined']));
    }

    /** @return list<array<string, mixed>> */
    private function companionsOf(string $guest): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->row($guest)['companions'] ?? null);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function record(string $guest, array $body): array
    {
        return $this->as($this->owner, 'POST', $this->guests() . '/' . $guest . '/record-reply', $body);
    }

    /** @return list<array<string, mixed>> */
    private function companionsOn(#[SensitiveParameter] string $token): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->open($token)['guest']['companions'] ?? null);
    }

    /** @return list<array<string, mixed>> */
    private function unnamedOn(#[SensitiveParameter] string $token): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->open($token)['guest']['unnamed'] ?? null);
    }

    /** @return array{mixed, mixed} the event's Not yet invited and invited, from sc-99's headcount */
    private function invitedCounts(): array
    {
        $counts = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/headcount')['headcount']['counts'] ?? null);

        return [$counts['notYetInvited'] ?? null, $counts['invited'] ?? null];
    }

    /** @return list<array{mixed, mixed}> */
    private function choices(string $guest): array
    {
        return Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->row($guest)['companions']), static fn (array $one): array => [$one['state'] ?? null, $one['coming'] ?? null]);
    }

    /** @return list<mixed> */
    private function states(string $guest): array
    {
        return Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->row($guest)['companions']), static fn (array $one): mixed => $one['state']);
    }

    /**
     * @param list<array<string, mixed>> $companions
     *
     * @return array<string, mixed>
     */
    private function answerWith(#[SensitiveParameter] string $token, string $answer, array $companions): array
    {
        return $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => $answer, 'companions' => $companions]);
    }

    /** @param list<?string> $companions */
    private function add(string $name, array $companions = [], bool $household = false): string
    {
        $body = $this->as($this->owner, 'POST', $this->guests(), [
            'fullName' => $name,
            'companions' => Vec\map($companions, static fn (?string $companion): array => ['fullName' => $companion]),
            ...$household ? ['invitedAsHousehold' => true] : [],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    /** @return array<string, mixed> */
    private function row(string $guest): array
    {
        $list = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->guests())['guests'] ?? null);

        return Iter\search($list, static fn (array $row): bool => $row['id'] === $guest) ?? self::fail('no such guest');
    }

    private function token(string $guest): string
    {
        $body = $this->as($this->owner, 'GET', $this->guests() . '/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token');
    }

    /** @return array<string, mixed> */
    private function open(#[SensitiveParameter] string $token): array
    {
        return $this->anonymous('/api/guest-links/page', ['token' => $token]);
    }

    /** @return array<string, mixed> */
    private function reply(#[SensitiveParameter] string $token, string $answer): array
    {
        return $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => $answer]);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function anonymous(string $path, #[SensitiveParameter] array $body): array
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));

        return $this->last();
    }

    private function lifecycle(string $action): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/' . $action);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function draft(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        $this->as($this->owner, 'POST', $this->guests($id), ['fullName' => 'Bisi Adewale', 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function live(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function guests(?string $eventId = null): string
    {
        return '/api/events/' . ($eventId ?? $this->eventId) . '/guests';
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->eventId, $on);
        }

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw || !Str\starts_with($raw, '{') ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
