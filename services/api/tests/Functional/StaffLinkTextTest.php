<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\SmsKeywordAnswerer;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\StaffStopLinks;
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
use App\Enum\GuestChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\TextPayer;
use App\Tests\ApiTestCase;
use App\Tests\Double\Billing\ScriptedSmsPriceList;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Text the link and Text links to {n} (sc-77904): a text with a token of its own, Sending text… until Twilio says sent, held for credits or waiting for 09:00 their time, withdrawn by Mark as sent, Replace link and removal, and the row put back when it was not delivered. */
final class StaffLinkTextTest extends ApiTestCase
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
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $this->jobId = $this->newJob('Bartender');
        $this->ada = $this->person('Ada Obi', '0803 111 0009');
        $this->shift = $this->newShift('2027-03-06T18:00', '2027-03-06T23:00');
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $this->shift['id'] . '/people/' . $this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->setCredits(100000);
    }

    #[Test]
    public function textTheLinkSendsOneTextWithATokenOfItsOwnAndTheRowReadsLinkSentOnceTwilioSaysSent(): void
    {
        $result = $this->text($this->ada);
        self::assertSame(['sending' => 1, 'held' => 0, 'waits' => 0, 'until' => null, 'noMobile' => 0, 'stopped' => 0], $result);
        self::assertSame(['state' => 'sending', 'until' => null, 'briefing' => false], $this->row($this->ada)['linkText']);
        self::assertSame('none', $this->row($this->ada)['link']);

        $this->work();
        $sent = $this->sent();
        self::assertCount(1, $sent);
        self::assertSame('+2348031110009', $sent[0]['to']);
        self::assertMatchesRegularExpression('#^Your staff link: https?://[^/]+/w/[A-Za-z0-9_-]{22}\n#', $sent[0]['body'], 'Ìrè makes the text Unicode, where only the bare form fits one part');
        self::assertSame(['state' => 'sending', 'until' => null, 'briefing' => false], $this->row($this->ada)['linkText'], 'Sending text… until Twilio says sent');

        $this->report(0, 'sent');
        $row = $this->row($this->ada);
        self::assertSame(['sent', 'Ifeoma Nduka', null, 'text'], [$row['link'], $row['linkBy'], $row['linkText'], $row['linkVia']], 'Sent by, not Marked as sent by');
        self::assertSame(['staff_link'], self::service(Connection::class)->fetchFirstColumn('SELECT line FROM usage_records'), 'under Staff link in Usage this period (sc-134121)');
    }

    #[Test]
    public function aTextToALinkOpenedRowLeavesItLinkOpened(): void
    {
        $token = self::token($this->deliver($this->ada));
        $this->at('2027-03-06T17:00:00Z');
        $this->open('opened', $token);
        $before = $this->row($this->ada);
        self::assertSame('opened', $before['link']);

        $this->text($this->ada);
        $this->work();
        self::assertCount(1, $this->sent());
        $this->report(0, 'sent');

        $after = $this->row($this->ada);
        self::assertSame([$before['link'], $before['linkBy'], $before['linkAt'], null, null], [$after['link'], $after['linkBy'], $after['linkAt'], $after['linkVia'], $after['linkText']]);
    }

    #[Test]
    public function eachTextCarriesANewTokenAndEarlierLinksKeepWorking(): void
    {
        $copied = self::token($this->deliver($this->ada));
        $this->text($this->ada);
        $this->work();
        $this->report(0, 'sent');
        $this->text($this->ada);
        $this->work();
        $texted = Vec\map($this->sent(), static fn (array $one): string => Type\string()->coerce(Regex\first_match($one['body'], '#/w/([A-Za-z0-9_-]{22})#')[1] ?? null));

        self::assertCount(3, Vec\unique([$copied, ...$texted]));
        $this->at('2027-03-06T17:00:00Z');

        foreach ([$copied, ...$texted] as $token) {
            self::assertSame('open', $this->open('look', $token)['state']);
        }
    }

    #[Test]
    public function aTextNotDeliveredPutsTheRowBackAndSaysSoUnderIt(): void
    {
        $this->deliver($this->ada);
        $this->text($this->ada);
        $this->work();
        $this->report(0, 'sent');
        self::assertSame('sent', $this->row($this->ada)['link']);
        $this->at('2027-03-01T10:05:00Z');

        $this->report(0, 'undelivered');
        $row = $this->row($this->ada);

        self::assertSame(['copied', 'Ifeoma Nduka', '2027-03-01T11:00:00+01:00'], [$row['link'], $row['linkBy'], $row['linkAt']]);
        self::assertSame('2027-03-01T11:05:00+01:00', $row['linkTextNotDeliveredAt']);

        $check = $this->as($this->owner, 'POST', $this->path('link-texts/check'));
        self::assertSame(1, $check['people'] ?? null, 'Text links to {n} counts them again');
        $result = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', $this->path('link-texts'))['result'] ?? null);
        self::assertSame(1, $result['sending']);
    }

    #[Test]
    public function aTextWithoutCreditsIsHeldAndNotSent(): void
    {
        $this->setCredits(0);

        self::assertSame(1, $this->text($this->ada)['held']);
        self::assertSame(['state' => 'held', 'until' => null, 'briefing' => false], $this->row($this->ada)['linkText']);
        $this->work();
        self::assertSame([], $this->sent());
    }

    #[Test]
    public function aHeldTextIsNotAmongTheGuestMessagesWaitingForCredits(): void
    {
        $this->setCredits(0);
        self::assertSame(1, $this->text($this->ada)['held']);

        $waiting = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/messages/waiting');
        self::assertSame(200, $this->statusCode(), Json\encode($waiting));
        self::assertSame([], $waiting['held'] ?? null);
    }

    #[Test]
    public function aTextAtNineInTheEveningWhileTheEventIsHappeningNowGoesAtOnce(): void
    {
        $kemi = $this->person('Kemi Ade', '0803 111 0013');
        $this->at('2027-03-06T20:00:00Z');
        self::assertSame(['people' => 1, 'until' => '09:00'], $this->as($this->owner, 'POST', $this->linkPath($kemi) . '/text/check')['quiet'] ?? null, 'a draft is not Happening now, so the text would wait');

        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'live' WHERE id = :id", ['id' => $this->eventId]);
        self::em()->clear();

        self::assertNull($this->as($this->owner, 'POST', $this->linkPath($kemi) . '/text/check')['quiet'] ?? null);
        self::assertSame(1, $this->text($kemi)['sending']);
        $this->work();
        self::assertCount(1, $this->sent());
    }

    #[Test]
    public function aTextAtNightWaitsUntilNineTheirTimeAndThenGoes(): void
    {
        $this->at('2027-03-01T21:30:00Z');

        $result = $this->text($this->ada);
        self::assertSame([1, '09:00'], [$result['waits'], $result['until']]);
        self::assertSame(['state' => 'waits', 'until' => '09:00', 'briefing' => false], $this->row($this->ada)['linkText']);
        $this->work();
        self::assertSame([], $this->sent());

        $this->at('2027-03-02T08:00:00Z');
        $this->work();
        self::assertCount(1, $this->sent());
    }

    #[Test]
    public function aMobileInSeveralZonesWaitsUntilNineInTheWesternmostAndSaysSoBesideANigerianNumber(): void
    {
        $jack = $this->person('Jack Murray', '0412 345 678', 'AU');
        $this->at('2027-03-01T22:37:00Z');

        $result = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', $this->path('link-texts'))['result'] ?? null);

        self::assertSame([2, '09:00'], [$result['waits'] ?? null, $result['until'] ?? null], '09:37 in Sydney: both texts wait, one line');
        self::assertSame(['state' => 'waits', 'until' => '09:00', 'briefing' => false], $this->row($jack)['linkText'], 'the +61 mobile waits for 09:00 in its westernmost zone, never 13:00 in another');
        self::assertSame(['state' => 'waits', 'until' => '09:00', 'briefing' => false], $this->row($this->ada)['linkText']);
    }

    #[Test]
    public function theCheckSaysTheWaitingTextsOwnTimeWhenTheFirstPersonOwedATextSendsAtOnce(): void
    {
        $this->person('Jack Murray', '0412 345 678', 'AU');
        $this->at('2027-03-01T12:50:00Z');

        $check = $this->as($this->owner, 'POST', $this->path('link-texts/check'));

        self::assertSame(2, $check['people'] ?? null);
        self::assertSame(['people' => 1, 'until' => '09:00'], $check['quiet'] ?? null, 'the +61 release said in its own zone, never in the +234 number first in the list');
    }

    #[Test]
    public function quietHoursDoNotHoldATextWhenAShiftOfTheirsStartsBeforeNine(): void
    {
        $early = $this->newShift('2027-03-02T07:00', '2027-03-02T12:00');
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $early['id'] . '/people/' . $this->ada));
        $this->at('2027-03-01T21:30:00Z');

        self::assertSame(1, $this->text($this->ada)['sending']);
    }

    #[Test]
    #[TestWith(['replace'])]
    #[TestWith(['sent'])]
    #[TestWith(['remove'])]
    public function markAsSentReplaceLinkAndRemovingThePersonWithdrawAWaitingText(string $how): void
    {
        $this->deliver($this->ada);
        $this->at('2027-03-01T21:30:00Z');
        $this->text($this->ada);
        self::assertSame(['state' => 'waits', 'until' => '09:00', 'briefing' => false], $this->row($this->ada)['linkText']);

        match ($how) {
            'remove' => $this->as($this->owner, 'DELETE', $this->path($this->ada)),
            default => $this->as($this->owner, 'POST', $this->linkPath($this->ada) . '/' . $how),
        };
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-02T09:00:00Z');
        $this->work();

        self::assertSame([], $this->sent());
        self::assertSame(0, $this->pendingDeliveries());
        self::assertSame(100000, $this->credits(), 'no credit used');
    }

    #[Test]
    public function aTextStillWaitingWhenTheirLinkWindowEndsIsNeverSent(): void
    {
        $this->setCredits(0);
        $this->text($this->ada);
        $this->at('2027-03-07T02:00:00Z');
        $this->setCredits(100000);
        $this->work();

        self::assertSame([], $this->sent());
        self::assertSame('not_sent', self::service(Connection::class)->fetchOne('SELECT state FROM staff_link_texts'));
    }

    #[Test]
    public function textLinksToNTextsEveryoneOwedOnceAndCountsThosePassedBy(): void
    {
        $kemi = $this->person('Kemi Ade', null);
        $bola = $this->person('Bola Ige', '0803 111 0011');
        $tunde = $this->person('Tunde Bello', '0803 111 0012');
        self::service(SmsKeywordAnswerer::class)->answer('+2348031110011', 'STOP');
        $this->deliver($tunde);
        $this->as($this->owner, 'POST', $this->linkPath($tunde) . '/sent');

        $check = $this->as($this->owner, 'POST', $this->path('link-texts/check'));
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame([1, 1, 1, 1], [$check['people'], $check['noMobile'], $check['stopped'], $check['messages']], 'messages counts texts the credits pay for, one per person, however many parts');

        $result = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', $this->path('link-texts'))['result'] ?? null);
        self::assertSame(['sending' => 1, 'held' => 0, 'waits' => 0, 'until' => null, 'noMobile' => 1, 'stopped' => 1], $result);
        self::assertTrue($this->row($bola)['textsStopped']);
        self::assertFalse($this->row($kemi)['textsStopped']);

        $again = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', $this->path('link-texts'))['result'] ?? null);
        self::assertSame(0, $again['sending'], 'nobody is texted twice while a text of theirs is sending');
        $this->work();
        self::assertSame(['+2348031110009'], Vec\map($this->sent(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function theResultCountsEachPersonInOneLineOnly(): void
    {
        $bola = $this->person('Bola Ige', '0803 111 0011');
        $early = $this->newShift('2027-03-06T06:00', '2027-03-06T12:00');
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $early['id'] . '/people/' . $bola));
        $chidi = $this->person('Chidi Eze', '0803 111 0014');
        $this->person('Kemi Ade', null);
        $this->person('Tunde Bello', '0803 111 0012');
        self::service(SmsKeywordAnswerer::class)->answer('+2348031110012', 'STOP');
        $this->at('2027-03-05T21:30:00Z');

        $check = $this->as($this->owner, 'POST', $this->path('link-texts/check'));
        self::assertSame(3, $check['people'] ?? null, Json\encode($check));
        $used = Type\shape(['used' => Type\int()], true)->coerce($check['credits'] ?? null)['used'];
        $this->setCredits(Math\div($used, 3) * 2);

        $result = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', $this->path('link-texts'))['result'] ?? null);

        self::assertSame(['sending' => 1, 'held' => 1, 'waits' => 1, 'until' => '09:00', 'noMobile' => 1, 'stopped' => 1], $result, 'Ada waits for 09:00, Bola\'s shift at 06:00 sends hers now, and Chidi, last, is held: five people, five lines');
        self::assertSame(['state' => 'held', 'until' => null, 'briefing' => false], $this->row($chidi)['linkText']);
        self::assertSame(['state' => 'sending', 'until' => null, 'briefing' => false], $this->row($bola)['linkText']);
    }

    #[Test]
    public function textTheLinkIsRefusedWhileATextOfTheirsIsSendingOrTheyHaveNoNumber(): void
    {
        $this->text($this->ada);
        $this->as($this->owner, 'POST', $this->linkPath($this->ada) . '/text');
        self::assertSame(409, $this->statusCode());

        $kemi = $this->person('Kemi Ade', null);
        $this->as($this->owner, 'POST', $this->linkPath($kemi) . '/text');
        self::assertSame(409, $this->statusCode());
    }

    #[Test]
    public function withoutStaffManageNeitherTextGoes(): void
    {
        $viewer = $this->member('viewer@ire.events', 'Kunle Ajayi', EventRole::CanView);

        foreach ([$this->linkPath($this->ada) . '/text', $this->linkPath($this->ada) . '/text/check', $this->path('link-texts'), $this->path('link-texts/check')] as $path) {
            $this->as($viewer, 'POST', $path);
            self::assertSame(403, $this->statusCode(), $path);
        }
    }

    #[Test]
    public function eachSendIsAuditedWithACountAndNeverTheTextOrTheNumber(): void
    {
        $this->text($this->ada);
        $this->as($this->owner, 'POST', $this->path('link-texts'));
        $this->work();
        $audit = Json\encode(self::service(Connection::class)->fetchAllAssociative("SELECT * FROM audit_entries WHERE action = 'staff.link_texted'"));

        self::assertStringContainsString('"texts":[null,1]', Str\replace($audit, '\\', ''));
        self::assertFalse(Str\contains($audit, '8031110009'));
        self::assertFalse(Str\contains($audit, '/w/'));
    }

    #[Test]
    public function aLongNameIsShortenedWithThreeFullStopsAndTheLinkIsNeverCut(): void
    {
        $wording = self::service(StaffLinkTextWording::class);
        $link = 'https://soirely.test/w/' . Str\repeat('x', 22);
        $event = Str\repeat('Owambe at the lagoon ', 8);

        self::assertSame('Your staff link for Owambe from Ire Events: ' . $link, $wording->text('Owambe', 'Ire Events', $link, '+2348031110009', 'en', false, null));

        $text = $wording->text($event, 'Ire Events', $link, '+2348031110009', 'en', false, null);
        self::assertSame(1, SmsSegmentCounter::count($text)->parts, $text);
        self::assertStringStartsWith('Your staff link for Owambe at the lagoon', $text);
        self::assertStringContainsString('... from Ire Events: ', $text);
        self::assertStringEndsWith($link, $text);

        $long = $link . Str\repeat('y', 95);
        self::assertSame('Your staff link: ' . $long, $wording->text($event, Str\repeat('Events ', 40), $long, '+2348031110009', 'en', false, null), 'not one character of the organisation fits beside this link');
    }

    #[Test]
    public function anOrganisationNameThatCannotFitFallsBackToTheBareText(): void
    {
        $link = 'https://soirely.test/w/' . Str\repeat('x', 22);

        self::assertSame('Your staff link: ' . $link, self::service(StaffLinkTextWording::class)->text('Owambe', 'Ìrè Events', $link, '+2348031110009', 'en', false, null), 'Ì makes the text Unicode, 70 characters, where neither name fits');
    }

    #[Test]
    public function aLongEventNameInPortugueseStaysOneSegment(): void
    {
        $link = 'https://soirely.test/w/' . Str\repeat('x', 22);
        $event = 'Casamento da Joana e do Rui na Quinta do Lago em Sintra com jantar e baile ate de madrugada para toda a familia';

        $text = self::service(StaffLinkTextWording::class)->text($event, 'Festas Lisboa', $link, '+351912345678', 'pt', false, null);

        self::assertSame(1, SmsSegmentCounter::count($text)->parts, $text);
        self::assertMatchesRegularExpression('#Casamento da Joana[^.]*\.\.\. #', $text);
        self::assertStringContainsString('Festas Lisboa', $text);
        self::assertStringEndsWith($link, $text);
    }

    #[Test]
    public function aFirstTextInGsm7StaysOneSegmentWithReplyStopInIt(): void
    {
        self::service(Connection::class)->executeStatement("UPDATE organisations SET name = 'Ire Events' WHERE id = :id", ['id' => $this->organisation->getId()->toRfc4122()]);
        self::em()->clear();

        $grace = $this->person('Grace Okon', '07400 123456', 'GB');
        $this->text($grace);
        $this->work();
        $body = $this->sent()[0]['body'];

        self::assertSame(1, SmsSegmentCounter::count($body)->parts, $body);
        self::assertStringStartsWith('Your staff link for Owambe from Ire Events: ', $body);
        self::assertStringEndsWith("\nReply STOP to opt out.", $body);
    }

    #[Test]
    public function theFirstTextToANumberAddsTheStopLineOnItsOwnLine(): void
    {
        $this->text($this->ada);
        $this->work();
        $this->report(0, 'sent');
        $this->text($this->ada);
        $this->work();
        $sent = $this->sent();

        self::assertStringContainsString("\n", $sent[0]['body']);
        self::assertStringNotContainsString("\n", $sent[1]['body']);
    }

    #[Test]
    public function aFirstTextToANigerianNumberEndsOnThePersonsOwnStopLinkThatOutlivesTheirLink(): void
    {
        $this->text($this->ada);
        $this->work();
        $body = $this->sent()[0]['body'];
        $line = Str\after_last($body, "\n") ?? self::fail($body);

        self::assertStringStartsWith('Stop texts: ', $line);
        self::assertStringContainsString(StaffStopLinks::PAGE, $line);
        self::assertStringNotContainsString(StaffLinkIssuer::PATH, $line, 'never the staff link');
        self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts, $body);
        $token = Str\after_last($line, '#') ?? self::fail($line);

        $standing = ['organisation' => 'Ìrè Events', 'channels' => ['texts' => ['onRecord' => true, 'on' => true]]];
        self::assertSame($standing, $this->yours('POST', ['staffTextsToken' => $token]));
        self::assertSame($standing, $this->yours('POST', ['staffTextsToken' => $token]), 'opened twice');
        self::assertSame(0, $this->suppressions(), 'opening the link changes nothing');

        $this->report(0, 'undelivered');
        $stopped = ['organisation' => 'Ìrè Events', 'channels' => ['texts' => ['onRecord' => true, 'on' => false]]];
        self::assertSame($stopped, $this->yours('PUT', ['staffTextsToken' => $token, 'channel' => 'texts', 'on' => false]));
        self::assertTrue($this->row($this->ada)['textsStopped']);
        $result = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', $this->path('link-texts'))['result'] ?? null);
        self::assertSame([0, 1], [$result['sending'], $result['stopped']], 'Text links to {n} leaves the person out');

        self::assertSame($standing, $this->yours('PUT', ['staffTextsToken' => $token, 'channel' => 'texts', 'on' => true]), 'Undo');
        self::assertFalse($this->row($this->ada)['textsStopped']);

        $this->yours('PUT', ['staffTextsToken' => $token, 'channel' => 'email', 'on' => false]);
        self::assertSame(422, $this->statusCode(), 'the link names a number, not a guest');

        $this->as($this->owner, 'POST', $this->linkPath($this->ada) . '/replace');
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'PUT', $this->path($this->ada), ['fullName' => 'Ada Obi', 'mobile' => ['countryCode' => 'NG', 'number' => '0803 111 0019']]);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-08T10:00:00Z');

        self::assertSame($stopped, $this->yours('PUT', ['staffTextsToken' => $token, 'channel' => 'texts', 'on' => false]), 'after Replace link, the window and a new number');
        self::assertFalse($this->row($this->ada)['textsStopped'], 'it stops the number the text went to, not the new one');
        self::assertSame(['+2348031110009'], Vec\keys(self::service(GuestSuppressions::class)->among($this->organisation->getId(), GuestChannel::Texts, ['+2348031110009', '+2348031110019'])));

        $this->at('2027-03-02T10:00:00Z');
        $this->as($this->owner, 'DELETE', $this->path($this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($stopped, $this->yours('POST', ['staffTextsToken' => $token]), 'after the person is removed');

        $this->yours('POST', ['staffTextsToken' => Str\slice($token, 0, 43) . ('A' === Str\slice($token, 43) ? 'B' : 'A')]);
        self::assertSame(404, $this->statusCode(), 'a tampered token');
    }

    #[Test]
    public function aNumberThatTakesRepliesGetsNoStopLink(): void
    {
        $grace = $this->person('Grace Okon', '07400 123456', 'GB');
        $this->text($grace);
        $this->work();

        self::assertStringEndsWith("\nReply STOP to opt out.", $this->sent()[0]['body']);
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT count(*) FROM staff_stop_links')));
    }

    #[Test]
    public function whileSoirelyStopsTheOrganisationsMessagesNeitherTextTheLinkNorTextLinksGoesAndNothingIsHeld(): void
    {
        $this->stopMessages();

        foreach ([$this->linkPath($this->ada) . '/text/check', $this->linkPath($this->ada) . '/text', $this->path('link-texts/check'), $this->path('link-texts')] as $path) {
            $this->as($this->owner, 'POST', $path);
            $this->assertStoppedAndNothingQueued($path);
        }
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function yours(string $method, array $body): array
    {
        $this->client->request($method, '/api/your-messages', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));

        return $this->last();
    }

    private function suppressions(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT count(*) FROM guest_suppressions'));
    }

    #[Test]
    public function aLinkTextedToAustraliaIsChargedAtTheCreditsItsCheckShowedThoughThePriceRose(): void
    {
        $jack = $this->person('Jack Murray', '0412 345 678', 'AU');
        $this->at('2027-03-02T03:00:00Z');
        $check = $this->as($this->owner, 'POST', $this->linkPath($jack) . '/text/check');
        $used = Type\shape(['used' => Type\int()], true)->coerce($check['credits'])['used'];
        self::service(ScriptedSmsPriceList::class)->prices['AU'] = 126_000;
        $this->at('2027-03-03T03:00:00Z');

        $this->as($this->owner, 'POST', $this->linkPath($jack) . '/text', ['rates' => $check['rates'] ?? null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertCount(1, $this->sent());
        self::assertSame(['AU', 10, $used], self::service(Connection::class)->fetchNumeric("SELECT country, credits_per_unit, credits_taken FROM usage_records WHERE kind = 'sms'"));
    }

    #[Test]
    #[TestWith(['CU', '+53 5 1234567', 'no_country_price'])]
    #[TestWith(['IS', '+354 611 2345', 'no_reason_given'])]
    public function aLinkTextWithNoPriceIsNotSentAndItsRowSaysWhy(string $country, string $mobile, string $reason): void
    {
        $yoel = $this->person('Yoel Cruz', $mobile, $country);
        $before = $this->credits();

        self::assertSame(1, $this->as($this->owner, 'POST', $this->path('link-texts/check'))['people'] ?? null, 'the Nigerian number alone');
        self::assertSame(0, $this->text($yoel)['sending']);
        self::assertSame($reason, Type\dict(Type\string(), Type\mixed())->coerce($this->last()['staff'] ?? null)['linkTextNotDeliveredReason'] ?? null, 'the answer itself says why');
        self::assertSame(0, $this->pendingDeliveries());
        $this->work();

        self::assertSame([], $this->sent());
        self::assertSame([$reason, null], [$this->rowField($yoel, 'linkTextNotDeliveredReason'), $this->rowField($yoel, 'linkText')]);
        self::assertSame($before, $this->credits());
        self::assertSame(0, $this->pendingDeliveries(), 'never tried again');
    }

    #[Test]
    public function aBulkPressForThoseWithNoPriceRecordsThemAndTextsNobodyElse(): void
    {
        $yoel = $this->person('Yoel Cruz', '+53 5 1234567', 'CU');
        self::assertSame(1, $this->as($this->owner, 'POST', $this->path('link-texts/check'))['unpriced'] ?? null);

        $this->as($this->owner, 'POST', $this->path('link-texts'), ['unpricedOnly' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertSame('no_country_price', $this->rowField($yoel, 'linkTextNotDeliveredReason'));
        self::assertSame([], $this->sent(), 'the Nigerian number was not in what the check found');
    }

    private function rowField(string $staffId, string $field): mixed
    {
        $staff = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null);

        return (Vec\values(Vec\filter($staff, static fn (array $one): bool => $staffId === $one['id']))[0] ?? self::fail('nobody ' . $staffId))[$field];
    }

    /** @return array<string, mixed> */
    private function text(string $staffId): array
    {
        $answer = $this->as($this->owner, 'POST', $this->linkPath($staffId) . '/text');
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Type\dict(Type\string(), Type\mixed())->coerce($answer['result'] ?? null);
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

    private function pendingDeliveries(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne("SELECT count(*) FROM notification_deliveries WHERE type = 'staff.link_text' AND status = 'pending'"));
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

    /** @return array<string, mixed> */
    private function open(string $what, #[SensitiveParameter] string $token): array
    {
        $this->gone($what, $token);
        self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());

        return $this->last();
    }

    /** @return array{int, string} the status and the body, less the correlation id every answer has its own of */
    private function gone(string $what, #[SensitiveParameter] string $token): array
    {
        $this->client->request('POST', '/api/staff-links/' . $what, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token]));

        return [$this->statusCode(), Regex\replace((string) $this->client->getResponse()->getContent(), '/,"correlationId":"[0-9a-f-]{36}"/', '')];
    }

    private function at(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
    }

    private function deliver(string $staffId, string $how = ''): string
    {
        $answer = $this->as($this->owner, 'POST', $this->linkPath($staffId) . $how);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Type\string()->coerce($answer['url'] ?? null);
    }

    private static function token(string $url): string
    {
        return Str\after_last($url, '/') ?? self::fail('no token in ' . $url);
    }

    /** @return array{id: string, link: string, linkBy: ?string, linkAt: ?string, linkVia: ?string, linkText: mixed, linkTextNotDeliveredAt: ?string, textsStopped: bool} */
    private function row(string $staffId): array
    {
        $staff = Type\vec(Type\shape([
            'id' => Type\string(),
            'link' => Type\string(),
            'linkBy' => Type\nullable(Type\string()),
            'linkAt' => Type\nullable(Type\string()),
            'linkVia' => Type\nullable(Type\string()),
            'linkText' => Type\mixed(),
            'linkTextNotDeliveredAt' => Type\nullable(Type\string()),
            'textsStopped' => Type\bool(),
        ]))->coerce(Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null), static fn (array $one): array => Dict\select_keys($one, ['id', 'link', 'linkBy', 'linkAt', 'linkVia', 'linkText', 'linkTextNotDeliveredAt', 'textsStopped'])));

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
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $this->jobId, 'startsAt' => $from, 'endsAt' => $to, 'needed' => 1]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shift = Type\shape(['id' => Type\string(), 'job' => Type\string()], true)->coerce(Type\vec(Type\mixed())->coerce($this->last()['shifts'] ?? null)[0] ?? null);

        return ['id' => $shift['id'], 'job' => $shift['job']];
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
            'endsAt' => '2027-03-07T02:00',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function path(string $rest): string
    {
        return '' === $rest ? '/api/events/' . $this->eventId . '/staff' : '/api/events/' . $this->eventId . '/staff/' . $rest;
    }

    private function linkPath(string $staffId): string
    {
        return $this->path($staffId . '/link');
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
