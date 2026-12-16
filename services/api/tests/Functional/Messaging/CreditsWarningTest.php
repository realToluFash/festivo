<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Guest\Reminder\AnswerReminders;
use App\Domain\Guest\Reminder\AutomaticCredits;
use App\Domain\Guest\Reminder\CreditsWarningChecker;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\NotificationPreference;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-163882: 48 hours before an automatic send the credits cannot cover, whoever manages billing is warned, once. */
final class CreditsWarningTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** Reply by 12 December: Reminders to answer's first send is on the 5th at 10:00 in London. */
    private const string FIRST_SEND = '2026-12-05T10:00:00+00:00';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-20T15:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
    }

    #[Test]
    public function aSendShortAt48HoursIsWarnedOnceInTheBellByEmailAndOnItsMessagesUntilATopUpClearsIt(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 2);
        $this->setCredits(0);

        $this->checkAt('2026-12-03T09:00:00Z');
        self::assertSame([], $this->warnings($event), 'more than 48 hours ahead, nothing is warned');

        $this->checkAt('2026-12-03T11:00:00Z');
        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings);
        self::assertSame('reminders', $warnings[0]['message']);
        self::assertSame(self::FIRST_SEND, $warnings[0]['sendsAt']);
        $one = Type\positive_int()->coerce($warnings[0]['credits']);
        self::assertGreaterThan($one, $this->row($event, 'reminders')['textsCredits'], 'the row counts every send still to go, the warning only its own');

        self::assertSame($this->owner->getId()->toRfc4122(), self::connection()->fetchOne('SELECT made_live_by_id FROM events WHERE id = ?', [$event]), 'the Owner made it live');
        self::assertSame(1, $this->bellItems(), 'one bell item for the Owner, who also made the event live');
        $feed = $this->as('GET', '/api/notifications');
        self::assertSame(200, $this->statusCode());
        $items = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($feed['items'] ?? null);
        $warnings = Vec\filter($items, static fn (array $item): bool => NotificationCategory::Messages->value === $item['category']);
        self::assertCount(1, $warnings);
        self::assertTrue($warnings[0]['hideCreatedAt']);
        self::assertSame(["Amara and Tobi's wedding · sends on Saturday 5 Dec at 10:00"], $warnings[0]['lines']);
        self::assertSame('/app/events/' . $event . '/messages', $warnings[0]['place']);
        self::assertCount(1, $this->emails(), 'and one email');
        $email = $this->emails()[0] ?? self::fail('no email');
        self::assertSame("Not enough credits for Reminders to answer: Amara and Tobi's wedding", $email->subject);
        self::assertSame('It sends on Saturday 5 Dec at 10:00. Email goes either way.', $email->preview);
        self::assertStringContainsString(Str\format('Reminders to answer for Amara and Tobi\'s wedding sends on Saturday 5 Dec at 10:00. This send needs about %d credits, more than the account has.', $one), $email->body);
        self::assertStringContainsString('Add credits: http', $email->body);
        self::assertStringContainsString('/app/settings/plan-and-billing?organisation=', $email->body);
        self::assertStringEndsWith("You're getting this because you can manage billing at Ìrè Events. To stop these emails, turn off Messages email in Notification settings.", $email->body);
        self::assertCount(2, Str\split($email->body, 'http'), 'the email keeps one link, its button');
        $this->assertFooterUnderTheCard($email, "You're getting this because you can manage billing at Ìrè Events. To stop these emails, turn off Messages email in Notification settings.", 'Add credits');

        $this->checkAt('2026-12-03T11:10:00Z');
        self::assertCount(1, $this->warnings($event));
        self::assertSame(1, $this->bellItems(), 'a second check raises nothing more');
        self::assertSame([], $this->emails());

        $this->setCredits(100000);
        $this->checkAt('2026-12-03T11:20:00Z');
        self::assertSame([], $this->warnings($event), 'a top-up clears the banner and the row mark');
        self::assertSame(0, $this->bellItems(), 'and the bell item');

        $this->setCredits(0);
        $this->checkAt('2026-12-03T11:30:00Z');
        self::assertSame([], $this->warnings($event), 'a cleared warning is not raised again for the same send');
    }

    #[Test]
    public function twoSendsOnTwoEventsThatEachFitButNotTogetherWarnTheLater(): void
    {
        $first = $this->live('2026-12-12');
        $this->guests($first, 1);
        $second = $this->live('2026-12-13');
        $this->guests($second, 1);
        $this->setCredits($this->firstSend($first) + $this->firstSend($second) - 1);

        $this->checkAt('2026-12-04T12:00:00Z');

        self::assertSame([], $this->warnings($first));
        self::assertCount(1, $this->warnings($second));
    }

    #[Test]
    public function theBalanceFallingInsideThe48HoursRaisesAWarning(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 2);
        $this->setCredits($this->firstSend($event));

        $this->checkAt('2026-12-04T09:00:00Z');
        self::assertSame([], $this->warnings($event), 'covered');

        $this->setCredits($this->firstSend($event) - 1);
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertCount(1, $this->warnings($event));
    }

    #[Test]
    public function aMovedSendKeepsItsWarningWithTheNewDateAndIsNotWarnedAgain(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');
        self::assertSame(["Amara and Tobi's wedding · sends on Saturday 5 Dec at 10:00"], $this->bellLines());
        self::connection()->executeStatement('UPDATE notification_items SET read_at = NOW() WHERE user_id = ?', [$this->owner->getId()->toRfc4122()]);

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-13', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-04T09:05:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings);
        self::assertSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-06T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertSame([], $this->emails(), 'a moved send is not warned about again');
        self::assertSame(["Amara and Tobi's wedding · sends on Sunday 6 Dec at 10:00"], $this->bellLines(), 'the bell item takes the new date');
        self::assertSame(0, Type\int()->coerce(self::connection()->fetchOne('SELECT COUNT(*) FROM notification_items WHERE user_id = ? AND read_at IS NULL', [$this->owner->getId()->toRfc4122()])), 'and stays read');
    }

    #[Test]
    public function anAskAgainDayGoingDoesNotMakeAWarnedSendANewOne(): void
    {
        $event = $this->live('2026-12-12');
        [$unsure] = $this->guests($event, 2);
        $this->setCredits(0);
        $this->checkAt('2026-12-03T11:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW(), ask_again = 'on', ask_again_on = '2026-12-04' WHERE id = ?", [$unsure]);
        self::em()->clear();
        self::connection()->transactional(static fn () => self::service(AnswerReminders::class)->plan(self::em()->find(Event::class, $event) ?? self::fail('no event')));
        self::mockTime(new DateTimeImmutable('2026-12-04T10:01:00Z'));
        $this->work();
        self::assertSame(1, Type\int()->coerce(self::connection()->fetchOne(
            'SELECT COUNT(*) FROM scheduled_notifications WHERE type = ? AND event_id = ? AND status = ?',
            [AnswerReminder::NAME, $event, ScheduledNotificationStatus::FannedOut->value],
        )), 'the ask-again day went');

        $this->checkAt('2026-12-04T10:05:00Z');

        self::assertSame([$id], Vec\map($this->warnings($event), static fn (array $warning): mixed => $warning['id']));
        self::assertSame('2026-12-05T10:00:00+00:00', $this->warnings($event)[0]['sendsAt']);
        self::assertSame([], $this->emails(), 'the same send is not warned about twice');
        self::assertSame(1, $this->bellItems());
    }

    #[Test]
    public function aReplyByMovedPastAWarnedSendClearsItAndHandsTheWarningToNoOtherSend(): void
    {
        $event = $this->live('2026-12-12');
        [, $unsure] = $this->guests($event, 2);
        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW() WHERE id = ?", [$unsure]);
        $this->setCredits(0);
        $this->checkAt('2026-12-03T11:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-10', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-04T09:00:00Z');

        self::assertSame([], $this->warnings($event), 'the 5 Dec send now falls on the 3rd, already past, so it will not go');
        self::assertSame(0, $this->bellItems());

        $this->checkAt('2026-12-05T10:30:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings, 'the 7 Dec send is warned at its own 48 hours');
        self::assertNotSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-07T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertCount(1, $this->emails());
    }

    #[Test]
    public function aMovedChooseByKeepsItsSendsWarningAndIsNotWarnedAgain(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-02T09:00:00Z'));
        $event = $this->live('2026-12-01');
        $course = $this->choosing($event, '2026-12-13');
        [$guest] = $this->guests($event, 1);
        $this->coming($guest);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T11:00:00Z');
        $warnings = $this->warnings($event);
        self::assertSame(['2026-12-06T10:00:00+00:00'], Vec\map($warnings, static fn (array $warning): mixed => $warning['sendsAt']));
        $id = $warnings[0]['id'];

        $this->chooseBy($event, $course, '2026-12-14');
        $this->checkAt('2026-12-04T11:05:00Z');

        $warnings = $this->warnings($event);
        self::assertSame([$id], Vec\map($warnings, static fn (array $warning): mixed => $warning['id']));
        self::assertSame('2026-12-07T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertSame([], $this->emails(), 'the same send is not warned about twice');
        self::assertSame(1, $this->bellItems());
    }

    #[Test]
    public function aReplyByMovedOntoAWarnedChooseBySendKeepsItsWarning(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-02T09:00:00Z'));
        $event = $this->live('2026-12-01');
        $this->choosing($event, '2026-12-13');
        [$guest] = $this->guests($event, 1);
        $this->coming($guest);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T11:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-13', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-04T11:05:00Z');

        $warnings = $this->warnings($event);
        self::assertSame([$id], Vec\map($warnings, static fn (array $warning): mixed => $warning['id']), 'the 6 Dec send is the same send, now planned by Reply by too');
        self::assertSame('2026-12-06T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertSame([], $this->emails());
        self::assertSame(1, $this->bellItems());
    }

    #[Test]
    public function theFirstOfTwoCoursesStoppingAskingKeepsTheirSendsWarning(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-02T09:00:00Z'));
        $event = $this->live('2026-12-01');
        $starter = $this->choosing($event, '2026-12-13');
        $this->choosing($event, '2026-12-13', 'Main');
        [$guest] = $this->guests($event, 1);
        $this->coming($guest);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T11:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        $this->as('DELETE', '/api/events/' . $event . '/menu/courses/' . $starter);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        $this->checkAt('2026-12-04T11:05:00Z');

        $warnings = $this->warnings($event);
        self::assertSame([$id], Vec\map($warnings, static fn (array $warning): mixed => $warning['id']), 'the 6 Dec send still goes for Main');
        self::assertSame('2026-12-06T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertSame([], $this->emails());
        self::assertSame(1, $this->bellItems());
    }

    #[Test]
    public function theFirstOfTwoCoursesMovingADayLaterLeavesTheWarningOnTheSendThatStayed(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-02T09:00:00Z'));
        $event = $this->live('2026-12-01');
        $starter = $this->choosing($event, '2026-12-13');
        $this->choosing($event, '2026-12-13', 'Main');
        [$guest] = $this->guests($event, 1);
        $this->coming($guest);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T11:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        $this->chooseBy($event, $starter, '2026-12-14');
        $this->checkAt('2026-12-04T11:05:00Z');

        $warnings = $this->warnings($event);
        self::assertSame($id, $warnings[0]['id'] ?? null, 'the 6 Dec send still goes for Main, and keeps its warning');
        self::assertSame('2026-12-06T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertCount(1, $warnings, "Starter's 7 Dec send is more than 48 hours away");
        self::assertSame([], $this->emails());
        self::assertSame(1, $this->bellItems());
    }

    #[Test]
    public function aReplyByExtendedAfterAWarnedSendHasGoneWarnsTheNewSend(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        $this->checkAt('2026-12-05T10:30:00Z');
        self::assertSame([], $this->warnings($event), 'the 5 Dec send has gone');

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-20', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-11T11:00:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings, 'the 13 Dec send is a new send');
        self::assertNotSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-13T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertCount(1, $this->emails());
    }

    #[Test]
    public function twoWarnedSendsBothMovingADayLaterKeepTheirWarnings(): void
    {
        $ids = $this->twoCoursesWarned('2026-12-13', '2026-12-14');

        $this->chooseBy($ids['event'], $ids['main'], '2026-12-15');
        $this->chooseBy($ids['event'], $ids['starter'], '2026-12-14');
        $this->checkAt('2026-12-05T11:05:00Z');

        self::assertEquals([
            $ids['warnings']['2026-12-06T10:00:00+00:00'] => '2026-12-07T10:00:00+00:00',
            $ids['warnings']['2026-12-07T10:00:00+00:00'] => '2026-12-08T10:00:00+00:00',
        ], $this->sendsAtById($ids['event']));
        self::assertSame([], $this->emails());
        self::assertSame(2, $this->bellItems());
    }

    #[Test]
    public function twoWarnedSendsSwappingDaysKeepTheirWarnings(): void
    {
        $ids = $this->twoCoursesWarned('2026-12-13', '2026-12-14');

        $this->chooseBy($ids['event'], $ids['starter'], '2026-12-14');
        $this->chooseBy($ids['event'], $ids['main'], '2026-12-13');
        $this->checkAt('2026-12-05T11:05:00Z');

        self::assertEquals([
            $ids['warnings']['2026-12-07T10:00:00+00:00'] => '2026-12-06T10:00:00+00:00',
            $ids['warnings']['2026-12-06T10:00:00+00:00'] => '2026-12-07T10:00:00+00:00',
        ], $this->sendsAtById($ids['event']), "each warning follows its course's send");
        self::assertSame([], $this->emails());
        self::assertSame(2, $this->bellItems());
    }

    #[Test]
    public function aTopUpBeforeAWarnedSendThenAnExtendedReplyByWarnsTheNewSend(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        $this->setCredits(100000);
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertSame([], $this->warnings($event), 'the top-up clears it before the 5 Dec send');
        $this->checkAt('2026-12-05T10:30:00Z');

        $this->setCredits(0);
        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-20', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-11T11:00:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings, 'the 13 Dec send is a new send');
        self::assertNotSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-13T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertCount(1, $this->emails());
    }

    #[Test]
    public function aClearedWarningWhoseSendMovesLaterAndRunsShortAgainIsNotRaisedAgain(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $this->setCredits(100000);
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertSame([], $this->warnings($event));

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-14', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-04T09:10:00Z');

        $this->setCredits(0);
        $this->checkAt('2026-12-06T11:00:00Z');

        self::assertSame([], $this->warnings($event), 'the 5 Dec send moved to 7 Dec, and its warning was cleared');
        self::assertSame([], $this->emails());
        self::assertSame(0, $this->bellItems());
    }

    #[Test]
    public function aClearedWarningWhoseSendWasOffWhenItsTimePassedFollowsItWhenItComesBack(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        self::assertCount(1, $this->warnings($event));

        $this->as('PUT', '/api/events/' . $event . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertSame([], $this->warnings($event));

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-14', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-06T11:00:00Z');

        $this->as('PUT', '/api/events/' . $event . '/automatic-messages/reminders', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-06T11:05:00Z');

        self::assertSame([], $this->warnings($event), 'the 5 Dec send never went: it is the 7 Dec send, already warned');
        self::assertSame([], $this->emails());
        self::assertSame(0, $this->bellItems());
    }

    #[Test]
    public function aWarnedSendThatWentByEmailOnlyIsSpentSoTheNextSendIsWarned(): void
    {
        $event = $this->live('2026-12-12');
        [$guest] = $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        self::connection()->executeStatement('UPDATE guests SET mobile = NULL WHERE id = ?', [$guest]);
        self::em()->clear();
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertSame([], $this->warnings($event), 'email only, the send needs no credits');
        $this->checkAt('2026-12-05T10:30:00Z');

        self::connection()->executeStatement("UPDATE guests SET mobile = '+2348031234501' WHERE id = ?", [$guest]);
        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-20', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-11T11:00:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings, 'the 5 Dec send went by email, so the 13 Dec send is a new one');
        self::assertNotSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-13T10:00:00+00:00', $warnings[0]['sendsAt']);
    }

    #[Test]
    public function aWarnedSendThatWentWhenNobodyOwedAnAnswerIsSpentSoTheNextSendIsWarned(): void
    {
        $event = $this->live('2026-12-12');
        [$guest] = $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        $this->coming($guest);
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertSame([], $this->warnings($event), 'nobody owes an answer, so the send needs no credits');
        $this->checkAt('2026-12-05T10:30:00Z');

        self::connection()->executeStatement('UPDATE guests SET reply = NULL, replied_at = NULL WHERE id = ?', [$guest]);
        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-20', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-11T11:00:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings, 'the 5 Dec send went to nobody, so the 13 Dec send is a new one');
        self::assertNotSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-13T10:00:00+00:00', $warnings[0]['sendsAt']);
    }

    #[Test]
    public function aClearedWarningWhoseEventWasPausedWhenItsTimePassedFollowsItWhenItIsResumed(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $this->setCredits(100000);
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertSame([], $this->warnings($event));

        $this->as('POST', '/api/events/' . $event . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-04T09:10:00Z');
        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-14', 'id' => $event]);
        self::em()->clear();
        $this->setCredits(0);
        $this->checkAt('2026-12-06T11:00:00Z');

        $this->as('POST', '/api/events/' . $event . '/resume');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-06T11:05:00Z');

        self::assertSame([], $this->warnings($event), 'the 5 Dec send never went: it is the 7 Dec send, already warned and cleared');
        self::assertSame([], $this->emails());
        self::assertSame(0, $this->bellItems());
    }

    #[Test]
    public function aSendScheduledWithin48HoursIsCheckedWhenItIsScheduled(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-04T09:00:00Z'));
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);

        $this->checkAt('2026-12-04T09:05:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings);
        self::assertSame(self::FIRST_SEND, $warnings[0]['sendsAt']);
    }

    #[Test]
    public function aGuestSayingComingRaisesABeforeYouComeWarningThatTextsSwitchedOffClear(): void
    {
        $event = $this->live('2026-12-12');
        [$guest] = $this->guests($event, 1);
        $this->beforeYouComeOnlyWithTexts($event);
        $this->setCredits(0);

        $this->checkAt('2026-12-16T11:00:00Z');
        self::assertSame([], $this->warnings($event), 'nobody is coming, so the day texts nobody');

        $this->coming($guest);
        $this->checkAt('2026-12-16T11:05:00Z');
        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings);
        self::assertSame('beforeYouCome', $warnings[0]['message']);
        self::assertSame('2026-12-18T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertSame(1, $this->bellItems());
        self::assertSame("Not enough credits for Before you come: Amara and Tobi's wedding", ($this->emails()[0] ?? self::fail('no email'))->subject);

        $this->as('PUT', '/api/events/' . $event . '/automatic-messages/before-you-come/texts', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-16T11:10:00Z');

        self::assertSame([], $this->warnings($event), 'switched to email only, the banner and the row mark clear');
        self::assertSame(0, $this->bellItems(), 'and the bell item');
    }

    #[Test]
    public function aSendThatGoesAtOnceIsNeverWarned(): void
    {
        $event = $this->live('2026-12-12');
        [$early, $late] = $this->guests($event, 2);
        $this->beforeYouComeOnlyWithTexts($event);
        $this->coming($early);
        self::mockTime(new DateTimeImmutable('2026-12-18T10:01:00Z'));
        $this->work();
        $this->setCredits(0);

        $this->coming($late);
        $this->checkAt('2026-12-18T10:30:00Z');

        self::assertSame([], $this->warnings($event), "a late Coming's Before you come goes at once");
        self::assertSame(0, $this->bellItems());
    }

    #[Test]
    public function theMemberWhoMadeTheEventLiveWithoutBillingManageIsToldOnceWithTheMessagesButtonAndTheirFooter(): void
    {
        $admin = $this->member(SeededRole::Admin);
        $event = $this->live('2026-12-12');
        self::connection()->executeStatement('UPDATE events SET made_live_by_id = ? WHERE id = ?', [$admin->getId()->toRfc4122(), $event]);
        $this->guests($event, 1);
        $this->setCredits(0);

        $this->checkAt('2026-12-04T09:00:00Z');

        self::assertSame(1, $this->bellItems($admin));
        self::assertSame(1, $this->bellItems());
        self::assertCount(1, $this->emails(), 'the Owner, who manages billing');
        $emails = $this->emails($admin);
        self::assertCount(1, $emails);
        $email = $emails[0];
        self::assertStringContainsString('Ask someone who manages billing to add credits before then.', $email->body);
        self::assertStringContainsString("Open the event's Messages: http", $email->body);
        self::assertStringContainsString('/app/events/' . $event . '/messages', $email->body);
        self::assertStringNotContainsString('plan-and-billing', $email->body);
        $this->assertFooterUnderTheCard($email, "You're getting this because you made Amara and Tobi's wedding live at Ìrè Events. To stop these emails, turn off Messages email in Notification settings.", "Open the event's Messages");
    }

    #[Test]
    public function aMutedEventAndTheMessagesEmailSwitchOffLeaveTheWarningInTheBellOnly(): void
    {
        $muted = $this->live('2026-12-12');
        $this->guests($muted, 1);
        $this->as('PUT', '/api/events/' . $muted . '/mute', ['muted' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->setCredits(0);

        $this->checkAt('2026-12-04T09:00:00Z');

        self::assertCount(1, $this->warnings($muted));
        self::assertSame(1, $this->bellItems(), 'a muted event is in the bell');
        self::assertSame([], $this->emails(), 'and nowhere else');

        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        self::em()->persist(new NotificationPreference($owner, NotificationCategory::Messages, NotificationChannel::Email, false));
        self::em()->flush();
        $this->setCredits(100000);
        $other = $this->live('2026-12-13');
        $this->guests($other, 1);
        $this->setCredits(0);

        $this->checkAt('2026-12-05T09:00:00Z');

        self::assertCount(1, $this->warnings($other));
        self::assertSame(2, $this->bellItems(), 'with Messages email off, the bell still has it');
        self::assertSame([], $this->emails(), 'and no email goes');
    }

    #[Test]
    public function anEmailOnlySendAndAPausedEventsSendAreNeverWarned(): void
    {
        $email = $this->live('2026-12-12');
        $this->guests($email, 2, ['email']);
        $paused = $this->live('2026-12-12');
        $this->guests($paused, 2);
        $this->as('POST', '/api/events/' . $paused . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->setCredits(0);

        $this->checkAt('2026-12-04T09:00:00Z');

        self::assertSame([], $this->warnings($email));
        self::assertSame([], $this->warnings($paused));
        self::assertSame(0, $this->bellItems());
    }

    #[Test]
    public function aSendSwitchedOffClearsItsWarning(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        self::assertCount(1, $this->warnings($event));

        $this->as('PUT', '/api/events/' . $event . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-04T09:05:00Z');

        self::assertSame([], $this->warnings($event));
        self::assertSame(0, $this->bellItems());
    }

    private function checkAt(string $at): void
    {
        self::service(RecordingEmailSender::class)->sent = [];
        self::mockTime(new DateTimeImmutable($at));
        $checker = self::service(CreditsWarningChecker::class);

        foreach ($checker->organisations() as $id) {
            $checker->check(Uuid::fromString($id));
        }

        $this->work();
    }

    /** @return array{event: string, starter: string, main: string, warnings: array<string, string>} the warnings' ids by their send's time */
    private function twoCoursesWarned(string $starterBy, string $mainBy): array
    {
        self::mockTime(new DateTimeImmutable('2026-12-02T09:00:00Z'));
        $event = $this->live('2026-12-01');
        $starter = $this->choosing($event, $starterBy);
        $main = $this->choosing($event, $mainBy, 'Main');
        [$guest] = $this->guests($event, 1);
        $this->coming($guest);
        $this->setCredits(0);
        $this->checkAt('2026-12-05T11:00:00Z');
        $warnings = Dict\flip($this->sendsAtById($event));
        self::assertSame(['2026-12-06T10:00:00+00:00', '2026-12-07T10:00:00+00:00'], Vec\sort(Vec\keys($warnings)));
        self::assertSame(2, $this->bellItems());

        return ['event' => $event, 'starter' => $starter, 'main' => $main, 'warnings' => $warnings];
    }

    /** @return array<string, string> each warning's send time by its id */
    private function sendsAtById(string $eventId): array
    {
        $byId = [];

        foreach ($this->warnings($eventId) as $warning) {
            $byId[Type\string()->coerce($warning['id'])] = Type\string()->coerce($warning['sendsAt']);
        }

        return $byId;
    }

    /** @return list<array<string, mixed>> */
    private function warnings(string $eventId): array
    {
        $card = $this->as('GET', '/api/events/' . $eventId . '/automatic-messages');
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['creditsWarnings'] ?? self::fail('no creditsWarnings'));
    }

    /** @return array<string, mixed> */
    private function row(string $eventId, string $key): array
    {
        $card = $this->as('GET', '/api/events/' . $eventId . '/automatic-messages');

        return Iter\first(Vec\filter(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['rows'] ?? []),
            static fn (array $row): bool => $key === $row['key'],
        )) ?? self::fail('no ' . $key . ' row');
    }

    private function firstSend(string $eventId): int
    {
        $event = self::em()->find(Event::class, $eventId) ?? self::fail('no event');

        return Type\positive_int()->coerce(Iter\first(self::service(AutomaticCredits::class)->sends($event))['credits'] ?? null);
    }

    private function bellItems(?User $of = null): int
    {
        return Type\int()->coerce(self::connection()->fetchOne("SELECT COUNT(*) FROM notification_items WHERE user_id = ? AND category = 'messages'", [($of ?? $this->owner)->getId()->toRfc4122()]));
    }

    /** @return list<string> */
    private function bellLines(): array
    {
        $lines = self::connection()->fetchFirstColumn("SELECT lines FROM notification_items WHERE user_id = ? AND category = 'messages'", [$this->owner->getId()->toRfc4122()]);

        return Vec\flat_map($lines, static fn (mixed $json): array => Type\vec(Type\string())->coerce(Json\decode(Type\string()->coerce($json))));
    }

    /** @return list<RenderedNotification> */
    private function emails(?User $to = null): array
    {
        $to ??= $this->owner;

        return Vec\map(
            Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $one): bool => $one['recipient']->id->equals($to->getId())),
            static fn (array $one): RenderedNotification => $one['notification'],
        );
    }

    private function assertFooterUnderTheCard(RenderedNotification $email, string $footer, string $button): void
    {
        $html = self::service(MemberEmailHtml::class)->of($email, 'en');
        $card = Str\split($html, '</td></tr>', 2);
        self::assertCount(2, $card);
        self::assertStringNotContainsString(\htmlspecialchars($footer, \ENT_QUOTES | \ENT_HTML5), $card[0], 'the footer is not in the card');
        self::assertStringContainsString(\htmlspecialchars($footer, \ENT_QUOTES | \ENT_HTML5), $card[1], 'it is under it');
        self::assertCount(2, Str\split($html, 'class="button"'), 'one button');
        self::assertStringContainsString('>' . \htmlspecialchars($button, \ENT_QUOTES | \ENT_HTML5) . '</a>', $html);
    }

    private function member(SeededRole $seeded): User
    {
        $user = self::service(UserRegistrar::class)->register('member@ire.events', 'Kemi', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $seeded]);
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function beforeYouComeOnlyWithTexts(string $eventId): void
    {
        $path = '/api/events/' . $eventId . '/automatic-messages';
        $this->as('PUT', $path . '/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PUT', $path . '/before-you-come', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PUT', $path . '/before-you-come/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return string the id of a course whose guests choose, its picks closing on the day given */
    private function choosing(string $eventId, string $chooseBy, string $name = 'Starter'): string
    {
        $course = $this->as('POST', '/api/events/' . $eventId . '/menu/courses', ['name' => $name, 'servedAt' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($course));
        $id = Type\string()->coerce($course['courseId'] ?? null);

        foreach (['Pepper soup', 'Asun'] as $name) {
            $this->as('POST', '/api/events/' . $eventId . '/menu/courses/' . $id . '/dishes', ['name' => $name, 'containsNone' => true, 'onlyForEvent' => true]);
            self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        }

        $this->chooseBy($eventId, $id, $chooseBy);

        return $id;
    }

    private function chooseBy(string $eventId, string $courseId, string $day): void
    {
        $dish = Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM menu_dishes WHERE course_id = ? ORDER BY position LIMIT 1', [$courseId]));
        $name = Type\string()->coerce(self::connection()->fetchOne('SELECT name FROM menu_courses WHERE id = ?', [$courseId]));
        $this->as('PUT', '/api/events/' . $eventId . '/menu/courses/' . $courseId, ['name' => $name, 'answer' => 'choose', 'skippable' => false, 'default' => ['dish' => $dish, 'chooseBy' => $day]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
    }

    private function coming(string $guestId): void
    {
        self::connection()->executeStatement("UPDATE guests SET reply = 'coming', replied_at = NOW() WHERE id = ?", [$guestId]);
        self::em()->clear();
    }

    /**
     * @param list<string> $channels
     *
     * @return list<string> the guests' ids
     */
    private function guests(string $eventId, int $count, array $channels = ['email', 'sms']): array
    {
        $ids = [];

        foreach (Vec\range(1, $count) as $n) {
            $body = $this->as('POST', '/api/events/' . $eventId . '/guests', ['fullName' => 'Guest ' . $n, 'email' => 'guest' . $n . '@example.test']);
            self::assertSame(201, $this->statusCode(), Json\encode($body));
            $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
            $ids[] = $id;
            self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => '+23480312345' . Str\pad_left((string) $n, 2, '0'), 'id' => $id]);
        }

        self::em()->clear();
        $sent = $this->as('POST', '/api/events/' . $eventId . '/messages', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        self::service(RecordingEmailSender::class)->sent = [];

        return $ids;
    }

    private function live(string $replyBy): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara and Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => 'Europe/London', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts, venue_name = :venue, reply_by = :replyBy WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'venue' => 'The Grand Ballroom', 'replyBy' => $replyBy, 'id' => $id]);
        self::em()->clear();
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE events SET answer_reminder_texts = true WHERE id = :id', ['id' => $id]);

        return $id;
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 100 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    private function setCredits(int $credits): void
    {
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => SecureRandom\string(16),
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
