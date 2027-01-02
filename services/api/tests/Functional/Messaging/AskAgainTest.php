<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Guest\Reply\GuestAskAgain;
use App\Domain\Guest\Reply\ReplyReceipt;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\NotificationAudienceKind;
use App\Enum\Plan;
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
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-1363: a Not sure yet guest chooses when to be asked again, and Reminders to answer asks them that day. The event starts Thursday 14 Nov 2030 at 16:00 in Lagos. */
final class AskAgainTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string EVENT = "Amara & Tobi's wedding";

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2030-10-01T08:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->draft('Africa/Lagos');
    }

    #[Test]
    public function afterNotSureYetThePageOffersEachDateThatQualifiesTodayInTheEventsZone(): void
    {
        $this->publish();
        $token = $this->token($this->guest('Tolu Bello', 'tolu@example.test'));
        self::mockTime(new DateTimeImmutable('2030-10-15T23:30:00Z'));

        $page = $this->answer($token, 'maybe');

        self::assertSame([
            'state' => 'question',
            'on' => null,
            'options' => [
                ['key' => 'week', 'on' => '2030-10-23'],
                ['key' => 'twoWeeks', 'on' => '2030-10-30'],
                ['key' => 'weekBefore', 'on' => '2030-11-07'],
                ['key' => 'never', 'on' => null],
            ],
            'replyBy' => false,
        ], $page['askAgain'] ?? null);
        self::assertNull($this->answer($token, 'coming')['askAgain'] ?? null);
    }

    #[Test]
    public function withReplyByTheThirdIsThreeDaysBeforeAnswersCloseAndNothingAfterReplyByIsOffered(): void
    {
        $this->patch(['replyBy' => '2030-10-27']);
        $this->publish();
        $token = $this->token($this->guest('Tolu Bello', 'tolu@example.test'));
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));

        self::assertSame(
            [['key' => 'week', 'on' => '2030-10-22'], ['key' => 'beforeClose', 'on' => '2030-10-24'], ['key' => 'never', 'on' => null]],
            $this->answer($token, 'maybe')['askAgain']['options'] ?? null,
        );

        self::mockTime(new DateTimeImmutable('2030-10-24T08:00:00Z'));
        self::assertSame(['state' => 'none', 'options' => []], Dict\select_keys($this->open($token)['askAgain'] ?? [], ['state', 'options']));
    }

    #[Test]
    public function theChosenDayAsksThemInPlaceOfTheAutomaticAskAndTheHostReadsWhen(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $this->guest('Kemi Bello', 'kemi@example.test', 'maybe');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');

        $page = $this->choose($token, 'week');

        self::assertSame(200, $this->statusCode(), Json\encode($page));
        self::assertSame(['state' => 'will', 'on' => '2030-10-22'], Dict\select_keys($page['askAgain'] ?? [], ['state', 'on']));
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);
        self::assertSame(['2030-10-22 09:00:00' => ['askAgain'], '2030-10-31 09:00:00' => ['notSure']], $this->pending());

        self::mockTime(new DateTimeImmutable('2030-10-22T09:00:00Z'));
        $this->work();
        self::assertSame(['tolu@example.test'], $this->sentTo());
        self::assertSame('Still not sure about ' . self::EVENT . '?', $this->toGuests()[0]['notification']->subject);
        self::assertSame(['kind' => 'asked', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);
        self::assertSame('none', $this->open($token)['askAgain']['state'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();
        self::assertSame(['tolu@example.test', 'kemi@example.test'], $this->sentTo());
    }

    #[Test]
    public function dontAskMeAgainMeansNeitherAskAndASecondSaveIsTheOneAsk(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');

        $this->choose($token, 'week');
        $page = $this->choose($token, 'never');

        self::assertSame('wont', $page['askAgain']['state'] ?? null);
        self::assertSame(['kind' => 'wont'], $this->row($guest)['askAgain'] ?? null);
        self::assertSame(['2030-10-31 09:00:00' => ['notSure']], $this->pending());

        foreach (['2030-10-22T09:00:00Z', '2030-10-31T09:00:00Z'] as $at) {
            self::mockTime(new DateTimeImmutable($at));
            $this->work();
        }

        self::assertSame([], $this->sentTo());
    }

    #[Test]
    public function anOptionNotOfferedNowIsRefused422AndAnotherReplyIsRefused409WithNothingSaved(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');

        $this->choose($token, 'beforeClose');
        self::assertSame([422, 'when'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);

        self::mockTime(new DateTimeImmutable('2030-11-02T08:00:00Z'));
        $this->choose($token, 'twoWeeks');
        self::assertSame(422, $this->statusCode());
        self::assertSame('question', $this->open($token)['askAgain']['state'] ?? null);

        $this->answer($token, 'coming');
        $this->choose($token, 'week');
        self::assertSame([409, ErrorCode::ReplyChanged->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertNull($this->row($guest)['askAgain'] ?? null);
    }

    #[Test]
    public function aDayThatMovedSinceThePageShowedItIsRefused422WithNothingSaved(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->patch(['replyBy' => '2030-10-30']);

        $this->choose($token, 'beforeClose', '2030-10-29');
        self::assertSame([422, 'when'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);
        self::assertNull($this->row($guest)['askAgain'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-15T23:30:00Z'));
        $this->choose($token, 'week', '2030-10-22');
        self::assertSame(422, $this->statusCode());
        self::assertSame('question', $this->open($token)['askAgain']['state'] ?? null);

        $this->choose($token, 'never', '2030-10-22');
        self::assertSame(422, $this->statusCode());
        self::assertNull($this->row($guest)['askAgain'] ?? null);

        $this->choose($token, 'week', '2030-10-23');
        self::assertSame(['kind' => 'will', 'on' => '2030-10-23'], $this->row($guest)['askAgain'] ?? null);
    }

    #[Test]
    public function anotherReplyCancelsTheAskAndNotSureYetAfterItAsksTheQuestionAgain(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'week');

        self::assertSame('will', $this->answer($token, 'maybe')['askAgain']['state'] ?? null);
        $this->answer($token, 'notComing');
        self::assertSame('question', $this->answer($token, 'maybe')['askAgain']['state'] ?? null);
        self::assertNull($this->row($guest)['askAgain'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-22T09:00:00Z'));
        $this->work();
        self::assertSame([], $this->sentTo());
    }

    #[Test]
    public function aSavedAskGoesWithTheSwitchOffAndTheCardCountsNeitherIt(): void
    {
        $this->publish();
        $token = $this->token($this->guest('Tolu Bello', 'tolu@example.test'));
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'week');

        $off = $this->switchTo(false);

        self::assertSame(0, Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($off['rows'] ?? [])[0]['waiting'] ?? null);
        self::assertSame(['2030-10-22 09:00:00' => ['askAgain']], $this->pending());

        self::mockTime(new DateTimeImmutable('2030-10-22T09:00:00Z'));
        $this->work();
        self::assertSame(['tolu@example.test'], $this->sentTo());
    }

    #[Test]
    public function aNewStartThatRulesTheDayOutRecordsItTooLateAndLeavesThemToTheAutomaticAsk(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'weekBefore');

        $this->patch(['startsAt' => '2030-11-09T16:00', 'endsAt' => '2030-11-10T02:00']);
        $this->patch(['startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00']);

        self::assertNull($this->row($guest)['askAgain'] ?? null);
        self::assertSame('none', $this->open($token)['askAgain']['state'] ?? null);
        self::assertSame(['2030-10-31 09:00:00' => ['notSure']], $this->pending());

        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();
        self::assertSame(['tolu@example.test'], $this->sentTo());
    }

    #[Test]
    public function aSaveAfterTheAskHasGoneIsRefused422AndNothingIsAskedTwice(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'week');

        self::mockTime(new DateTimeImmutable('2030-10-22T09:00:00Z'));
        $this->work();
        $this->choose($token, 'twoWeeks');

        self::assertSame([422, 'when'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);
        self::assertSame(['kind' => 'asked', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);
        self::assertSame(['2030-10-31 09:00:00' => ['notSure']], $this->pending());
    }

    #[Test]
    public function aSaveAfterTheDayWasTooLateIsRefused422AndLeavesThemToTheAutomaticAsk(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'weekBefore');
        $this->patch(['startsAt' => '2030-11-09T16:00', 'endsAt' => '2030-11-10T02:00']);
        $this->patch(['startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00']);

        $this->choose($token, 'week');

        self::assertSame([422, 'when'], [$this->statusCode(), $this->last()['violations'][0]['propertyPath'] ?? null]);
        self::assertNull($this->row($guest)['askAgain'] ?? null);
        self::assertSame(['2030-10-31 09:00:00' => ['notSure']], $this->pending());
    }

    #[Test]
    public function aReplyByEarlierThanTheDayRecordsItTooLateAndMovingItBackDoesNotRestoreIt(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'beforeClose');
        self::assertSame(['kind' => 'will', 'on' => '2030-10-29'], $this->row($guest)['askAgain'] ?? null);

        $this->patch(['replyBy' => '2030-10-25']);
        $this->patch(['replyBy' => '2030-11-01']);

        self::assertNull($this->row($guest)['askAgain'] ?? null);
        self::assertSame('none', $this->open($token)['askAgain']['state'] ?? null);
        self::assertNotContains('askAgain', Vec\flatten(Vec\values($this->pending())));
    }

    #[Test]
    public function theHostsLineFollowsTheSendAndAnAskThatGoesOnNoChannelLeavesThemToTheAutomaticAsk(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'week');

        self::mockTime(new DateTimeImmutable('2030-10-21T12:00:00Z'));
        $this->as('POST', '/api/events/' . $this->eventId . '/pause');
        self::mockTime(new DateTimeImmutable('2030-10-22T09:00:00Z'));
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);
        $this->work();

        self::assertSame([], $this->sentTo());
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-22T10:30:00Z'));
        $this->as('POST', '/api/events/' . $this->eventId . '/resume');
        $this->work();

        self::assertSame([], $this->sentTo());
        self::assertNull($this->row($guest)['askAgain'] ?? null);
        self::assertSame('none', $this->open($token)['askAgain']['state'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();
        self::assertSame(['tolu@example.test'], $this->sentTo());
    }

    #[Test]
    public function aTextHeldForCreditsKeepsTheHostsLineAtWillAndAnotherGuestsDayDoesNotAskThemTwice(): void
    {
        $this->publish();
        $this->setCredits(100000);
        $guest = $this->textOnly('Tolu Bello', '+2348031234567');
        $kemi = $this->guest('Kemi Bello', 'kemi@example.test');
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($this->token($guest), 'maybe');
        $this->choose($this->token($guest), 'week');
        self::mockTime(new DateTimeImmutable('2030-10-16T08:00:00Z'));
        $this->answer($this->token($kemi), 'maybe');
        $this->choose($this->token($kemi), 'week');
        $this->setCredits(0);

        self::mockTime(new DateTimeImmutable('2030-10-22T09:30:00Z'));
        $this->work();

        self::assertSame([], $this->texted());
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-23T09:30:00Z'));
        $this->work();

        self::assertSame(['kemi@example.test'], $this->sentTo());
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2030-10-23T09:40:00Z'));
        $this->work();

        self::assertSame(['+2348031234567'], $this->texted());
        self::assertSame(['kind' => 'asked', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();
        self::assertSame(['+2348031234567'], $this->texted());
    }

    #[Test]
    public function aTextHeldPastReplyByLapsesThereAndLeavesTheHostsLineWithoutTheAsk(): void
    {
        $this->patch(['replyBy' => '2030-10-23']);
        $this->publish();
        $this->setCredits(100000);
        $guest = $this->textOnly('Tolu Bello', '+2348031234567');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');
        $this->choose($token, 'week');
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);
        $this->setCredits(0);

        self::mockTime(new DateTimeImmutable('2030-10-22T09:30:00Z'));
        $this->work();
        self::assertSame(['kind' => 'will', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2030-10-24T08:00:00Z'));
        $this->work();

        self::assertSame([], $this->texted());
        self::assertNull($this->row($guest)['askAgain'] ?? null);
        self::assertContains(['guestId' => $guest, 'channel' => 'sms', 'state' => 'not_sent', 'reason' => 'too_late'], Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', '/api/events/' . $this->eventId . '/messages/automatic/reminders/2030-10-22')['send']['deliveries'] ?? []),
            static fn (array $one): array => Dict\select_keys($one, ['guestId', 'channel', 'state', 'reason']),
        ));
    }

    #[Test]
    public function whileTheirTextWaitsAnotherGuestsDayDoesNotEmailThemTheAskAgain(): void
    {
        $this->publish();
        $this->setCredits(100000);
        $guest = $this->invitedBy('Tolu Bello', 'tolu@example.test', '+2348031234567', ['email', 'sms']);
        $kemi = $this->guest('Kemi Bello', 'kemi@example.test');
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($this->token($guest), 'maybe');
        $this->choose($this->token($guest), 'week');
        self::mockTime(new DateTimeImmutable('2030-10-16T08:00:00Z'));
        $this->answer($this->token($kemi), 'maybe');
        $this->choose($this->token($kemi), 'week');
        $this->setCredits(0);

        self::mockTime(new DateTimeImmutable('2030-10-22T09:30:00Z'));
        $this->work();
        self::assertSame(['tolu@example.test'], $this->sentTo());
        self::assertSame(['kind' => 'asked', 'on' => '2030-10-22'], $this->row($guest)['askAgain'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-23T09:30:00Z'));
        $this->work();

        self::assertSame(['tolu@example.test', 'kemi@example.test'], $this->sentTo());
        self::assertSame([], $this->texted());
    }

    #[Test]
    public function eachSaveThatChangesTheChoiceReadsInTheAuditLogAsOneWhenToAskAgainLine(): void
    {
        $this->publish();
        $guest = $this->guest('Tolu Bello', 'tolu@example.test');
        $token = $this->token($guest);
        self::mockTime(new DateTimeImmutable('2030-10-15T08:00:00Z'));
        $this->answer($token, 'maybe');

        foreach ([['week', '2030-10-22'], ['week', '2030-10-22'], ['twoWeeks', '2030-10-29'], ['never', null], ['never', null]] as $minute => [$when, $on]) {
            self::mockTime(new DateTimeImmutable('2030-10-15T08:0' . $minute . ':00Z'));
            $this->choose($token, $when, $on);
        }

        self::service(PlanChanger::class)->change($this->organisation, Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
        self::mockTime(false);
        $log = $this->as('GET', Str\format('/api/orgs/%s/audit-log?type=guests', $this->organisation->getId()->toRfc4122()));
        $chosen = Vec\filter(
            Type\vec(Type\shape(['action' => Type\string(), 'what' => Type\string(), 'changes' => Type\vec(Type\string())], true))->coerce($log['entries'] ?? null),
            static fn (array $entry): bool => GuestAskAgain::CHOSEN === $entry['action'],
        );

        self::assertSame([
            ['Tolu Bello chose when to be asked again', ['When to ask again: None → Oct 22, 2030']],
            ['Tolu Bello chose when to be asked again', ['When to ask again: Oct 22, 2030 → Oct 29, 2030']],
            ['Tolu Bello chose when to be asked again', ['When to ask again: Oct 29, 2030 → Don’t ask me again']],
        ], Vec\reverse(Vec\map($chosen, static fn (array $entry): array => [$entry['what'], $entry['changes']])));
    }

    private function textOnly(string $name, string $mobile): string
    {
        return $this->invitedBy($name, null, $mobile, ['sms']);
    }

    /** @param list<string> $channels */
    private function invitedBy(string $name, ?string $email, string $mobile, array $channels): string
    {
        $id = $this->guest($name, $email);
        self::connection()->executeStatement('UPDATE guests SET invited_at = NULL WHERE id = :id', ['id' => $id]);
        (self::em()->find(Guest::class, $id) ?? self::fail('no guest'))->setMobile($mobile);
        self::em()->flush();
        self::em()->clear();
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'chosen', 'guestIds' => [$id], 'channels' => $channels]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        self::service(RecordingEmailSender::class)->sent = [];
        self::service(RecordingTextMessageSender::class)->sent = [];

        return $id;
    }

    private function setCredits(int $credits): void
    {
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    /** @return list<string> */
    private function texted(): array
    {
        return Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']);
    }

    /** @return list<?string> */
    private function sentTo(): array
    {
        return Vec\map($this->toGuests(), static fn (array $one): ?string => $one['recipient']->emailAddress);
    }

    /** @return array<string, mixed> */
    private function row(string $guest): array
    {
        $list = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', '/api/events/' . $this->eventId . '/guests')['guests'] ?? null);

        return Iter\search($list, static fn (array $row): bool => $row['id'] === $guest) ?? self::fail('no such guest');
    }

    private function token(string $guest): string
    {
        $body = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token');
    }

    /** @return array<string, mixed> */
    private function open(#[SensitiveParameter] string $token): array
    {
        return $this->anonymous('/api/guest-links/page', ['token' => $token]);
    }

    /** @return array<string, mixed> */
    private function answer(#[SensitiveParameter] string $token, string $answer): array
    {
        $page = $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => $answer]);
        self::assertSame(200, $this->statusCode(), Json\encode($page));

        return $page;
    }

    /**
     * @param ?string $on the day the page showed under `$when`; by default the one it shows now, as a page opened just before Save does
     *
     * @return array<string, mixed>
     */
    private function choose(#[SensitiveParameter] string $token, string $when, ?string $on = null): array
    {
        $options = Type\vec(Type\shape(['key' => Type\string(), 'on' => Type\nullable(Type\string())]))->coerce($this->open($token)['askAgain']['options'] ?? []);
        $shown = Iter\first(Vec\filter($options, static fn (array $one): bool => $one['key'] === $when));

        return $this->anonymous('/api/guest-links/ask-again', ['token' => $token, 'when' => $when, 'on' => $on ?? $shown['on'] ?? null]);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function anonymous(string $path, #[SensitiveParameter] array $body): array
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));
        self::em()->clear();

        return $this->last();
    }

    private function switchPath(): string
    {
        return '/api/events/' . $this->eventId . '/automatic-messages/reminders';
    }

    /** @return array<string, mixed> */
    private function switchTo(bool $on): array
    {
        $card = $this->as('PUT', $this->switchPath(), ['on' => $on]);
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return $card;
    }

    /** @return array<string, list<string>> each send still to go, by when it is due in UTC */
    private function pending(): array
    {
        $rows = self::connection()->fetchAllAssociative(
            "SELECT to_char(due_at, 'YYYY-MM-DD HH24:MI:SS') AS due, payload->'dues' AS dues FROM scheduled_notifications WHERE type = :type AND event_id = :event AND status = 'pending' ORDER BY due_at",
            ['type' => AnswerReminder::NAME, 'event' => $this->eventId],
        );

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [
            Type\string()->coerce($row['due']),
            Json\typed(Type\string()->coerce($row['dues']), Type\vec(Type\string())),
        ]));
    }

    /** Invited, so a reply is owed until they give one. */
    private function guest(string $name, ?string $email, ?string $reply = null, ?string $eventId = null, int $unnamed = 0): string
    {
        $body = $this->as('POST', '/api/events/' . ($eventId ?? $this->eventId) . '/guests', [
            'fullName' => $name,
            'email' => $email,
            'companions' => Vec\fill(Type\uint()->coerce($unnamed), ['fullName' => null]),
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE guests SET invited_at = NOW() WHERE id = :id', ['id' => $id]);

        if (null !== $reply) {
            $this->reply($id, $reply);
        }

        self::em()->clear();

        return $id;
    }

    private function reply(string $guestId, string $reply): void
    {
        self::connection()->executeStatement('UPDATE guests SET reply = :reply WHERE id = :id OR host_id = :id', ['reply' => $reply, 'id' => $guestId]);
        self::em()->clear();
    }

    /** @return list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> */
    private function toGuests(): array
    {
        $receipts = Vec\map(
            self::connection()->fetchFirstColumn('SELECT id FROM notification_deliveries WHERE type = :type', ['type' => ReplyReceipt::NAME]),
            static fn (mixed $id): string => Type\string()->coerce($id),
        );

        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind && !Iter\contains($receipts, $sent['delivery']));
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    private function draft(string $zone): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => self::EVENT, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => $zone, 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        self::em()->clear();

        return $id;
    }

    private function publish(?string $eventId = null): void
    {
        $this->as('POST', '/api/events/' . ($eventId ?? $this->eventId) . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE events SET answer_reminder_texts = true WHERE id = :id', ['id' => ($eventId ?? $this->eventId)]);
    }

    /** @param array<string, mixed> $fields */
    private function patch(array $fields, ?string $eventId = null): void
    {
        $path = '/api/events/' . ($eventId ?? $this->eventId);
        $this->as('GET', $path);
        $tag = (string) $this->client->getResponse()->headers->get('ETag');
        $this->as('PATCH', $path, $fields, $tag);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, ?string $ifMatch = null, ?User $user = null): array
    {
        $who = self::em()->find(User::class, ($user ?? $this->owner)->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch]), content: match ($body) {
            null => null,
            [] => '{}',
            default => Json\encode($body),
        });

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
