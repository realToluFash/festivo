<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\SmsKeywordAnswerer;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Webhook\SmsStatusWebhook;
use App\Domain\Organisation\MessagesStop\MessagesStopper;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Link\StaffLinkIssuer;
use App\Domain\Staff\Link\Text\StaffLinkTextWording;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\TextPayer;
use App\Tests\ApiTestCase;
use App\Tests\Double\Billing\ScriptedSmsPriceList;
use App\Tests\Double\TextingBetweenListener;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\Events;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Send the briefing to {n}, Send to {n} changed and Send again (sc-95657): a text of the person's own link, paid from credits on the meter as SMS, held when they run short and waiting for 09:00 their time, never to a stopped number or once the event is Finished, and recorded as Mark as sent records it once it goes. */
final class BriefingTextTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $jobId;

    private string $ada;

    /** @var array{id: string, job: string} */
    private array $shift;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent('Owambe');
        $this->jobId = $this->newJob('Bartender');
        $this->shift = $this->newShift('2027-03-06T18:00', '2027-03-06T23:00');
        $this->ada = $this->onShift('Ada Obi', '0803 111 0009');
        $this->setCredits(100000);
    }

    #[Test]
    public function sendTheBriefingTextsEveryoneNotSentAndPassesByThoseWithNoNumber(): void
    {
        $kemi = $this->onShift('Kemi Ade', null);
        $this->person('Bola Ige', '0803 111 0011');

        $check = $this->check('unsent');
        self::assertSame([1, 1, 0, null], [$check['people'], $check['noMobile'], $check['waitForCredits'], $check['quiet']], 'Bola has no shift, so no briefing');

        self::assertSame(['sending' => 1, 'held' => 0, 'waits' => 0, 'until' => null, 'noMobile' => 1, 'stopped' => 0], $this->send('unsent'));
        self::assertSame([], $this->last()['heldPeople'] ?? null);
        self::assertSame(['state' => 'sending', 'until' => null, 'briefing' => true], $this->row($this->ada)['linkText']);
        self::assertSame('none', $this->row($this->ada)['briefing'], 'nothing is recorded until it goes');

        $this->work();
        $sent = $this->sent();
        self::assertCount(1, $sent);
        self::assertMatchesRegularExpression('#^Your briefing for Owambe from Ire Events: https?://[^/]+/w/[A-Za-z0-9_-]{22}#', $sent[0]['body']);
        self::assertSame('none', $this->row($kemi)['briefing']);
    }

    #[Test]
    public function aBriefingTextThatGoesReadsSentNotReadAndLinkSent(): void
    {
        $this->send('unsent');
        $this->work();
        $this->report(0, 'sent');
        $row = $this->row($this->ada);

        self::assertSame(['sent', 'sent', 'text', null], [$row['briefing'], $row['link'], $row['linkVia'], $row['linkText']]);
        self::assertSame(0, $this->check('unsent')['people'], 'Text links to {n} and the briefing pass them by now');
        self::assertSame(0, Type\int()->coerce($this->as($this->owner, 'POST', $this->path('link-texts/check'))['people'] ?? null));
    }

    #[Test]
    public function eachBriefingTextIsRecordedOnTheMeterAsSms(): void
    {
        $this->send('unsent');
        $this->work();
        $records = self::service(Connection::class)->fetchAllAssociative('SELECT kind, quantity, line FROM usage_records');

        self::assertSame([['kind' => 'sms', 'quantity' => 2, 'line' => 'briefing']], $records, 'a first text to a Nigerian number ends on the stop link: two parts, under Staff briefing (sc-134121)');
        self::assertLessThan(100000, $this->credits());
    }

    #[Test]
    public function tooFewCreditsHoldTheRestAndASecondSendLeavesTheHeldAlone(): void
    {
        $bola = $this->onShift('Bola Ige', '0803 111 0011');
        $used = Type\shape(['used' => Type\int()], true)->coerce($this->check('unsent')['credits'] ?? null)['used'];
        $this->setCredits(Math\div($used, 2));

        self::assertSame([1, 1], [$this->check('unsent')['messages'], $this->check('unsent')['waitForCredits']], 'one text paid and one held, though the held first text runs to two parts');
        $result = $this->send('unsent');
        self::assertSame([1, 1], [$result['sending'], $result['held']]);
        self::assertSame([['id' => $bola, 'fullName' => 'Bola Ige']], $this->last()['heldPeople'] ?? null);
        self::assertSame(['state' => 'held', 'until' => null, 'briefing' => true], $this->row($bola)['linkText']);

        self::assertSame(0, $this->check('unsent')['people']);
        self::assertSame(['sending' => 0, 'held' => 0, 'waits' => 0, 'until' => null, 'noMobile' => 0, 'stopped' => 0], $this->send('unsent'));
        $this->work();
        self::assertSame(['+2348031110009'], Vec\map($this->sent(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function theCheckCountsOnePaidOnePartTextAndOneHeldTwoPartFirstTextAsOneEach(): void
    {
        $this->send('unsent');
        $this->work();
        $this->secondEvent('2027-03-08T16:00', '2027-03-08T23:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        $onePart = $this->creditsUsed();
        $this->onShift('Bola Ige', '0803 111 0011');
        self::assertSame(3 * $onePart, $this->creditsUsed(), 'Ada has had a text, so hers is one part; Bola\'s first ends on the stop line, two');
        $this->setCredits($onePart);

        $check = $this->check('unsent');
        self::assertSame([2, 1, 1], [$check['people'], $check['messages'], $check['waitForCredits']], '1 SMS message paid, and 1 SMS message will wait for credits');
        self::assertSame(['used' => $onePart, 'after' => 0], $check['credits'], 'the paid text is priced with its own credits only');
    }

    #[Test]
    public function markAsSentAfterABriefingCopyTakesThemOutOfN(): void
    {
        $this->onShift('Bola Ige', '0803 111 0011');
        $this->copyAndMark($this->ada);

        self::assertSame(1, $this->check('unsent')['people']);
        self::assertSame(1, $this->send('unsent')['sending']);
        $this->work();
        self::assertSame(['+2348031110011'], Vec\map($this->sent(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    #[TestWith(['held'])]
    #[TestWith(['waits'])]
    public function markAsSentAfterACopyWithdrawsAHeldOrWaitingTextWithNoCreditUsed(string $how): void
    {
        if ('held' === $how) {
            $this->setCredits(0);
        } else {
            $this->at('2027-03-01T21:30:00Z');
        }

        self::assertSame(1, $this->send('unsent')[$how]);
        $this->setCredits(100000);
        $this->copyAndMark($this->ada);
        self::assertNull($this->row($this->ada)['linkText']);
        $this->at('2027-03-02T09:00:00Z');
        $this->work();

        self::assertSame([], $this->sent());
        self::assertSame(100000, $this->credits());
        self::assertSame('withdrawn', self::service(Connection::class)->fetchOne('SELECT state FROM staff_link_texts'), 'Not sent: briefed by hand');
    }

    #[Test]
    public function aNumberThatStoppedTextsIsNeverTexted(): void
    {
        $bola = $this->onShift('Bola Ige', '0803 111 0011');
        self::service(SmsKeywordAnswerer::class)->answer('+2348031110011', 'STOP');

        self::assertSame(1, $this->check('unsent')['people']);
        self::assertSame(1, $this->send('unsent')['stopped']);
        self::assertTrue($this->row($bola)['textsStopped']);
        $this->work();
        self::assertSame(['+2348031110009'], Vec\map($this->sent(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function aTextAtNineInTheEveningForAShiftTheNextEveningWaitsUntilNine(): void
    {
        $this->at('2027-03-05T20:00:00Z');

        self::assertSame(['people' => 1, 'until' => '09:00'], $this->check('unsent')['quiet']);
        self::assertSame([1, '09:00'], Vec\values(Dict\select_keys($this->send('unsent'), ['waits', 'until'])));
        self::assertSame(['state' => 'waits', 'until' => '09:00', 'briefing' => true], $this->row($this->ada)['linkText']);
        $this->work();
        self::assertSame([], $this->sent());

        $this->at('2027-03-06T08:00:00Z');
        $this->work();
        self::assertCount(1, $this->sent());
    }

    #[Test]
    public function aTextAtTenInTheEveningForAShiftAtSixTheNextMorningGoesAtOnce(): void
    {
        $early = $this->newShift('2027-03-06T06:00', '2027-03-06T12:00');
        $bola = $this->onShift('Bola Ige', '0803 111 0011', $early['id']);
        $this->at('2027-03-05T21:00:00Z');

        $result = $this->send('unsent');
        self::assertSame([1, 1], [$result['sending'], $result['waits']], 'Ada\'s shift is at 18:00, Bola\'s at 06:00');
        self::assertSame('sending', Type\shape(['state' => Type\string()], true)->coerce($this->row($bola)['linkText'])['state']);
    }

    #[Test]
    public function twoSendsAtOnceTextNobodyTwice(): void
    {
        $this->send('unsent');
        $this->send('unsent');
        $this->as($this->owner, 'POST', $this->path($this->ada . '/briefing/text'));
        self::assertSame(409, $this->statusCode(), 'Send again shows only on a changed row');
        $this->work();

        self::assertCount(1, $this->sent());
    }

    #[Test]
    public function aTextQueuedBetweenTheCountAndTheLockIsNotQueuedAgain(): void
    {
        $bola = $this->onShift('Bola Ige', '0803 111 0011');
        $between = new TextingBetweenListener([$this->ada, $bola]);
        self::em()->getEventManager()->addEventListener([Events::postFlush], $between);

        $result = $this->send('unsent');
        self::em()->getEventManager()->removeEventListener([Events::postFlush], $between);

        self::assertSame(1, $between->queued, 'the other press reached the second person after the count');
        self::assertSame(1, $result['sending']);
        self::assertSame(
            [1, 1],
            Vec\map([$this->ada, $bola], static fn (string $id): int => Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM staff_link_texts WHERE staff_member_id = ?', [$id]))),
        );
    }

    #[Test]
    public function sendToNChangedAndSendAgainTextOnlyTheChangedAndTakeBackAWaitingChangeMessage(): void
    {
        $bola = $this->onShift('Bola Ige', '0803 111 0011');
        $this->send('unsent');
        $this->work();
        $this->report(0, 'sent');
        $this->report(1, 'sent');
        self::assertSame(0, $this->check('changed')['people']);

        $this->as($this->owner, 'PUT', $this->path('shifts/' . $this->shift['id']), ['startsAt' => '2027-03-06T17:00', 'endsAt' => '2027-03-06T23:00', 'needed' => 2]);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['changed', 'changed'], [$this->row($this->ada)['briefing'], $this->row($bola)['briefing']]);
        self::assertSame(2, $this->changeMessagesWaiting());
        self::assertSame(2, $this->check('changed')['people']);

        $again = $this->as($this->owner, 'POST', $this->path($this->ada . '/briefing/text'));
        self::assertSame(200, $this->statusCode(), Json\encode($again));
        self::assertSame(1, $this->check('changed')['people'], 'Ada\'s text is sending');
        self::assertSame(1, $this->send('changed')['sending']);
        $this->work();
        $this->report(2, 'sent');
        $this->report(3, 'sent');

        self::assertSame(['sent', 'sent'], [$this->row($this->ada)['briefing'], $this->row($bola)['briefing']]);
        self::assertSame(0, $this->changeMessagesWaiting(), 'the briefing told them; the change message has nothing left to say');
    }

    #[Test]
    public function aChangedBriefingTextThatGoesLeavesTheLinkSentByTheFirstText(): void
    {
        $this->send('unsent');
        $this->work();
        $this->report(0, 'sent');
        $first = $this->row($this->ada);

        $this->at('2027-03-01T10:30:00Z');
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $this->shift['id']), ['startsAt' => '2027-03-06T17:00', 'endsAt' => '2027-03-06T23:00', 'needed' => 2]);
        self::assertSame(1, $this->send('changed')['sending']);
        $this->work();
        $this->report(1, 'sent');
        $after = $this->row($this->ada);

        self::assertSame(['sent', 'text', $first['linkAt']], [$after['briefing'], $after['linkVia'], $after['linkAt']], 'still Texted by, never Marked as sent by');
    }

    #[Test]
    public function onceFinishedNoBriefingIsSentOrMetered(): void
    {
        $this->at('2027-03-07T03:00:00Z');

        foreach ([['briefing/texts/check', ['scope' => 'unsent']], ['briefing/texts', ['scope' => 'unsent']], ['briefing/texts', ['scope' => 'changed']]] as [$path, $body]) {
            $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/' . $path, $body);
            self::assertSame(409, $this->statusCode(), $path);
            self::assertSame('https://soirely.com/errors/event_concluded', $this->last()['type'] ?? null);
        }

        $this->as($this->owner, 'POST', $this->path($this->ada . '/briefing/text'));
        self::assertSame(409, $this->statusCode());
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM staff_link_texts')));
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM usage_records')));
    }

    #[Test]
    #[TestWith(['held'])]
    #[TestWith(['waits'])]
    public function aHeldOrWaitingBriefingTextIsNeverSentOnceTheEventEnds(string $how): void
    {
        if ('held' === $how) {
            $this->setCredits(0);
        } else {
            $this->at('2027-03-05T21:30:00Z');
        }

        self::assertSame(1, $this->send('unsent')[$how]);
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'ended' WHERE id = :id", ['id' => $this->eventId]);
        $this->setCredits(100000);
        $this->at('2027-03-06T09:00:00Z');
        $this->work();

        self::assertSame([], $this->sent());
        self::assertSame(100000, $this->credits());
        self::assertSame('too_late', self::service(Connection::class)->fetchOne('SELECT state FROM staff_link_texts'), 'Not sent: too late');
        self::assertSame('none', $this->row($this->ada)['briefing']);
    }

    #[Test]
    #[TestWith(['held'])]
    #[TestWith(['waits'])]
    public function onceTheEventEndsAHeldOrWaitingBriefingTextLeavesNoNoteBeforeTheWorkerRuns(string $how): void
    {
        if ('held' === $how) {
            $this->setCredits(0);
        } else {
            $this->at('2027-03-05T21:30:00Z');
        }

        self::assertSame(1, $this->send('unsent')[$how]);
        self::assertSame($how, Type\shape(['state' => Type\string()], true)->coerce($this->row($this->ada)['linkText'])['state']);
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'ended' WHERE id = :id", ['id' => $this->eventId]);

        self::assertNull($this->row($this->ada)['linkText']);
        self::assertSame('none', $this->row($this->ada)['briefing']);
    }

    #[Test]
    public function withoutStaffManageNoBriefingGoes(): void
    {
        $viewer = $this->member('viewer@ire.events', 'Kunle Ajayi', EventRole::CanView);

        foreach (['briefing/texts', 'briefing/texts/check'] as $path) {
            $this->as($viewer, 'POST', '/api/events/' . $this->eventId . '/' . $path, ['scope' => 'unsent']);
            self::assertSame(403, $this->statusCode(), $path);
        }

        foreach (['/briefing/text', '/briefing/text/check'] as $path) {
            $this->as($viewer, 'POST', $this->path($this->ada . $path));
            self::assertSame(403, $this->statusCode(), $path);
        }
    }

    #[Test]
    public function eachSendIsAuditedWithACountAndNeverTheTextOrTheNumber(): void
    {
        $this->send('unsent');
        $audit = Json\encode(self::service(Connection::class)->fetchAllAssociative("SELECT * FROM audit_entries WHERE action = 'staff.briefing_texted'"));

        self::assertStringContainsString('"texts":[null,1]', Str\replace($audit, '\\', ''));
        self::assertFalse(Str\contains($audit, '8031110009'));
        self::assertFalse(Str\contains($audit, '/w/'));
    }

    #[Test]
    public function aLongEventNameInPortugueseStaysOneSegment(): void
    {
        $link = 'https://soirely.app/w/' . Str\repeat('x', 22);
        $text = self::service(StaffLinkTextWording::class)->text(Str\repeat('Casamento da Joana e do Ricardo ', 5), 'Festas Lisboa', $link, '+351912345678', 'pt', false, null, true);

        self::assertSame(1, SmsSegmentCounter::count($text)->parts, $text);
        self::assertStringEndsWith($link, $text);
        self::assertStringContainsString('...', $text);
    }

    #[Test]
    public function anEventNameOutsideGsm7IsLeftOutAndTheLinkStaysWhole(): void
    {
        $link = 'https://soirely.app/w/' . Str\repeat('x', 22);
        $text = self::service(StaffLinkTextWording::class)->text('Ọ̀run Owambe', 'Ire Events', $link, '+2348031110009', 'en', false, null, true);

        self::assertSame('Your briefing from Ire Events: ' . $link, $text);
        self::assertSame(1, SmsSegmentCounter::count($text)->parts);
    }

    #[Test]
    public function aFirstTextWithReplyStopRunsToTwoPartsAtMost(): void
    {
        $link = 'https://soirely.app/w/' . Str\repeat('x', 22);
        $text = self::service(StaffLinkTextWording::class)->text(Str\repeat('Owambe ', 30), 'Ire Events', $link, '+447700900123', 'en', true, null, true);

        self::assertStringEndsWith("\nReply STOP to opt out.", $text);
        self::assertLessThanOrEqual(2, SmsSegmentCounter::count($text)->parts);
        self::assertStringContainsString($link, $text);
    }

    /** @param non-empty-string $line */
    #[Test]
    #[TestWith(['0803 111 0013', 'NG', '2027-03-05T20:00:00Z', '2027-03-05T20:00', '2027-03-06T02:00', '2027-03-06T08:00:00Z', 'Stop texts: '], 'a +234 number, its sender taking no reply')]
    #[TestWith(['(201) 555-0123', 'US', '2027-03-06T05:00:00Z', '2027-03-06T05:00', '2027-03-06T12:00', '2027-03-06T14:00:00Z', 'Reply STOP to opt out.'], 'a +1 number at midnight in New York')]
    public function aTextGoingAtOnceWhileAnEarlierOneWaitsForNineCarriesTheStopLineAndTheWaitingOneDoesNot(string $mobile, string $country, string $night, string $from, string $to, string $nine, string $line): void
    {
        $this->at($night);
        $tunde = $this->onShift('Tunde Bakare', $mobile, country: $country);
        $this->send('unsent');
        self::assertSame('waits', Type\shape(['state' => Type\string()], true)->coerce($this->row($tunde)['linkText'])['state']);

        $this->secondEvent($from, $to);
        $again = $this->onShift('Tunde Bakare', $mobile, country: $country);
        $this->send('unsent');
        self::assertSame('sending', Type\shape(['state' => Type\string()], true)->coerce($this->row($again)['linkText'])['state'], 'the second event is Happening now');
        $this->work();
        $now = $this->sentTo($tunde);
        self::assertCount(1, $now);
        $ending = Str\after_last($now[0], "\n") ?? self::fail($now[0]);
        self::assertStringStartsWith($line, $ending);
        self::assertStringNotContainsString(StaffLinkIssuer::PATH, $ending, 'the person\'s own stop link, never their staff link');

        $this->at($nine);
        $this->work();
        $later = $this->sentTo($tunde);
        self::assertCount(2, $later);
        self::assertStringNotContainsString("\n", $later[1], 'a text has gone, so the one that waited carries no line');
    }

    #[Test]
    public function aTextGoingAtOnceWhileAnEarlierOneIsHeldForCreditsCarriesTheStopLineAndTheHeldOneDoesNot(): void
    {
        $this->setCredits(0);
        self::assertSame(1, $this->send('unsent')['held']);
        $this->work();
        self::assertSame([], $this->sent());

        $this->setCredits(100000);
        $this->secondEvent('2027-03-01T10:00', '2027-03-01T18:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        $this->send('unsent');
        $this->work();
        self::assertCount(1, $this->sent());
        self::assertStringContainsString("\nStop texts: ", $this->sent()[0]['body']);

        $this->at('2027-03-01T10:05:00Z');
        $this->work();
        self::assertCount(2, $this->sent());
        self::assertStringNotContainsString("\n", $this->sent()[1]['body']);
    }

    #[Test]
    public function twoWaitingTextsWithNothingGoneGoInOrderAndOnlyTheFirstCarriesTheLine(): void
    {
        $this->at('2027-03-05T20:00:00Z');
        $this->send('unsent');
        $this->secondEvent('2027-03-08T16:00', '2027-03-08T23:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        self::assertSame(1, $this->send('unsent')['waits']);

        $this->at('2027-03-06T08:00:00Z');
        $this->work();
        $sent = $this->sent();
        self::assertCount(2, $sent);
        self::assertStringContainsString("\nStop texts: ", $sent[0]['body']);
        self::assertStringNotContainsString("\n", $sent[1]['body']);
    }

    #[Test]
    public function aNumberAlreadySentATextGetsNoLineOnAWaitingTextOrOneThatGoesAtOnce(): void
    {
        $owambe = $this->eventId;
        $this->secondEvent('2027-03-08T16:00', '2027-03-08T23:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        $this->send('unsent');
        $this->work();
        self::assertStringContainsString("\nStop texts: ", $this->sent()[0]['body']);

        $this->at('2027-03-05T20:00:00Z');
        $this->eventId = $owambe;
        self::assertSame(1, $this->send('unsent')['waits']);
        $this->secondEvent('2027-03-05T20:00', '2027-03-06T02:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        $this->send('unsent');
        $this->work();
        $this->at('2027-03-06T08:00:00Z');
        $this->work();

        $sent = $this->sent();
        self::assertCount(3, $sent);
        self::assertStringNotContainsString("\n", $sent[1]['body'] . $sent[2]['body']);
    }

    #[Test]
    public function aNumberWhoseOnlyTextFailedGetsTheLineOnItsNext(): void
    {
        $this->send('unsent');
        $this->work();
        self::service(Connection::class)->executeStatement("UPDATE notification_deliveries SET status = 'failed'");

        $this->secondEvent('2027-03-08T16:00', '2027-03-08T23:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        $this->send('unsent');
        $this->work();

        self::assertStringContainsString("\nStop texts: ", $this->sent()[1]['body']);
    }

    #[Test]
    public function theCheckCountsTheLineForANumberWithATextWaitingAndNoneGone(): void
    {
        $this->at('2027-03-05T20:00:00Z');
        $owambe = $this->eventId;
        $this->secondEvent('2027-03-05T20:00', '2027-03-06T02:00');
        $this->onShift('Ada Obi', '0803 111 0009');
        $afterparty = $this->eventId;
        $nothingQueued = $this->creditsUsed();

        $this->eventId = $owambe;
        self::assertSame(1, $this->send('unsent')['waits']);
        $this->eventId = $afterparty;
        self::assertSame($nothingQueued, $this->creditsUsed(), 'a waiting text has not gone');

        self::service(Connection::class)->executeStatement("UPDATE notification_deliveries SET status = 'sent'");
        self::assertLessThan($nothingQueued, $this->creditsUsed(), 'once one has gone, the line is not counted');
    }

    #[Test]
    public function whileSoirelyStopsTheOrganisationsMessagesNoBriefingTextGoesAndNothingIsHeld(): void
    {
        $this->stopMessages();

        foreach (['briefing/texts/check', 'briefing/texts'] as $path) {
            $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/' . $path, ['scope' => 'unsent']);
            $this->assertStoppedAndNothingQueued($path);
        }

        foreach (['/briefing/text/check', '/briefing/text'] as $path) {
            $this->as($this->owner, 'POST', $this->path($this->ada . $path));
            $this->assertStoppedAndNothingQueued($path);
        }
    }

    /** @return list<string> the bodies of the texts to the number of a person on the first event, in the order they went */
    private function sentTo(string $staffId): array
    {
        $number = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT mobile FROM staff_members WHERE id = ?', [$staffId]));

        return Vec\values(Vec\map(Vec\filter($this->sent(), static fn (array $text): bool => $text['to'] === $number), static fn (array $text): string => $text['body']));
    }

    #[Test]
    public function aBriefingTextIsHeldAtTheCreditsItsCheckShowedWhenThePriceTurnsADayOldAndRises(): void
    {
        $jack = $this->onShift('Jack Murray', '0412 345 678', country: 'AU');
        $this->at('2027-03-02T03:00:00Z');
        $this->check('unsent');
        $this->at('2027-03-03T02:59:59Z');
        $check = $this->check('unsent');
        self::service(ScriptedSmsPriceList::class)->prices['AU'] = 126_000;
        $this->at('2027-03-03T03:00:01Z');

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/briefing/texts', ['scope' => 'unsent', 'rates' => $check['rates'] ?? null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertSame(10, self::service(Connection::class)->fetchOne("SELECT credits_per_unit FROM usage_records WHERE country = 'AU'"), 'texted: ' . $jack);
    }

    #[Test]
    public function aBriefingToACountryWithNoPriceIsCountedInNoFigureAndItsRowSaysWhy(): void
    {
        $without = $this->check('unsent');
        $yoel = $this->onShift('Yoel Cruz', '+53 5 1234567', country: 'CU');

        $check = $this->check('unsent');
        self::assertSame([$without['people'], $without['credits'], 0], [$check['people'], $check['credits'], $check['waitForCredits']]);
        $this->send('unsent');
        $this->work();

        self::assertCount(1, $this->sent());
        self::assertSame('no_country_price', $this->row($yoel)['linkTextNotDeliveredReason']);
    }

    #[Test]
    #[TestWith(['CU', '+53 5 1234567', 'no_country_price'])]
    #[TestWith(['IS', '+354 611 2345', 'no_reason_given'])]
    public function whenOnlyPeopleWithNoPriceAreLeftThePressRecordsWhyAtOnce(string $country, string $mobile, string $reason): void
    {
        $this->copyAndMark($this->ada);
        $yoel = $this->onShift('Yoel Cruz', $mobile, country: $country);

        $check = $this->check('unsent');
        self::assertSame([0, 1, 0], [$check['people'], $check['unpriced'], $check['waitForCredits']]);
        $result = $this->send('unsent', true);

        self::assertSame([0, 0, 0], [$result['sending'], $result['held'], $result['waits']]);
        $row = $this->row($yoel);
        self::assertSame([$reason, null, 'none'], [$row['linkTextNotDeliveredReason'], $row['linkText'], $row['briefing']], 'before any worker runs');
        self::assertSame(0, self::service(Connection::class)->fetchOne("SELECT count(*) FROM notification_deliveries WHERE type = 'staff.link_text' AND status = 'pending'"), 'nothing is left for the worker');
        $this->work();
        self::assertSame([], $this->sent());
        self::assertSame(1, $this->check('unsent')['unpriced'], 'and it can be pressed again');
    }

    #[Test]
    public function aPressForThoseWithNoPriceTextsNobodyPricedSinceItsCheck(): void
    {
        $result = $this->send('unsent', true);
        $this->work();

        self::assertSame(0, $result['sending']);
        self::assertSame([], $this->sent());
        self::assertNull($this->row($this->ada)['linkText']);
    }

    private function creditsUsed(): int
    {
        return Type\shape(['used' => Type\int()], true)->coerce($this->check('unsent')['credits'] ?? null)['used'];
    }

    /** A second event of the organisation, its job and shift, which the paths then address. */
    private function secondEvent(string $from, string $to): void
    {
        $this->eventId = $this->newEvent('Afterparty', $from, $to);
        $this->jobId = $this->newJob('Bartender');
        $this->shift = $this->newShift($from, $to);
    }

    /** @return array<string, mixed> */
    private function check(string $scope): array
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/briefing/texts/check', ['scope' => $scope]);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return $answer;
    }

    /** @return array<string, mixed> */
    private function send(string $scope, bool $unpricedOnly = false): array
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/briefing/texts', $unpricedOnly ? ['scope' => $scope, 'unpricedOnly' => true] : ['scope' => $scope]);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Type\dict(Type\string(), Type\mixed())->coerce($answer['result'] ?? null);
    }

    private function copyAndMark(string $staffId): void
    {
        $this->as($this->owner, 'POST', $this->path($staffId . '/briefing/link'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'POST', $this->path($staffId . '/briefing/sent'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function changeMessagesWaiting(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM scheduled_notifications WHERE type = 'staff.shift_changed' AND status = 'pending'"));
    }

    private function onShift(string $name, ?string $mobile, ?string $shiftId = null, string $country = 'NG'): string
    {
        $id = $this->person($name, $mobile, $country);
        $this->as($this->owner, 'PUT', $this->path('shifts/' . ($shiftId ?? $this->shift['id']) . '/people/' . $id));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);

        for ($steps = 0; $steps < 50; ++$steps) {
            if (!$worker->step()) {
                return;
            }
        }
    }

    /** @return list<array{to: string, body: string, statusCallback: string|null, from: string|null, payer: TextPayer}> */
    private function sent(): array
    {
        return Vec\values(self::service(RecordingTextMessageSender::class)->sent);
    }

    private function report(int $nth, string $status): void
    {
        $sid = 'SM' . Str\pad_left((string) ($nth + 1), 32, '0');
        self::service(SmsStatusWebhook::class)->receive($sid, $status, null);
        self::em()->clear();
    }

    private function credits(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function setCredits(int $credits): void
    {
        self::service(Connection::class)->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function at(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
    }

    /** @return array<string, mixed> */
    private function row(string $staffId): array
    {
        $staff = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null);

        return Iter\search($staff, static fn (array $one): bool => $one['id'] === $staffId) ?? self::fail('nobody ' . $staffId);
    }

    private function person(string $name, ?string $mobile, string $country = 'NG'): string
    {
        $body = ['fullName' => $name, 'job' => $this->jobId];

        if (null !== $mobile) {
            $body['mobile'] = ['countryCode' => $country, 'number' => $mobile];
        }

        $this->as($this->owner, 'POST', $this->path(''), $body);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string()], true)->coerce($this->last()['staff'] ?? null)['id'];
    }

    private function newJob(string $name): string
    {
        $this->as($this->owner, 'POST', $this->path('jobs'), ['name' => $name, 'access' => 'check_in']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $jobs = Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['jobs'] ?? null);

        return (Iter\search($jobs, static fn (array $job): bool => $name === $job['name']) ?? self::fail('no job ' . $name))['id'];
    }

    /** @return array{id: string, job: string} */
    private function newShift(string $from, string $to): array
    {
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $this->jobId, 'startsAt' => $from, 'endsAt' => $to, 'needed' => 2]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shift = Type\shape(['id' => Type\string(), 'job' => Type\string()], true)->coerce(Type\vec(Type\mixed())->coerce($this->last()['shifts'] ?? null)[0] ?? null);

        return ['id' => $shift['id'], 'job' => $shift['job']];
    }

    private function newEvent(string $name, string $startsAt = '2027-03-06T16:00', string $endsAt = '2027-03-07T02:00'): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => $name,
            'type' => 'wedding',
            'startsAt' => $startsAt,
            'endsAt' => $endsAt,
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'live' WHERE id = :id", ['id' => $id]);

        return $id;
    }

    private function path(string $rest): string
    {
        return '' === $rest ? '/api/events/' . $this->eventId . '/staff' : '/api/events/' . $this->eventId . '/staff/' . $rest;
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

    private function stopMessages(): void
    {
        self::service(MessagesStopper::class)->stop($this->organisation->getId()->toRfc4122(), 'Adaeze from support', 'WhatsApp messages its guests never agreed to', false);
        self::em()->clear();
    }

    private function assertStoppedAndNothingQueued(string $path): void
    {
        $refused = $this->last();
        self::assertSame(409, $this->statusCode(), $path . ' ' . Json\encode($refused));
        self::assertSame('https://soirely.com/errors/messages_stopped', $refused['type'] ?? null, $path);
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne("SELECT count(*) FROM notification_deliveries WHERE channel = 'sms'")), $path);
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        )), $path);
    }
}
