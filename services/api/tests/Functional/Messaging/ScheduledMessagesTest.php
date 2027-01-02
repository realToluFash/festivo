<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MailProviderReport;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-3963: the ten seconds after Send, a message set for Later, and what a paused, finished or deleted event does to one. */
final class ScheduledMessagesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NOW = '2026-11-21T13:20:00+00:00';

    private const string LATER = '2026-11-25T09:00:00+00:00';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    #[Test]
    public function sendWaitsTenSecondsAndQueuesNothingUntilTheyEnd(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame([], $sent['queued']);
        self::assertSame(0, $this->deliveryCount());
        self::assertSame('countdown', $this->shown($this->id($sent))['state']);
        self::assertSame(['email'], $this->shown($this->id($sent))['toldBy'] ?? null);

        $this->startCountdown($this->id($sent));
        self::assertSame('2026-11-21T13:20:10+00:00', $this->shown($this->id($sent))['sendsAt']);

        $this->work();
        self::assertSame(0, $this->deliveryCount());

        $this->at('2026-11-21T13:20:12+00:00');
        self::assertSame(0, $this->deliveryCount());

        $this->at('2026-11-21T13:20:13+00:00');

        self::assertSame(1, $this->deliveryCount());
        self::assertSame('sent', $this->shown($this->id($sent))['state']);
        self::assertSame(1, $this->shown($this->id($sent))['check']['toldByEmail'] ?? null);
    }

    /** @return iterable<string, array{string, string, string, string}> */
    public static function ends(): iterable
    {
        yield 'midnight counts through the day before' => ['Europe/London', '2027-06-12 16:00:00', '2027-06-14 00:00:00', '2027-06-13'];
        yield 'midnight after one day is that day' => ['Europe/London', '2027-06-12 16:00:00', '2027-06-13 00:00:00', '2027-06-12'];
        yield 'a minute past midnight counts the new day' => ['Europe/London', '2027-06-12 16:00:00', '2027-06-14 00:01:00', '2027-06-14'];
        yield 'the first instant of a day whose clocks skip midnight' => ['America/Santiago', '2027-09-03 18:00:00', '2027-09-05 01:00:00', '2027-09-04'];
    }

    /** sc-220073 */
    #[Test]
    #[DataProvider('ends')]
    public function aSentMessageKeepsTheDaysItsEventHadWhenItWent(string $zone, string $startsAt, string $endsAt, string $lastDay): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->moveEvent('Africa/Lagos', '2027-06-01 16:00:00', '2027-06-01 23:00:00');
        $waiting = $this->id($this->send(['audience' => 'all', 'message' => 'Later.', 'goes' => 'countdown']));
        $this->moveEvent($zone, $startsAt, $endsAt);
        $atOnce = $this->id($this->send(['audience' => 'all', 'message' => 'Now.']));
        $this->at('2026-11-21T13:21:00+00:00');
        $this->moveEvent('Africa/Lagos', '2027-10-01 16:00:00', '2027-10-03 12:00:00');

        $days = ['firstDay' => new DateTimeImmutable($startsAt)->format('Y-m-d'), 'lastDay' => $lastDay, 'timeZone' => $zone];
        self::assertEquals([$waiting => $days, $atOnce => $days], $this->daysOnPage($guest));
    }

    /** sc-134137: the ten seconds run from when the host's page shows the countdown, however long Soirely's answer took to reach it. */
    #[Test]
    public function theTenSecondsRunFromWhenThePageShowsTheCountdown(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        $this->at('2026-11-21T13:20:03+00:00');
        self::assertSame('2026-11-21T13:20:13+00:00', $this->startCountdown($this->id($sent)));
        self::assertSame('2026-11-21T13:20:13+00:00', $this->shown($this->id($sent))['sendsAt']);

        $this->at('2026-11-21T13:20:15+00:00');
        self::assertSame([0, 'countdown'], [$this->deliveryCount(), $this->shown($this->id($sent))['state']]);

        $this->at('2026-11-21T13:20:16+00:00');
        self::assertSame([1, 'sent'], [$this->deliveryCount(), $this->shown($this->id($sent))['state']]);
    }

    /** qa6's #158342: a Cancel pressed at "Sending in 1…" reaches Soirely after the page's countdown has ended, once the network, the phone and Soirely have each taken their time. */
    #[Test]
    public function aCancelReachingSoirelyJustAfterTheCountdownEndedStillSendsNothing(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);
        $this->at('2026-11-21T13:20:02+00:00');
        self::assertSame('2026-11-21T13:20:12+00:00', $this->startCountdown($this->id($sent)));

        $this->at('2026-11-21T13:20:14.800+00:00');
        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($sent) . '/countdown');
        self::assertSame(204, $this->statusCode());

        $this->at('2026-11-21T13:20:30+00:00');
        self::assertSame(0, $this->deliveryCount());
    }

    /** sc-182578: the app's list reads a follow-up's Cancel from the list itself, so the cancelled follow-up leaves it and the original's row is the conversation again. */
    #[Test]
    public function aCancelledFollowUpLeavesTheListToItsOriginal(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $original = $this->id($this->send(['audience' => 'all', 'message' => 'Dinner at seven.']));
        $followUp = $this->id($this->send(['audience' => 'all', 'message' => 'And parking.', 'follows' => $original, 'goes' => 'countdown']));
        $this->startCountdown($followUp);

        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $followUp . '/countdown');
        self::assertSame(204, $this->statusCode());

        self::em()->clear();
        $rows = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages'] ?? null);
        self::assertSame([[$original, null]], Vec\map($rows, static fn (array $row): array => [$row['id'], $row['follows']]));
    }

    /** sc-134137: due_at keeps whole seconds, so a countdown shown part way through one goes at the next, never the one before. */
    #[Test]
    public function aCountdownShownPartWayThroughASecondKeepsAllTenSeconds(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        $this->at('2026-11-21T13:20:03.590+00:00');
        self::assertSame('2026-11-21T13:20:14+00:00', $this->startCountdown($this->id($sent)));

        $this->at('2026-11-21T13:20:13.590+00:00');
        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($sent) . '/countdown');

        self::assertSame([204, 0], [$this->statusCode(), $this->deliveryCount()]);
    }

    #[Test]
    public function aCountdownShownAgainNeverGoesLater(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        $this->at('2026-11-21T13:20:02+00:00');
        $this->startCountdown($this->id($sent));
        $this->at('2026-11-21T13:20:06+00:00');

        self::assertSame('2026-11-21T13:20:12+00:00', $this->startCountdown($this->id($sent)));
    }

    /** Decided, 12 Dec, on qa6's #158345: a countdown Soirely hears of more than ten seconds after the press still runs its whole ten seconds from then, and a report again never moves them. */
    #[Test]
    public function aCountdownShownLateStillRunsItsWholeTenSeconds(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        $this->at('2026-11-21T13:20:15+00:00');
        self::assertSame('2026-11-21T13:20:25+00:00', $this->startCountdown($this->id($sent)));

        $this->at('2026-11-21T13:20:18+00:00');
        self::assertSame('2026-11-21T13:20:25+00:00', $this->startCountdown($this->id($sent)));
        self::assertSame('2026-11-21T13:20:25+00:00', $this->shown($this->id($sent))['sendsAt']);

        $this->at('2026-11-21T13:20:27+00:00');
        self::assertSame(0, $this->deliveryCount());

        $this->at('2026-11-21T13:20:28+00:00');
        self::assertSame(1, $this->deliveryCount());
    }

    /** A Send now again after a Cancel starts its own countdown, not the one the first Send now's page reported. */
    #[Test]
    public function aSendNowAgainAfterACancelRunsItsOwnTenSeconds(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        $path = $this->messages() . '/' . $this->id($sent);
        $this->as($this->owner, 'POST', $path . '/send-now');
        $this->startCountdown($this->id($sent));
        $this->as($this->owner, 'DELETE', $path . '/countdown');

        $this->at('2026-11-21T13:20:30+00:00');
        $again = $this->as($this->owner, 'POST', $path . '/send-now');
        self::assertSame(['2026-11-21T13:20:50+00:00', null], [$again['sendsAt'] ?? null, $this->shown($this->id($sent))['countdownShownAt']]);
        self::assertEquals($this->shown($this->id($sent)), $again['message'] ?? null, 'its answer is the message as a read gives it, so the page shows its countdown from the answer');

        $this->at('2026-11-21T13:20:32+00:00');
        self::assertSame('2026-11-21T13:20:42+00:00', $this->startCountdown($this->id($sent)));
    }

    /** A page closed before it showed the countdown never cancels the message (sc-3963): it goes twenty seconds after the press. */
    #[Test]
    public function aMessageNoPageShowedGoesTwentySecondsAfterThePress(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        self::assertSame('2026-11-21T13:20:20+00:00', $sent['goesAt']);
        self::assertEquals($this->shown($this->id($sent)), $sent['message'] ?? null, 'its answer is the message as a read gives it, so the page shows its countdown from the answer');
        self::assertSame($this->shown($this->id($sent))['sentAt'], $sent['sentAt']);

        $this->at('2026-11-21T13:20:19+00:00');
        self::assertSame(0, $this->deliveryCount());

        $this->at('2026-11-21T13:20:20+00:00');
        self::assertSame(1, $this->deliveryCount());
    }

    /** sc-134137: the twenty seconds run from the press the page says, not from when its send reached Soirely over a slow network. */
    #[Test]
    public function aMessageNoPageShowedGoesTwentySecondsAfterThePressThePageSays(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown', 'pressedAt' => '2026-11-21T13:19:56.500Z']);

        self::assertSame('2026-11-21T13:20:16+00:00', $sent['goesAt']);

        $this->at('2026-11-21T13:20:15+00:00');
        self::assertSame(0, $this->deliveryCount());

        $this->at('2026-11-21T13:20:17+00:00');
        self::assertSame(1, $this->deliveryCount());
    }

    /** @return iterable<string, array{string, string}> */
    public static function pressesOutOfReach(): iterable
    {
        yield 'later than Soirely\'s now' => ['2026-11-21T13:20:05+00:00', '2026-11-21T13:20:20+00:00'];
        yield 'more than ten seconds back' => ['2026-11-21T13:19:30+00:00', '2026-11-21T13:20:10+00:00'];
        yield 'not a time' => ['just now', '2026-11-21T13:20:20+00:00'];
        yield 'nine seconds back, still twenty from the press' => ['2026-11-21T13:19:51+00:00', '2026-11-21T13:20:11+00:00'];
    }

    /** A page's clock is never trusted past now, nor to take the ten seconds themselves. */
    #[Test]
    #[DataProvider('pressesOutOfReach')]
    public function aPressOutOfReachGoesNoLaterThanTwentySecondsFromNowNorSoonerThanTen(string $pressedAt, string $goesAt): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown', 'pressedAt' => $pressedAt]);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame($goesAt, $sent['goesAt']);
    }

    #[Test]
    public function sendNowGoesTwentySecondsAfterThePressThePageSays(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);

        $now = $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/send-now', ['pressedAt' => '2026-11-21T13:19:57+00:00']);

        self::assertSame('2026-11-21T13:20:17+00:00', $now['sendsAt'] ?? null);
    }

    #[Test]
    public function cancelInTheLastSecondOfACountdownShownLateSendsNothing(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);
        $this->at('2026-11-21T13:20:03+00:00');
        $this->startCountdown($this->id($sent));

        $this->at('2026-11-21T13:20:12+00:00');
        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($sent) . '/countdown');
        self::assertSame(204, $this->statusCode());

        $this->at('2026-11-21T13:20:30+00:00');
        self::assertSame(0, $this->deliveryCount());
    }

    #[Test]
    public function aCountdownThatHasEndedCannotBeShown(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $cancelled = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);
        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($cancelled) . '/countdown');
        $gone = $this->send(['audience' => 'all', 'message' => 'Dinner at eight.', 'goes' => 'countdown']);
        $this->at('2026-11-21T13:20:20+00:00');

        $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($cancelled) . '/countdown');
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($gone) . '/countdown');
        self::assertSame(409, $this->statusCode());
    }

    #[Test]
    public function theHeadCountsTheCheckInTheTenSecondsAndTheRecordOnceItHasGone(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', 'kemi@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner at seven.', 'goes' => 'countdown']);

        self::assertSame(2, $this->shown($this->id($sent))['people']);

        $this->at('2026-11-21T13:20:21+00:00');

        self::assertSame(2, $this->shown($this->id($sent))['people']);
        self::assertSame(2, $this->row($this->id($sent))['deliveries']);
    }

    #[Test]
    public function oneGuestCountsOne(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello']);

        self::assertSame(1, $this->shown($this->id($sent))['people']);
        self::assertNull($this->row($this->id($sent))['people']);
    }

    #[Test]
    public function aLaterMessageCountsWhoMatchesWhileScheduledAndWhoItWentToOnceItHasGone(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'later', 'at' => self::LATER]);

        self::assertSame(1, $this->shown($this->id($sent))['people']);

        $this->add('Kemi Bello', 'kemi@example.test');

        self::assertSame(2, $this->shown($this->id($sent))['people']);

        $this->add('Tunde Okafor', 'tunde@example.test');
        $this->at(self::LATER);

        self::assertSame('sent', $this->shown($this->id($sent))['state']);
        self::assertSame(3, $this->shown($this->id($sent))['people']);

        $this->add('Bisi Ade', 'bisi@example.test');

        self::assertSame(3, $this->shown($this->id($sent))['people']);
    }

    #[Test]
    public function aMessageThatNeverWentHasNoCount(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $cancelled = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'later', 'at' => self::LATER]);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($cancelled) . '/cancel');
        $nobody = $this->send(['audience' => 'all', 'message' => 'Hello again', 'goes' => 'later', 'at' => self::LATER]);
        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE id = :id', ['id' => $emeka]);

        $this->at(self::LATER);

        self::assertSame(['cancelled', null], [$this->shown($this->id($cancelled))['state'], $this->shown($this->id($cancelled))['people']]);
        self::assertSame(['nobody_matched', null], [$this->shown($this->id($nobody))['state'], $this->shown($this->id($nobody))['people']]);
    }

    #[Test]
    public function cancelInTheTenSecondsSendsNothingAndLeavesNoMessage(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Oops', 'goes' => 'countdown']);

        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($sent) . '/countdown');

        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
        $this->at('2026-11-21T13:20:30+00:00');
        self::assertSame(0, $this->deliveryCount());
        self::assertSame(0, $this->messageCount());
    }

    #[Test]
    public function cancelOnceItHasGoneIsRefusedAsSent(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'countdown']);
        $this->at('2026-11-21T13:20:21+00:00');

        $refused = $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($sent) . '/countdown');

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('sent', $refused['state'] ?? null);
        self::assertSame(1, $this->deliveryCount());
    }

    #[Test]
    public function aMessageGoesToWhoeverMatchesWhenTheTenSecondsEnd(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'countdown']);
        $this->add('Kemi Bello', 'kemi@example.test');

        $this->at('2026-11-21T13:20:21+00:00');

        self::assertSame(['Emeka Nwosu', 'Kemi Bello'], $this->names($this->id($sent)));
    }

    #[Test]
    public function oneThatMatchesNobodyWhenItGoesSendsNothingAndSaysSo(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'later', 'at' => self::LATER]);
        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE id = :id', ['id' => $emeka]);

        $this->at(self::LATER);

        $shown = $this->shown($this->id($sent));
        self::assertSame('nobody_matched', $shown['state']);
        self::assertSame(self::LATER, $shown['endedAt']);
        self::assertSame(0, $this->deliveryCount());
    }

    #[Test]
    public function laterSavesAtOnceWithNoTenSecondsAndGoesAtItsTime(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'See you soon', 'goes' => 'later', 'at' => self::LATER]);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $shown = $this->shown($this->id($sent));
        self::assertSame('scheduled', $shown['state']);
        self::assertSame(self::LATER, $shown['goesAt']);
        self::assertFalse($shown['paused']);

        $this->at('2026-11-25T08:59:00+00:00');
        self::assertSame(0, $this->deliveryCount());

        $this->at(self::LATER);
        self::assertSame(1, $this->deliveryCount());
        self::assertSame('sent', $this->shown($this->id($sent))['state']);
    }

    #[Test]
    public function laterUsesTheSameStopListAsTheCheck(): void
    {
        $this->add('Ada Bello', 'ada@example.test');
        $this->add('Kemi Ade', 'kemi@example.test');
        self::service(EmailSuppressions::class)->suppress('ada@example.test', MailProviderReport::Bounced);
        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);
        self::assertSame([2, 1], [$check['people'], $check['toldByEmail']]);

        $sent = $this->send(['audience' => 'all', 'message' => 'See you soon', 'goes' => 'later', 'at' => self::LATER]);
        $this->at(self::LATER);

        $rows = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->shown($this->id($sent))['deliveries']);
        self::assertSame(
            [['Ada Bello', 'not_sent', 'bouncing'], ['Kemi Ade', 'sent', null]],
            Vec\sort(Vec\map($rows, static fn (array $row): array => [$row['name'], $row['state'], $row['reason']])),
        );
    }

    #[Test]
    public function aScheduledMessageToChosenGuestsNamesThemBeforeItGoes(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', 'kemi@example.test');

        $sent = $this->send(['audience' => 'chosen', 'guestIds' => [$emeka], 'message' => 'Just you', 'goes' => 'later', 'at' => self::LATER]);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $shown = $this->shown($this->id($sent));
        self::assertSame([[$emeka], []], [$shown['guestIds'], $shown['deliveries']]);
    }

    /** @return iterable<string, array{string, string}> */
    public static function badTimes(): iterable
    {
        yield 'less than 5 minutes ahead' => ['2026-11-21T13:24:00+00:00', 'later_too_soon'];
        yield 'after the event ends' => ['2030-11-15T02:00:00+01:00', 'later_after_end'];
    }

    #[Test]
    #[DataProvider('badTimes')]
    public function laterTakesATimeAtLeastFiveMinutesAheadAndBeforeTheEventEnds(string $at, string $code): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $refused = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => $at]);

        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertSame([['at', $code]], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($refused['violations'] ?? []), static fn (array $violation): array => [$violation['propertyPath'], $violation['code']]));
        self::assertSame(0, $this->messageCount());
    }

    #[Test]
    public function laterRefusesABlankMessageAndTakesNoSubject(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $this->send(['audience' => 'all', 'subject' => 'Hi', 'message' => '  ', 'goes' => 'later', 'at' => self::LATER]);
        self::assertSame(422, $this->statusCode());

        $this->send(['audience' => 'all', 'message' => 'No subject', 'goes' => 'later', 'at' => self::LATER]);
        self::assertSame(202, $this->statusCode());
    }

    #[Test]
    public function laterGoesAtTheMomentPickedAcrossAChangeOfClocks(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-27T12:00:00+00:00'));
        self::service(Connection::class)->executeStatement("UPDATE events SET time_zone = 'Europe/London' WHERE id = :id", ['id' => $this->eventId]);
        self::em()->clear();
        $this->add('Oliver Grant', 'oliver@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'Brunch at nine.', 'goes' => 'later', 'at' => '2027-03-28T09:00:00+01:00']);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame('2027-03-28T08:00:00+00:00', $this->shown($this->id($sent))['goesAt']);
        $this->at('2027-03-28T07:59:00+00:00');
        self::assertSame(0, $this->deliveryCount());
        $this->at('2027-03-28T08:00:00+00:00');
        self::assertSame(1, $this->deliveryCount());
    }

    #[Test]
    public function deletingTheSavedAudienceAMessageWasPickedFromLeavesItsConditionsAsTheyWere(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $conditions = [['type' => 'hasEmail']];
        $saved = $this->as($this->owner, 'POST', $this->messages() . '/audiences', ['name' => 'With email', 'conditions' => $conditions]);
        self::assertSame(201, $this->statusCode(), Json\encode($saved));
        $sent = $this->send(['audience' => 'conditions', 'conditions' => $conditions, 'message' => 'Hello', 'goes' => 'later', 'at' => self::LATER]);
        $before = $this->shown($this->id($sent))['conditions'];

        $this->as($this->owner, 'DELETE', $this->messages() . '/audiences/' . Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($saved['audience'] ?? null)['id'] ?? null));
        self::assertSame(204, $this->statusCode());

        self::assertSame($before, $this->shown($this->id($sent))['conditions']);
        $this->at(self::LATER);
        self::assertSame(['Emeka Nwosu'], $this->names($this->id($sent)));
    }

    #[Test]
    public function cancelOnAScheduledMessageKeepsItReadingWhoCancelledItAndNothingGoes(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);

        $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/cancel');

        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
        $this->at(self::LATER);
        $shown = $this->shown($this->id($sent));
        self::assertSame(['cancelled', 'Funmi Adeyemi', self::NOW], [$shown['state'], $shown['cancelledBy'], $shown['endedAt']]);
        self::assertSame(0, $this->deliveryCount());
        self::assertSame(1, $this->messageCount());
    }

    #[Test]
    public function sendNowGoesThroughTheTenSecondsAndCancelInThemTakesItBackToItsTime(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);

        $now = $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/send-now');
        self::assertSame('2026-11-21T13:20:20+00:00', $now['sendsAt'] ?? null);
        self::assertSame('2026-11-21T13:20:10+00:00', $this->startCountdown($this->id($sent)));
        self::assertSame('countdown', $this->shown($this->id($sent))['state']);

        $restored = $this->as($this->owner, 'DELETE', $this->messages() . '/' . $this->id($sent) . '/countdown');
        self::assertSame(200, $this->statusCode());
        self::assertEquals($this->shown($this->id($sent)), $restored['message'] ?? null);
        $this->at('2026-11-21T13:20:30+00:00');

        self::assertSame(['scheduled', self::LATER], [$this->shown($this->id($sent))['state'], $this->shown($this->id($sent))['goesAt']]);
        self::assertSame(0, $this->deliveryCount());
    }

    /** sc-134174: a second Cancel of Send now whose first reached Soirely and lost its answer is answered yes, never as sent. */
    #[Test]
    public function aSecondCancelOfSendNowIsAnsweredAsTheFirst(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        $path = $this->messages() . '/' . $this->id($sent);
        $this->as($this->owner, 'POST', $path . '/send-now');
        $this->as($this->owner, 'DELETE', $path . '/countdown');

        $again = $this->as($this->owner, 'DELETE', $path . '/countdown');

        self::assertSame(200, $this->statusCode(), Json\encode($again));
        self::assertEquals($this->shown($this->id($sent)), $again['message'] ?? null);
        self::assertSame(['scheduled', self::LATER], [$this->shown($this->id($sent))['state'], $this->shown($this->id($sent))['goesAt']]);
        self::assertSame(0, $this->deliveryCount());
    }

    /** sc-114844: a Send without on Send now's check leaves the channel out, and Cancel in the ten seconds puts it back. */
    #[Test]
    public function sendNowWithoutAChannelLeavesItOutAndCancelPutsItBack(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER, 'channels' => ['email', 'sms']]);
        $path = $this->messages() . '/' . $this->id($sent);

        $this->as($this->owner, 'POST', $path . '/send-now', ['without' => ['email']]);
        self::assertSame(422, $this->statusCode());

        $this->as($this->owner, 'POST', $path . '/send-now', ['without' => ['sms']]);
        self::assertSame(['countdown', ['email']], [$this->shown($this->id($sent))['state'], $this->shown($this->id($sent))['channels']]);

        $restored = $this->as($this->owner, 'DELETE', $path . '/countdown');
        $shown = $this->shown($this->id($sent));
        self::assertSame(['scheduled', ['email', 'sms']], [$shown['state'], $shown['channels']]);
        self::assertEquals($shown, $restored['message'] ?? null);
    }

    #[Test]
    public function sendNowsCheckCountsWhoeverMatchesNowAndIsRefusedOnceItHasGone(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        $this->add('Kemi Bello', null);

        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/check');

        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame([2, 1, ['Kemi Bello']], [$check['people'] ?? null, $check['toldByEmail'] ?? null, Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($check['cantBeTold'] ?? null), static fn (array $one): string => $one['name'])]);
        self::assertSame(0, $this->deliveryCount());

        $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/cancel');
        $refused = $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/check');

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('cancelled', $refused['state'] ?? null);
    }

    #[Test]
    public function sendNowGoesWhileTheEventIsPaused(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        $this->pause();

        $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/send-now');
        $this->at('2026-11-21T13:20:21+00:00');

        self::assertSame('sent', $this->shown($this->id($sent))['state']);
        self::assertSame(1, $this->deliveryCount());
    }

    /** @return iterable<string, array{string, string, string}> resumed, the time it goes, and the state then */
    public static function resumes(): iterable
    {
        yield 'before its time, it goes at its time' => ['2026-11-24T12:00:00+00:00', self::LATER, 'sent'];
        yield 'after its time, within a minute of the resume' => ['2026-11-26T12:00:00+00:00', '2026-11-26T12:01:00+00:00', 'sent'];
        yield 'more than 48 hours after its time, too late' => ['2026-11-27T09:01:00+00:00', '2026-11-27T09:02:00+00:00', 'too_late'];
    }

    #[Test]
    #[DataProvider('resumes')]
    public function aScheduledMessageWaitsWhileItsEventIsPaused(string $resumed, string $then, string $state): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        $this->pause();

        self::assertTrue($this->shown($this->id($sent))['paused']);
        self::assertSame(48, $this->shown($this->id($sent))['tooLateAfterHours']);

        if ($resumed > self::LATER) {
            $this->at('2026-11-25T09:30:00+00:00');
            self::assertSame(['scheduled', true], [$this->shown($this->id($sent))['state'], $this->shown($this->id($sent))['paused']]);
            self::assertSame(0, $this->deliveryCount());
        }

        self::mockTime(new DateTimeImmutable($resumed));
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'live' WHERE id = :id", ['id' => $this->eventId]);
        $this->at($then);

        self::assertSame($state, $this->shown($this->id($sent))['state']);
        self::assertSame('sent' === $state ? 1 : 0, $this->deliveryCount());
    }

    /** @return iterable<string, array{string}> */
    public static function finishes(): iterable
    {
        yield 'ended early with End' => ["UPDATE events SET status = 'ended', ended_at = '2026-11-22 10:00:00' WHERE id = :id"];
        yield 'its end moved before the message' => ["UPDATE events SET starts_at = '2026-11-21 16:00:00', starts_at_utc = '2026-11-21 15:00:00', ends_at = '2026-11-22 11:00:00', ends_at_utc = '2026-11-22 10:00:00' WHERE id = :id"];
        yield 'its end passed while paused' => ["UPDATE events SET status = 'paused', starts_at = '2026-11-21 16:00:00', starts_at_utc = '2026-11-21 15:00:00', ends_at = '2026-11-22 11:00:00', ends_at_utc = '2026-11-22 10:00:00' WHERE id = :id"];
    }

    #[Test]
    #[DataProvider('finishes')]
    public function aScheduledMessageWhoseEventFinishesIsCancelledBySoirelyAndNeverSent(string $finish): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        self::service(Connection::class)->executeStatement($finish, ['id' => $this->eventId]);
        self::em()->clear();

        $this->at('2026-11-22T10:30:00+00:00');
        $shown = $this->shown($this->id($sent));
        self::assertSame(['cancelled', null, 'event_finished'], [$shown['state'], $shown['cancelledBy'], $shown['reason']]);

        $this->at(self::LATER);
        self::assertSame('cancelled', $this->shown($this->id($sent))['state']);
        self::assertSame(0, $this->deliveryCount());
    }

    /** @return iterable<string, array{string, string, int}> restored, when it is then looked at, and how many deliveries */
    public static function restores(): iterable
    {
        yield 'before its time, it goes at its time' => ['2026-11-24T12:00:00+00:00', self::LATER, 1];
        yield 'after its time, within a minute of the restore' => ['2026-11-26T12:00:00+00:00', '2026-11-26T12:01:00+00:00', 1];
        yield 'more than 48 hours after its time, too late' => ['2026-11-27T09:01:00+00:00', '2026-11-27T09:02:00+00:00', 0];
    }

    #[Test]
    #[DataProvider('restores')]
    public function aScheduledMessageWhoseEventWasDeletedWaitsForARestore(string $restored, string $then, int $deliveries): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = :at WHERE id = :id', ['at' => '2026-11-22 10:00:00', 'id' => $this->eventId]);

        if ($restored > self::LATER) {
            $this->at('2026-11-25T10:00:00+00:00');
            self::assertSame(0, $this->deliveryCount());
        }

        self::mockTime(new DateTimeImmutable($restored));
        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = NULL WHERE id = :id', ['id' => $this->eventId]);
        $this->at($then);

        self::assertSame($deliveries, $this->deliveryCount());
        self::assertSame(1 === $deliveries ? 'sent' : 'too_late', $this->shown($this->id($sent))['state']);
    }

    #[Test]
    public function anEditSavesWithTheVersionItReadAndASecondSaveOnTheSameVersionIsRefusedNamingWhoChangedIt(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'subject' => 'Saturday', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);
        $bisi = $this->member('bisi@ire.events', 'Bisi Okafor', EventRole::CanEdit);

        $this->as($bisi, 'PUT', $this->messages() . '/' . $this->id($sent), ['subject' => 'Saturday', 'message' => 'Hi all', 'at' => '2026-11-25T10:00:00+00:00'], ifMatch: '"1"');
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));

        $refused = $this->as($this->owner, 'PUT', $this->messages() . '/' . $this->id($sent), ['subject' => 'Sunday', 'message' => 'Mine'], ifMatch: '"1"');

        self::assertSame(412, $this->statusCode(), Json\encode($refused));
        self::assertSame('Bisi Okafor', $refused['changedBy'] ?? null);
        $shown = $this->shown($this->id($sent));
        self::assertSame(['Hi all', '2026-11-25T10:00:00+00:00', 2], [$shown['message'], $shown['goesAt'], $shown['version']]);

        $this->at('2026-11-25T09:30:00+00:00');
        self::assertSame(0, $this->deliveryCount());
        $this->at('2026-11-25T10:00:00+00:00');
        self::assertSame(1, $this->deliveryCount());
    }

    #[Test]
    public function anEditWithoutTheVersionIsRefused(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);

        $this->as($this->owner, 'PUT', $this->messages() . '/' . $this->id($sent), ['message' => 'Mine']);

        self::assertSame(428, $this->statusCode());
    }

    /** @return iterable<string, array{string, string}> what happened first, and the state the refusal names */
    public static function savesTooLate(): iterable
    {
        yield 'after it went' => ['sent', 'sent'];
        yield 'after it was cancelled' => ['cancelled', 'cancelled'];
        yield 'after it was too late' => ['too_late', 'too_late'];
    }

    #[Test]
    #[DataProvider('savesTooLate')]
    public function aSaveAfterTheMessageHasEndedIsRefusedSayingWhich(string $first, string $state): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hi', 'goes' => 'later', 'at' => self::LATER]);

        match ($first) {
            'sent' => $this->at(self::LATER),
            'cancelled' => $this->as($this->owner, 'POST', $this->messages() . '/' . $this->id($sent) . '/cancel'),
            default => [$this->pause(), $this->at('2026-11-27T09:01:00+00:00')],
        };

        $refused = $this->as($this->owner, 'PUT', $this->messages() . '/' . $this->id($sent), ['message' => 'Mine'], ifMatch: '"1"');

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame($state, $refused['state'] ?? null);
    }

    #[Test]
    public function aMessageSentNowStillGoesAtOnceWhileTheEventIsPaused(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->pause();

        $sent = $this->send(['audience' => 'all', 'message' => 'A short pause']);

        self::assertSame(202, $this->statusCode());
        self::assertSame(['email' => 1], $sent['queued']);
        self::assertSame('sent', $this->shown($this->id($sent))['state']);
    }

    private function startCountdown(string $id): string
    {
        $started = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/countdown');
        self::assertSame(200, $this->statusCode(), Json\encode($started));

        return Type\string()->coerce($started['sendsAt'] ?? null);
    }

    private function moveEvent(string $zone, string $startsAt, string $endsAt): void
    {
        self::service(Connection::class)->executeStatement(
            "UPDATE events SET time_zone = :zone, starts_at = :starts, ends_at = :ends, starts_at_utc = (CAST(:starts AS timestamp) AT TIME ZONE :zone) AT TIME ZONE 'UTC', ends_at_utc = (CAST(:ends AS timestamp) AT TIME ZONE :zone) AT TIME ZONE 'UTC' WHERE id = :id",
            ['zone' => $zone, 'starts' => $startsAt, 'ends' => $endsAt, 'id' => $this->eventId],
        );
        self::em()->clear();
    }

    /** @return array<string, mixed> */
    private function daysOnPage(string $guest): array
    {
        $link = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => Str\after(Type\string()->coerce($link['url'] ?? null), '/i/')]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $entries = Type\vec(Type\shape(['id' => Type\string(), 'eventDays' => Type\mixed()], true))->coerce($this->last()['hostMessages'] ?? null);

        return Dict\from_entries(Vec\map($entries, static fn (array $entry): array => [$entry['id'], $entry['eventDays']]));
    }

    private function pause(): void
    {
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'paused' WHERE id = :id", ['id' => $this->eventId]);
        self::em()->clear();
    }

    private function at(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::em()->clear();
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    private function work(): void
    {
        $this->at(self::service(\Psr\Clock\ClockInterface::class)->now()->format(\DATE_ATOM));
    }

    /** @param array<string, mixed> $body */
    private function id(array $body): string
    {
        return Type\string()->coerce($body['id'] ?? null);
    }

    /** @return array<string, mixed> */
    private function shown(string $id): array
    {
        self::em()->clear();

        return Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id)['message'] ?? null);
    }

    /** @return array<string, mixed> */
    private function row(string $id): array
    {
        self::em()->clear();
        $rows = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages'] ?? null);

        return Vec\filter($rows, static fn (array $row): bool => $id === $row['id'])[0] ?? [];
    }

    /** @return list<string> */
    private function names(string $id): array
    {
        return Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->shown($id)['deliveries']), static fn (array $delivery): string => Type\string()->coerce($delivery['name']));
    }

    private function deliveryCount(): int
    {
        return (int) self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM notification_deliveries WHERE type = 'guests.host_message'");
    }

    private function messageCount(): int
    {
        return (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM guest_messages');
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function send(array $body): array
    {
        return $this->as($this->owner, 'POST', $this->messages(), $body);
    }

    private function add(string $name, ?string $email): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function messages(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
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

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, EventRole $on): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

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
        ] + (null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch]), content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
