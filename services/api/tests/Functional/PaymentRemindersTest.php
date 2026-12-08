<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Budget\Reminder\PaymentReminder;
use App\Domain\Budget\Reminder\PaymentReminders;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\EventPerson;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\SeededRole;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

final class PaymentRemindersTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $quoteId;

    private string $vendorId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@bloom.events', 'Harriet Cole');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $vendor = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/vendors', ['name' => 'Bloom & Co', 'category' => 'flowers']);
        self::assertSame(201, $this->statusCode(), Json\encode($vendor));
        $this->vendorId = Type\shape(['id' => Type\string()], true)->coerce($vendor['vendor'] ?? null)['id'];
        $this->quoteId = $this->quote($this->eventId);
    }

    #[Test]
    public function anOwedPaymentHasTwoRemindersCountedOnTheEventsClock(): void
    {
        $payment = $this->payment('Deposit', '2027-03-10');

        self::assertSame([
            PaymentReminders::COMING_DUE => '2027-03-07 09:00:00',
            PaymentReminders::OVERDUE => '2027-03-11 09:00:00',
        ], $this->pending($payment));
    }

    #[Test]
    public function aPaymentAlreadyPastDueWhenItBecomesOwedHasOnlyTheOverdueOne(): void
    {
        $payment = $this->payment('Balance', '2027-02-27');

        self::assertSame([PaymentReminders::OVERDUE => '2027-03-01 10:15:00'], $this->pending($payment));
    }

    #[Test]
    public function markingPaidOrCancellingRemovesBothAndUnmarkingOrRestoringWritesThemAgain(): void
    {
        $payment = $this->payment('Deposit', '2027-03-10');

        $this->as($this->owner, 'POST', $this->payments($payment) . '/paid', ['amount' => '400', 'currency' => 'GBP', 'paidOn' => '2027-03-01']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->pending($payment));

        $this->as($this->owner, 'DELETE', $this->payments($payment) . '/paid');
        self::assertCount(2, $this->pending($payment));

        $this->as($this->owner, 'POST', $this->payments($payment) . '/cancellation', ['reason' => 'Moved to another florist']);
        self::assertSame([], $this->pending($payment));

        $this->as($this->owner, 'DELETE', $this->payments($payment) . '/cancellation');
        self::assertCount(2, $this->pending($payment));
    }

    #[Test]
    public function theSettingStartsAtThreeAndAChangeMovesWhatHasNotGone(): void
    {
        $payment = $this->payment('Deposit', '2027-03-10');

        self::assertSame(['days' => 3, 'inForce' => true], $this->as($this->owner, 'GET', $this->setting()));

        self::assertSame(['days' => 5, 'inForce' => true], $this->as($this->owner, 'PUT', $this->setting(), ['days' => 5]));
        self::assertSame('2027-03-05 09:00:00', $this->pending($payment)[PaymentReminders::COMING_DUE] ?? null);

        $this->as($this->owner, 'PUT', $this->setting(), ['days' => 5]);
        self::assertSame(
            [['organisation.payment_reminders_changed', 'Harriet Cole', '{"paymentReminderDays":[3,5]}']],
            self::em()->getConnection()->fetchAllNumeric("SELECT action, actor_label, changes::text FROM audit_entries WHERE action LIKE 'organisation.payment%'"),
        );
    }

    #[Test]
    #[DataProvider('refusedDays')]
    public function daysOutsideOneToThirtyAreRefusedNamingTheRange(mixed $days): void
    {
        $this->as($this->owner, 'PUT', $this->setting(), ['days' => $days]);

        self::assertSame(422, $this->statusCode());
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? []);
        self::assertSame([['days', 'Enter a whole number of days from 1 to 30.']], Vec\map($violations, static fn (array $one): array => [$one['propertyPath'], $one['message']]));
        self::assertSame(3, $this->as($this->owner, 'GET', $this->setting())['days'] ?? null);
    }

    /** @return iterable<string, array{mixed}> */
    public static function refusedDays(): iterable
    {
        yield 'none' => [0];
        yield 'past thirty' => [31];
        yield 'a fraction' => [2.5];
        yield 'words' => ['three'];
        yield 'blank' => [null];
    }

    #[Test]
    public function onlyOwnersAndAdminsSeeOrChangeTheSetting(): void
    {
        $admin = $this->member('admin@bloom.events', 'Ade Admin', SeededRole::Admin, null);
        $lead = $this->member('lead@bloom.events', 'Lola Lead', SeededRole::Member, EventRole::Lead);

        $this->as($admin, 'PUT', $this->setting(), ['days' => 7]);
        self::assertSame(200, $this->statusCode());

        $this->as($lead, 'GET', $this->setting());
        self::assertSame(403, $this->statusCode());
        $this->as($lead, 'PUT', $this->setting(), ['days' => 2]);
        self::assertSame(403, $this->statusCode());
        self::assertSame(7, $this->as($this->owner, 'GET', $this->setting())['days'] ?? null);
    }

    #[Test]
    public function oneMessageGoesToWhoeverCanMarkItPaidAndNeverAgain(): void
    {
        $lead = $this->member('lead@bloom.events', 'Lola Lead', SeededRole::Member, EventRole::Lead);
        $editor = $this->member('edit@bloom.events', 'Ed Edit', SeededRole::Member, EventRole::CanEdit);
        $this->member('off@bloom.events', 'Olu Off', SeededRole::Member, null);
        $deposit = $this->payment('Deposit', '2027-03-10');
        $balance = $this->payment('Balance', '2027-03-05');

        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        self::runUntilIdle();

        $messages = $this->inApp();
        self::assertEqualsCanonicalizing([$this->owner->getId()->toRfc4122(), $lead->getId()->toRfc4122()], Vec\keys($messages));
        self::assertNotContains($editor->getId()->toRfc4122(), Vec\keys($messages));
        self::assertSame(['1 payment overdue, 1 due in the next 3 days'], $messages[$lead->getId()->toRfc4122()]);

        $this->as($this->owner, 'POST', $this->payments($deposit) . '/paid', ['amount' => '400', 'currency' => 'GBP', 'paidOn' => '2027-03-07']);
        $this->as($this->owner, 'DELETE', $this->payments($deposit) . '/paid');
        self::assertSame([PaymentReminders::OVERDUE => '2027-03-11 09:00:00'], $this->pending($deposit));
        self::assertSame([], $this->pending($balance));
    }

    #[Test]
    public function theMessageNamesVendorAmountAndDateWithTheOverdueOneFirstAndLast(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        $balance = $this->payment('Balance', '2027-03-05');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));

        $rendered = self::service(PaymentReminder::class)->render(
            NotificationChannel::InApp,
            new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Harriet Cole', 'en', null),
            [
                ['paymentId' => $deposit, 'kind' => PaymentReminders::COMING_DUE],
                ['paymentId' => $balance, 'kind' => PaymentReminders::OVERDUE],
            ],
        );

        self::assertSame('1 payment overdue, 1 due in the next 3 days', $rendered->subject);
        self::assertSame([
            'Bloom & Co · Summer wedding · £1,000.00 · was due Fri 5 Mar · Overdue · last reminder',
            'Bloom & Co · Summer wedding · £1,000.00 · due Wed 10 Mar',
            'This is the last reminder about Bloom & Co: Balance.',
        ], $rendered->lines);
        self::assertMatchesRegularExpression('~^/app/due/[0-9a-f-]{36}$~', $rendered->place ?? '');
    }

    #[Test]
    public function aOneEventMessageOfOneKindLeavesTheEventToItsTitle(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));

        $rendered = self::service(PaymentReminder::class)->render(
            NotificationChannel::InApp,
            new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Harriet Cole', 'en', null),
            [['paymentId' => $deposit, 'kind' => PaymentReminders::COMING_DUE]],
        );

        self::assertSame('1 payment due in the next 3 days on Summer wedding', $rendered->subject);
        self::assertSame(['Bloom & Co · £1,000.00 · due Wed 10 Mar'], $rendered->lines);
    }

    #[Test]
    public function aPushNamesTheEventOnEveryRowWhereTheBellLeavesItToTheTitle(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        $owner = new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Harriet Cole', 'en', null);
        $payload = [['paymentId' => $deposit, 'kind' => PaymentReminders::COMING_DUE]];

        $push = self::service(PaymentReminder::class)->render(NotificationChannel::Push, $owner, $payload);
        $bell = self::service(PaymentReminder::class)->render(NotificationChannel::InApp, $owner, $payload);

        self::assertSame('1 payment due in the next 3 days on Summer wedding', $push->subject);
        self::assertSame(['Bloom & Co · Summer wedding · £1,000.00 · due Wed 10 Mar'], $push->lines);
        self::assertSame(['Bloom & Co · £1,000.00 · due Wed 10 Mar'], $bell->lines);
        self::assertSame($bell->place, $push->place);
    }

    #[Test]
    public function aPortugueseReaderSeesTheAmountAsTheWebWritesIt(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        $reader = new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Harriet Cole', 'pt', null);

        $push = self::service(PaymentReminder::class)->render(NotificationChannel::Push, $reader, [['paymentId' => $deposit, 'kind' => PaymentReminders::COMING_DUE]]);

        self::assertStringContainsString(" · 1000,00\u{a0}£ · ", $push->lines[0]);
    }

    #[Test]
    public function theEmailLinksToThePaymentAndSaysHowToStopIt(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));

        $body = self::service(PaymentReminder::class)->render(
            NotificationChannel::Email,
            new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Harriet Cole', 'en', 'harriet@example.com'),
            [['paymentId' => $deposit, 'kind' => PaymentReminders::COMING_DUE]],
        )->body;

        self::assertMatchesRegularExpression('~^Open the payment: https?://\S+/app/due/[0-9a-f-]{36}$~m', $body);
        self::assertStringContainsString("You're getting this because you can record payments at Bloom Events. To stop these emails, turn off Money email in Notification settings.", $body);
        self::assertMatchesRegularExpression('~^Notification settings: https?://\S+/app/account/notifications$~m', $body);
        self::assertStringContainsString('Bloom & Co · £1,000.00 · due Wed 10 Mar', $body);
    }

    #[Test]
    public function theOverdueReminderStillReachesWhoeverHadTheComingDueOne(): void
    {
        $this->payment('Deposit', '2027-03-10');

        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable('2027-03-11T10:00:00Z'));
        self::runUntilIdle();

        self::assertSame(
            ['1 payment due in the next 3 days on Summer wedding', '1 payment overdue on Summer wedding'],
            $this->inApp()[$this->owner->getId()->toRfc4122()] ?? [],
        );
    }

    #[Test]
    public function severalEventsAreCountedAndOneDayReadsByTomorrow(): void
    {
        $here = $this->payment('Deposit', '2027-03-10');
        $otherEvent = $this->newEvent();
        $there = $this->payment('Balance', '2027-03-11', $otherEvent, $this->quote($otherEvent));
        $reminder = self::service(PaymentReminder::class);
        $owner = new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Harriet Cole', 'en', null);
        $both = static fn (string $kind): array => [['paymentId' => $here, 'kind' => $kind], ['paymentId' => $there, 'kind' => $kind]];

        self::assertSame('2 payments due in the next 3 days across 2 events', $reminder->render(NotificationChannel::InApp, $owner, $both(PaymentReminders::COMING_DUE))->subject);
        self::assertSame('2 payments overdue across 2 events', $reminder->render(NotificationChannel::InApp, $owner, $both(PaymentReminders::OVERDUE))->subject);

        $this->as($this->owner, 'PUT', $this->setting(), ['days' => 1]);
        self::em()->clear();

        self::assertSame('2 payments due by tomorrow across 2 events', $reminder->render(NotificationChannel::InApp, $owner, $both(PaymentReminders::COMING_DUE))->subject);
        self::assertSame('1 payment due by tomorrow on Summer wedding', $reminder->render(NotificationChannel::InApp, $owner, [['paymentId' => $here, 'kind' => PaymentReminders::COMING_DUE]])->subject);
        self::assertSame('1 payment overdue, 1 due by tomorrow', $reminder->render(NotificationChannel::InApp, $owner, [
            ['paymentId' => $here, 'kind' => PaymentReminders::COMING_DUE],
            ['paymentId' => $there, 'kind' => PaymentReminders::OVERDUE],
        ])->subject);
    }

    #[Test]
    public function afterADowngradeNothingGoesAndTheSettingSaysSo(): void
    {
        $this->payment('Deposit', '2027-03-10');
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper = self::service(CatalogueKeeper::class);
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2027-03-01', $terms, 'Vendors off Free, for a test', 'Ada at Soirely'), null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();

        self::assertSame(['days' => 3, 'inForce' => false], $this->as($this->owner, 'GET', $this->setting()));

        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        self::runUntilIdle();
        self::assertSame([], $this->inApp());
    }

    #[Test]
    public function oneMissedWhileVendorsWasLostIsNeverSentLateAndOneStillAheadGoes(): void
    {
        $this->payment('Deposit', '2027-03-10');
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $keeper = self::service(CatalogueKeeper::class);
        $without = $terms;
        $without['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2027-03-01', $without, 'Vendors off Free, for a test', 'Ada at Soirely'), null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();

        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable('2027-03-08T10:00:00Z'));
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2027-03-08', $terms, 'Vendors back on Free, for a test', 'Ada at Soirely'), null, 'An upgrade, for a test', 'Ada at Soirely');
        self::em()->clear();
        self::runUntilIdle();
        self::assertSame([], $this->inApp());

        self::mockTime(new DateTimeImmutable('2027-03-11T10:00:00Z'));
        self::runUntilIdle();
        self::assertSame([$this->owner->getId()->toRfc4122() => ['1 payment overdue on Summer wedding']], $this->inApp());
    }

    #[Test]
    public function oneComingDueWhileTheEventIsLiveGoesThoughVendorsWasLostThatMorning(): void
    {
        $this->live($this->eventId);
        self::mockTime(new DateTimeImmutable('2027-06-12T15:00:00Z'));
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper = self::service(CatalogueKeeper::class);
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2027-06-12', $terms, 'Vendors off Free, for a test', 'Ada at Soirely'), null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();

        $this->payment('Band', '2027-06-10');
        self::mockTime(new DateTimeImmutable('2027-06-12T15:20:00Z'));
        self::runUntilIdle();

        self::assertSame([$this->owner->getId()->toRfc4122() => ['1 payment overdue on Summer wedding']], $this->inApp());
    }

    #[Test]
    public function nothingGoesWhileTheEventIsPausedOrOnceItIsCalledOff(): void
    {
        $paused = $this->newEvent();
        $this->payment('Deposit', '2027-03-10', $paused, $this->quote($paused));
        $this->payment('Balance', '2027-03-10');
        $this->live($paused);
        $this->live($this->eventId);
        $this->as($this->owner, 'POST', '/api/events/' . $paused . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable('2027-03-11T10:00:00Z'));
        self::runUntilIdle();

        self::assertSame([], $this->inApp());
    }

    #[Test]
    public function aBalanceDueAfterTheEventHasEndedIsStillReminded(): void
    {
        $this->live($this->eventId);
        $this->payment('Balance', '2027-07-01');

        self::mockTime(new DateTimeImmutable('2027-06-28T10:00:00Z'));
        self::runUntilIdle();

        self::assertSame(['1 payment due in the next 3 days on Summer wedding'], $this->inApp()[$this->owner->getId()->toRfc4122()] ?? []);
    }

    #[Test]
    public function lateRemindersAddedSecondsApartGoInOneMessageFifteenMinutesAfterTheFirst(): void
    {
        $first = $this->payment('Deposit', '2027-03-02');
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:05Z'));
        $second = $this->payment('Balance', '2027-03-02');

        self::assertSame('2027-03-01 10:15:00', $this->pending($first)[PaymentReminders::COMING_DUE] ?? null);
        self::assertSame('2027-03-01 10:15:00', $this->pending($second)[PaymentReminders::COMING_DUE] ?? null);

        self::mockTime(new DateTimeImmutable('2027-03-01T10:14:59Z'));
        self::runUntilIdle();
        self::assertSame([], $this->inApp());

        self::mockTime(new DateTimeImmutable('2027-03-01T10:15:00Z'));
        self::runUntilIdle();
        self::assertSame(['2 payments due in the next 3 days on Summer wedding'], $this->inApp()[$this->owner->getId()->toRfc4122()] ?? []);
    }

    #[Test]
    public function aLateReminderAfterTheHeldMessageWentStartsItsOwnFifteenMinutes(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-01T14:03:00Z'));
        $this->payment('Deposit', '2027-03-02');
        self::mockTime(new DateTimeImmutable('2027-03-01T14:10:00Z'));
        $joined = $this->payment('Second deposit', '2027-03-02');
        self::assertSame('2027-03-01 14:18:00', $this->pending($joined)[PaymentReminders::COMING_DUE] ?? null);

        self::mockTime(new DateTimeImmutable('2027-03-01T14:18:00Z'));
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable('2027-03-01T14:20:00Z'));
        $later = $this->payment('Balance', '2027-03-02');
        self::assertSame('2027-03-01 14:35:00', $this->pending($later)[PaymentReminders::COMING_DUE] ?? null);

        self::mockTime(new DateTimeImmutable('2027-03-01T14:35:00Z'));
        self::runUntilIdle();
        self::assertSame(
            ['2 payments due in the next 3 days on Summer wedding', '1 payment due in the next 3 days on Summer wedding'],
            $this->inApp()[$this->owner->getId()->toRfc4122()] ?? [],
        );
    }

    #[Test]
    public function aLateReminderOnAnotherEventJoinsTheHeldOneAndEachLeadHearsOfTheirOwn(): void
    {
        $otherEvent = $this->newEvent('Autumn party');
        $otherQuote = $this->quote($otherEvent);
        $lead = $this->member('lead@bloom.events', 'Lola Lead', SeededRole::Member, EventRole::Lead);
        $otherLead = $this->member('other@bloom.events', 'Obi Other', SeededRole::Member, null);
        self::onEvent($otherLead, $otherEvent, EventRole::Lead);

        $this->payment('Deposit', '2027-03-02');
        self::mockTime(new DateTimeImmutable('2027-03-01T10:05:00Z'));
        $there = $this->payment('Balance', '2027-03-02', $otherEvent, $otherQuote);
        self::assertSame('2027-03-01 10:15:00', $this->pending($there)[PaymentReminders::COMING_DUE] ?? null);

        self::mockTime(new DateTimeImmutable('2027-03-01T10:15:00Z'));
        self::runUntilIdle();

        $messages = $this->inApp();
        self::assertSame(['2 payments due in the next 3 days across 2 events'], $messages[$this->owner->getId()->toRfc4122()] ?? []);
        self::assertSame(['1 payment due in the next 3 days on Summer wedding'], $messages[$lead->getId()->toRfc4122()] ?? []);
        self::assertSame(['1 payment due in the next 3 days on Autumn party'], $messages[$otherLead->getId()->toRfc4122()] ?? []);
    }

    #[Test]
    public function aHeldPaymentPaidCancelledOrRemovedDropsOutAndNothingGoesWhenNoneIsLeft(): void
    {
        $paid = $this->payment('Deposit', '2027-03-02');
        $cancelled = $this->payment('Second deposit', '2027-03-02');
        $removed = $this->payment('Balance', '2027-03-02');

        $this->as($this->owner, 'POST', $this->payments($paid) . '/paid', ['amount' => '1000', 'currency' => 'GBP', 'paidOn' => '2027-03-01']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'POST', $this->payments($cancelled) . '/cancellation', ['reason' => 'Moved to another florist']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'DELETE', $this->payments($removed));
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2027-03-01T10:15:00Z'));
        self::runUntilIdle();
        self::assertSame([], $this->inApp());
    }

    #[Test]
    public function aHeldPaymentKeepsItsTimeWhenEditedAndLeavesTheHoldWhenItsDayComesBack(): void
    {
        $payment = $this->payment('Deposit', '2027-03-02');

        self::mockTime(new DateTimeImmutable('2027-03-01T10:10:00Z'));
        $this->as($this->owner, 'PUT', $this->payments($payment), ['description' => 'Deposit', 'amount' => '900', 'currency' => 'GBP', 'dueOn' => '2027-03-03']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('2027-03-01 10:15:00', $this->pending($payment)[PaymentReminders::COMING_DUE] ?? null);

        $this->as($this->owner, 'PUT', $this->payments($payment), ['description' => 'Deposit', 'amount' => '900', 'currency' => 'GBP', 'dueOn' => '2027-03-10']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('2027-03-07 09:00:00', $this->pending($payment)[PaymentReminders::COMING_DUE] ?? null);
    }

    #[Test]
    public function aHeldPaymentLeavesTheHoldWhenFewerDaysBringItsDayBack(): void
    {
        $payment = $this->payment('Deposit', '2027-03-06');

        $this->as($this->owner, 'PUT', $this->setting(), ['days' => 10]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('2027-03-01 10:15:00', $this->pending($payment)[PaymentReminders::COMING_DUE] ?? null);

        self::mockTime(new DateTimeImmutable('2027-03-01T10:05:00Z'));
        $this->as($this->owner, 'PUT', $this->setting(), ['days' => 3]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('2027-03-03 09:00:00', $this->pending($payment)[PaymentReminders::COMING_DUE] ?? null);
    }

    #[Test]
    public function lengtheningTheDaysPastSeveralPaymentsSendsOneMessageFifteenMinutesLater(): void
    {
        $this->payment('Deposit', '2027-03-06');
        $this->payment('Balance', '2027-03-08');

        $this->as($this->owner, 'PUT', $this->setting(), ['days' => 10]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2027-03-01T10:15:00Z'));
        self::runUntilIdle();
        self::assertSame(['2 payments due in the next 10 days on Summer wedding'], $this->inApp()[$this->owner->getId()->toRfc4122()] ?? []);
    }

    #[Test]
    public function theLinkOpensDueNowOnWhatTheReminderNamedInItsOrderAsItIsNow(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        $balance = $this->payment('Balance', '2027-03-05');
        $album = $this->payment('Album', '2027-03-09');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        $place = $this->rendered(NotificationChannel::InApp, [$deposit => PaymentReminders::COMING_DUE, $balance => PaymentReminders::OVERDUE, $album => PaymentReminders::COMING_DUE]);
        $sheet = $this->dueNow($place);

        self::assertSame(200, $this->statusCode(), Json\encode($sheet));
        self::assertSame('2027-03-07', $sheet['sentOn'] ?? null);
        self::assertFalse($sheet['readOnly'] ?? null);
        self::assertSame([['id' => $this->eventId, 'name' => 'Summer wedding', 'currency' => 'GBP', 'today' => '2027-03-07']], $sheet['events'] ?? null);
        self::assertSame([['Balance', 'owed', true], ['Album', 'owed', false], ['Deposit', 'owed', false]], self::rows($sheet));

        $this->as($this->owner, 'POST', $this->payments($deposit) . '/paid', ['amount' => '1000.00', 'currency' => 'GBP', 'paidOn' => '2027-03-07']);
        $this->as($this->owner, 'POST', $this->payments($album) . '/cancellation', ['reason' => null]);
        $this->as($this->owner, 'DELETE', $this->payments($balance));
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));

        $again = $this->dueNow($place);
        self::assertSame([['Balance', 'removed', false], ['Album', 'cancelled', false], ['Deposit', 'paid by Harriet Cole', false]], self::rows($again));
        self::assertSame(['vendor' => 'Bloom & Co', 'amount' => '1000.00'], Type\shape(['rows' => Type\vec(Type\shape(['vendor' => Type\string(), 'amount' => Type\string()]))], true)->coerce($again)['rows'][0] ?? null);
    }

    #[Test]
    public function openingItMarksNothingAndTheBellPushAndEmailShareOneLink(): void
    {
        $deposit = $this->payment('Deposit', '2027-03-10');
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        $named = [$deposit => PaymentReminders::COMING_DUE];
        $place = $this->rendered(NotificationChannel::InApp, $named);

        self::assertSame($place, $this->rendered(NotificationChannel::Push, $named));
        self::assertStringContainsString($place, self::service(PaymentReminder::class)->render(NotificationChannel::Email, $this->recipient(), [['paymentId' => $deposit, 'kind' => PaymentReminders::COMING_DUE]])->body);

        $this->dueNow($place);
        $this->dueNow($place);
        self::assertSame([['Deposit', 'owed', false]], self::rows($this->dueNow($place)));
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM scheduled_payments WHERE paid_at IS NOT NULL'));
    }

    #[Test]
    public function onlyThoseHoldingTheBudgetNowOpenItAndEveryoneElseIsNotFoundAlike(): void
    {
        $editor = $this->member('edit@bloom.events', 'Ed Edit', SeededRole::Member, EventRole::CanEdit);
        $nobody = $this->member('off@bloom.events', 'Olu Off', SeededRole::Member, null);
        $stranger = $this->account('someone@elsewhere.example', 'Sam Else');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'GB', 'Europe/London');
        self::em()->flush();
        $place = $this->rendered(NotificationChannel::InApp, [$this->payment('Deposit', '2027-03-10') => PaymentReminders::COMING_DUE]);

        foreach ([$editor, $nobody, $stranger] as $reader) {
            $this->as($reader, 'GET', '/api/payment-reminders/' . self::sendId($place));
            self::assertSame(404, $this->statusCode());
        }

        $this->as($this->owner, 'GET', '/api/payment-reminders/' . Uuid::v4()->toRfc4122());
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'GET', '/api/payment-reminders/not-a-reminder');
        self::assertSame(404, $this->statusCode());

        $this->client->request('GET', '/api/payment-reminders/' . self::sendId($place));
        self::assertSame(401, $this->statusCode());
    }

    #[Test]
    public function aLeadTakenOffOneOfTheEventsSeesOnlyTheRowsOfTheEventsTheyStillHold(): void
    {
        $lead = $this->member('lead@bloom.events', 'Lola Lead', SeededRole::Member, null);
        $gala = $this->newEvent('Spring gala');
        $onWedding = self::onEvent($lead, $this->eventId, EventRole::Lead);
        self::onEvent($lead, $gala, EventRole::Lead);
        $deposit = $this->payment('Deposit', '2027-03-10');
        $there = $this->payment('Catering', '2027-03-09', $gala, $this->quote($gala));
        self::mockTime(new DateTimeImmutable('2027-03-07T10:00:00Z'));
        $place = $this->rendered(NotificationChannel::InApp, [$deposit => PaymentReminders::COMING_DUE, $there => PaymentReminders::COMING_DUE], $lead);

        self::assertSame([['Catering', 'owed', false], ['Deposit', 'owed', false]], self::rows($this->dueNow($place, $lead)));

        (self::em()->find(EventPerson::class, $onWedding->getId()) ?? self::fail('not on the wedding'))->setRole(EventRole::CanView);
        self::em()->flush();
        $sheet = $this->dueNow($place, $lead);
        self::assertSame([['Catering', 'owed', false]], self::rows($sheet));
        self::assertSame(['Spring gala'], Vec\map(Type\shape(['events' => Type\vec(Type\shape(['name' => Type\string()], true))], true)->coerce($sheet)['events'], static fn (array $event): string => $event['name']));
    }

    #[Test]
    public function afterADowngradeTheSheetIsReadOnly(): void
    {
        $place = $this->rendered(NotificationChannel::InApp, [$this->payment('Deposit', '2027-03-10') => PaymentReminders::COMING_DUE]);
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper = self::service(CatalogueKeeper::class);
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2027-03-01', $terms, 'Vendors off Free, for a test', 'Ada at Soirely'), null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();

        self::assertTrue($this->dueNow($place)['readOnly'] ?? null);
    }

    /** @param non-empty-array<string, string> $named each payment's kind, by id, as the worker hands them over */
    private function rendered(NotificationChannel $channel, array $named, ?User $to = null): string
    {
        $payloads = [];

        foreach ($named as $id => $kind) {
            $payloads[] = ['paymentId' => $id, 'kind' => $kind];
        }

        return self::service(PaymentReminder::class)->render($channel, $this->recipient($to), $payloads)->place ?? self::fail('no link');
    }

    private function recipient(?User $to = null): Recipient
    {
        $user = $to ?? $this->owner;

        return new Recipient(NotificationAudienceKind::Member, $user->getId(), $user->getName(), 'en', 'someone@example.com');
    }

    /** @return array<string, mixed> */
    private function dueNow(string $place, ?User $reader = null): array
    {
        return $this->as($reader ?? $this->owner, 'GET', '/api/payment-reminders/' . self::sendId($place));
    }

    private static function sendId(string $place): string
    {
        return Str\after($place, '/app/due/') ?? self::fail('not a Due now link: ' . $place);
    }

    /**
     * @param array<string, mixed> $sheet
     *
     * @return list<array{string, string, bool}> each row's description, its state now, and whether it is overdue
     */
    private static function rows(array $sheet): array
    {
        $rows = Type\vec(Type\shape([
            'description' => Type\string(),
            'payment' => Type\nullable(Type\shape([
                'overdue' => Type\bool(),
                'paid' => Type\nullable(Type\shape(['by' => Type\nullable(Type\shape(['name' => Type\string()], true))], true)),
                'cancelled' => Type\nullable(Type\mixed()),
            ], true)),
        ], true))->coerce($sheet['rows'] ?? null);

        return Vec\map($rows, static fn (array $row): array => [
            $row['description'],
            match (true) {
                null === $row['payment'] => 'removed',
                null !== $row['payment']['paid'] => 'paid by ' . ($row['payment']['paid']['by']['name'] ?? ''),
                null !== $row['payment']['cancelled'] => 'cancelled',
                default => 'owed',
            },
            $row['payment']['overdue'] ?? false,
        ]);
    }

    private function live(string $eventId): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private static function runUntilIdle(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 100 && $worker->step()) {
            ++$steps;
        }
    }

    /** @return array<string, list<string>> each member's in-app titles about payments, by user id */
    private function inApp(): array
    {
        $rows = self::em()->getConnection()->fetchAllAssociative(
            "SELECT user_id, title FROM notification_items WHERE category = 'money' ORDER BY created_at, id",
        );
        $by = [];

        foreach ($rows as $row) {
            $by[Type\string()->coerce($row['user_id'])][] = Type\string()->coerce($row['title']);
        }

        return $by;
    }

    /** @return array<string, string> each pending reminder's day and time, by kind, in UTC */
    private function pending(string $paymentId): array
    {
        $pending = [];

        foreach ([PaymentReminders::COMING_DUE, PaymentReminders::OVERDUE] as $kind) {
            $due = self::em()->getConnection()->fetchOne(
                "SELECT to_char(due_at, 'YYYY-MM-DD HH24:MI:SS') FROM scheduled_notifications WHERE cancellation_key = :key AND status = 'pending'",
                ['key' => PaymentReminders::key(Uuid::fromString($paymentId), $kind)],
            );

            if (false !== $due) {
                $pending[$kind] = Type\string()->coerce($due);
            }
        }

        return $pending;
    }

    private function quote(string $eventId): string
    {
        $quote = $this->as($this->owner, 'POST', $this->quotes($eventId), [
            'vendorId' => $this->vendorId,
            'covers' => 'Bouquets',
            'amount' => '1000',
            'currency' => 'GBP',
            'quotedOn' => '2027-02-20',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($quote));

        return Type\shape(['id' => Type\string()], true)->coerce($quote['quote'] ?? null)['id'];
    }

    private function payment(string $description, string $dueOn, ?string $eventId = null, ?string $quoteId = null): string
    {
        $answer = $this->as($this->owner, 'POST', $this->quotes($eventId) . '/' . ($quoteId ?? $this->quoteId) . '/payments', ['description' => $description, 'amount' => '1000', 'currency' => 'GBP', 'dueOn' => $dueOn]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        $payments = Type\vec(Type\shape(['id' => Type\string(), 'description' => Type\string()], true))->coerce(Type\shape(['payments' => Type\mixed()], true)->coerce($answer['quote'] ?? null)['payments']);

        return Vec\filter($payments, static fn (array $one): bool => $description === $one['description'])[0]['id'] ?? self::fail('no payment');
    }

    private function newEvent(string $name = 'Summer wedding'): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => $name,
            'type' => 'wedding',
            'startsAt' => '2027-06-12T14:00',
            'endsAt' => '2027-06-13T01:00',
            'timeZone' => 'Europe/London',
            'currency' => 'GBP',
            'hosts' => ['Funmi', 'Tayo'],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function setting(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/payment-reminders';
    }

    private function quotes(?string $eventId = null): string
    {
        return '/api/events/' . ($eventId ?? $this->eventId) . '/budget/quotes';
    }

    private function payments(string $id): string
    {
        return '/api/events/' . $this->eventId . '/budget/payments/' . $id;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, SeededRole $seeded, ?EventRole $on): User
    {
        $user = $this->account($address, $name);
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
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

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
