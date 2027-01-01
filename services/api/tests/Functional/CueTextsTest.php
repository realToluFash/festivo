<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\Model\RecordedDeletion;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Messaging\Credits\WaitingForCredits;
use App\Domain\Messaging\GuestMessages\GuestMessageCounts;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\MemberNotices\MemberNoticeEraser;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Webhook\WhatsAppStatusWebhook;
use App\Domain\Organisation\MessagesStop\MessagesStopper;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\RunOfShow\Cue\Texts\CueCodeCharges;
use App\Domain\RunOfShow\Cue\Texts\CueCorrectionNotice;
use App\Domain\RunOfShow\Cue\Texts\CueTextNotice;
use App\Domain\RunOfShow\Cue\Texts\CueTextRun;
use App\Domain\RunOfShow\Cue\Texts\CueTexts;
use App\Domain\User\AccountDeletion\AccountDeletionReplayer;
use App\Domain\User\AccountDeletion\AccountRemover;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\PhoneCodeDispatch;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\CreditPackAdjustmentAction;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\RealtimeTopic;
use App\Enum\RecordedDeletionKind;
use App\Enum\TextPayer;
use App\Http\AfterResponse;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\AnsweringTextMessageSender;
use App\Tests\Double\Billing\ScriptedSmsPriceList;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use App\Tests\Traits\RefundsCreditPacks;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Text me 10 minutes before I'm on (sc-14611): the code, its caps and refusals, the credits set aside, the texts as the night moves, their one correction when a cue moves later (sc-14700), and the number's erasure. */
final class CueTextsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;
    use ReadsSentPhoneCodes;
    use RefundsCreditPacks;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NIGERIAN = '+2348031234567';

    private const string OTHER_NIGERIAN = '+2348037654321';

    private const string AMERICAN = '+16502530000';

    private const string BRITISH = '+447400123456';

    private const string CUBAN = '+5351234567';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    /** @var array<string, string> item ids by title */
    private array $items = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::getContainer()->set(PhoneCodeChannels::class, new PhoneCodeChannels(true, 'US'));
        self::mockTime(new DateTimeImmutable('2027-03-06T11:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live();
        $this->item(['title' => 'Welcome', 'startsAt' => '2027-03-06T14:00', 'lengthMinutes' => 30, 'place' => 'Garden', 'ownerName' => 'Tunde']);
        $this->item(['title' => 'Ceremony', 'startsAt' => '2027-03-06T14:30', 'lengthMinutes' => 30, 'place' => 'Garden', 'ownerName' => 'Bisi']);
        $this->item(['title' => 'First dance', 'startsAt' => '2027-03-06T15:00', 'lengthMinutes' => 30, 'place' => 'Hall', 'ownerName' => 'Tunde']);
        $this->item(['title' => 'Toasts', 'startsAt' => '2027-03-06T15:30', 'lengthMinutes' => 30, 'ownerName' => 'Tunde']);
        $this->setCredits(100000);
    }

    #[Test]
    public function nothingIsSentToTheNumberBeforeItsCodeIsEntered(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '0803 123 4567', 'NG');
        self::assertSame(204, $this->statusCode(), $this->raw());

        self::assertSame([self::NIGERIAN], Vec\map(self::service(RecordingWhatsAppSender::class)->sent, static fn (array $sent): string => $sent['to']));
        $texts = $this->texts($token);
        self::assertNull($texts['on']);
        self::assertSame(["+234\u{00A0}••••\u{00A0}4567", false, 'whatsapp'], [$texts['code']['number'], $texts['code']['changing'], $texts['code']['channel']]);
        self::assertStringNotContainsString('8031234567', $this->raw());

        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function theRightCodeTurnsTextsOnAndSetsAsideOneWhatsAppMessageForEachCue(): void
    {
        $token = $this->tokenFor('Tunde');
        $before = $this->credits();
        $this->turnOn($token, self::NIGERIAN, 'NG');

        $texts = $this->texts($token);
        self::assertSame(['number' => "+234\u{00A0}••••\u{00A0}4567", 'channel' => 'whatsapp'], $texts['on']);
        self::assertNull($texts['code']);
        self::assertSame(['held', 'held', 'held'], Vec\map($texts['cues'], static fn (array $cue): mixed => $cue['text']));
        self::assertSame(4, $this->holds('whatsapp'), 'the code and one text for each of three cues');
        self::assertLessThan($before, $this->credits());
    }

    #[Test]
    public function theTextGoesByWhatsAppTenMinutesBeforeTheExpectedStartNamingTheHostFirst(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');

        $this->runAt('2027-03-06T12:49:00Z');
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        $this->runAt('2027-03-06T12:50:00Z');

        $sent = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $sent);
        self::assertSame(self::NIGERIAN, $sent[0]['to']);
        self::assertSame(['soirely_cue_soon_place', ['Ìrè Events', 'Tunde', 'Welcome', 'Garden', '14:00']], [$sent[0]['message']->name, $sent[0]['message']->body]);
        self::assertSame(['sent', 'held', 'held'], Vec\map($this->texts($token)['cues'], static fn (array $cue): mixed => $cue['text']));
    }

    #[Test]
    public function whileSoirelyStopsTheOrganisationsMessagesNoCueTextGoesToItsStaff(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        self::service(MessagesStopper::class)->stop($this->organisation->getId()->toRfc4122(), 'Adaeze from support', 'Texts its staff never agreed to', true);

        $this->runAt('2027-03-06T12:50:00Z');
        $this->runAt('2027-03-06T14:20:00Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame(['messages_stopped', 'messages_stopped', 'messages_stopped'], self::service(Connection::class)->fetchFirstColumn("SELECT not_sent_reason FROM notification_deliveries WHERE type = 'run_of_show.cue_soon'"), 'one for each of his three cues');
    }

    #[Test]
    public function aCueWithNoPlaceGoesByTheTemplateWithoutOneAboutItsExpectedStartRoundedDownToFiveMinutes(): void
    {
        $this->item(['title' => 'Late toast', 'startsAt' => '2027-03-06T13:07', 'lengthMinutes' => 10, 'ownerName' => 'Tunde']);
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');

        $this->runAt('2027-03-06T11:57:00Z');
        $sent = Vec\values(Vec\filter(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): bool => 'Late toast' === ($sent['message']->body[2] ?? null)));

        self::assertCount(1, $sent);
        self::assertSame(['soirely_cue_soon', ['Ìrè Events', 'Tunde', 'Late toast', '13:05']], [$sent[0]['message']->name, $sent[0]['message']->body]);
    }

    #[Test]
    public function aCueCodeTextedToNigeriaGoesFromTheEventsAccountUnderSoirelysId(): void
    {
        self::service(RecordingWhatsAppSender::class)->refused = [self::NIGERIAN];

        $this->sendCode($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');

        self::assertSame(204, $this->statusCode(), $this->raw());
        $sent = Vec\values(Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => self::NIGERIAN === $sent['to']));
        self::assertCount(1, $sent);
        self::assertSame([self::NIGERIAN, TextPayer::Organisation, 'Soirely'], [$sent[0]['to'], $sent[0]['payer'], $sent[0]['from']], 'sc-556');
    }

    #[Test]
    public function inAnSmsOnlyCountryTheCodeAndTheTextsGoBySmsWithinThreeParts(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::AMERICAN, 'US');
        self::assertSame('sms', $this->texts($token)['on']['channel'] ?? null);

        $this->runAt('2027-03-06T13:50:00Z');
        $texts = Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => Str\contains($sent['body'], 'First dance'));

        self::assertCount(1, $texts);
        self::assertSame([TextPayer::Organisation], Vec\unique(Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): TextPayer => $sent['payer'])), 'the cue code and the texts both go from the events account (sc-556)');
        $body = Vec\values($texts)[0]['body'];
        self::assertStringStartsWith('Ìrè Events: Tunde, First dance at Hall is on at about 15:00.', $body);
        self::assertStringContainsString('/c/' . $token, $body);
        self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function aLongTitleAndANonGsmNameStillFitInThreeParts(): void
    {
        $notice = self::service(CueTextNotice::class);
        $title = Str\repeat('Toast to the couple ', 6);
        $body = $notice->sms('Ìrè Events', 'Ọlágúnjú Ọ̀ṣọ́ọ̀sì', $title, 'Garden', '15:30', 'https://soirely.test/c/' . Str\repeat('x', 22), 'en', self::AMERICAN);

        self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts);
        self::assertMatchesRegularExpression('/Toast to the [^.]*… at Garden/u', $body);
        self::assertStringContainsString('Ìrè Events:', $body);
    }

    #[Test]
    public function aTextThatWouldGoAsGsmShortensWithThreeFullStopsSoItStaysGsm(): void
    {
        $body = self::service(CueTextNotice::class)->sms('Ire Events', 'Tunde', Str\repeat('Toast to the couple ', 30), 'Garden', '15:30', 'https://soirely.test/c/' . Str\repeat('x', 22), 'en', self::AMERICAN);

        self::assertFalse(SmsSegmentCounter::count($body)->unicode);
        self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts);
        self::assertMatchesRegularExpression('/Toast to the couple [^…]*\\.\\.\\. at Garden/u', $body);
    }

    #[Test]
    public function aShortenedFieldEndsInAWordBeforeItsEllipsisNeverInPunctuation(): void
    {
        $notice = self::service(CueTextNotice::class);

        foreach (Vec\range(0, 20) as $pad) {
            $place = Str\repeat('x', $pad) . Str\repeat('Cibeles, north wing; ', 12);
            $body = $notice->sms('Ìrè Events', 'Tunde', 'First dance', $place, '15:30', 'https://soirely.test/c/' . Str\repeat('x', 22), 'en', self::AMERICAN);

            self::assertDoesNotMatchRegularExpression('/[ ,;:\-–—]…/u', $body, $body);
        }
    }

    #[Test]
    public function aLongNamePlaceAndHostGiveWayAfterTheTitleInThatOrderTheHostLast(): void
    {
        $notice = self::service(CueTextNotice::class);
        $url = 'https://soirely.test/c/' . Str\repeat('x', 22);
        $title = Str\repeat('Toast to the couple ', 6);
        $name = Str\repeat('Ọlágúnjú Ọ̀ṣọ́ọ̀sì ', 4);
        $place = Str\repeat('The Garden Pavilion by the Lake ', 2);
        $host = 'Ìrè Events and Celebrations of Lagos';

        $nameGives = $notice->sms('Ìrè Events', $name, $title, 'The Garden Pavilion', '15:30', $url, 'en', self::AMERICAN);
        $placeGives = $notice->sms('Ìrè Events', $name, $title, $place, '15:30', $url, 'en', self::AMERICAN);
        $hostGives = $notice->sms($host, $name, $title, $place, '15:30', $url . Str\repeat('y', 24), 'en', self::AMERICAN);

        foreach ([$nameGives, $placeGives, $hostGives] as $body) {
            self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts, $body);
        }
        self::assertMatchesRegularExpression('/^Ìrè Events: Ọlágúnjú [^,]*…, Toast to t… at The Garden Pavilion is on/u', $nameGives);
        self::assertMatchesRegularExpression('/^Ìrè Events: Ọlágúnjú Ọ…, Toast to t… at The Garden Pavilion by the Lake [^,]+… is on/u', $placeGives);
        self::assertMatchesRegularExpression('/^Ìrè Events and Celebrations of La…: Ọlágúnjú Ọ…, Toast to t… at The Garden… is on/u', $hostGives);
    }

    #[Test]
    public function eachFieldKeepsItsFirstTenCharactersUntilThatIsNotEnoughThenGoesShorterInTheSameOrder(): void
    {
        $notice = self::service(CueTextNotice::class);
        $url = 'https://soirely.test/c/' . Str\repeat('x', 22);
        $title = Str\repeat('Toast to the couple ', 6);
        $place = Str\repeat('The Garden Pavilion by the Lake ', 2);
        $short = $notice->sms('Ìrè Events', 'Tunde', 'Pastor', $place . $place, '15:30', $url, 'en', self::AMERICAN);
        $tenEach = $notice->sms('Ìrè Events and Celebrations', 'Ọlágúnjú Ọ̀ṣọ́ọ̀sì', $title, $place, '15:30', $url . Str\repeat('y', 44), 'en', self::AMERICAN);
        $shorter = $notice->sms('Ìrè Events and Celebrations', 'Ọlágúnjú Ọ̀ṣọ́ọ̀sì', $title, $place, '15:30', $url . Str\repeat('y', 60), 'en', self::AMERICAN);

        self::assertStringContainsString('Tunde, Pastor at The Garde', $short);
        self::assertMatchesRegularExpression('/^Ìrè Events an…: Ọlágúnjú Ọ…, Toast to t… at The Garden… is on/u', $tenEach);
        self::assertMatchesRegularExpression('/^Ìrè Events…: Ọlágún…, T… at The Garden… is on/u', $shorter);
        foreach ([$short, $tenEach, $shorter] as $body) {
            self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts, $body);
        }
    }

    #[Test]
    public function aGsmFieldThatThreeFullStopsWouldNotShortenStaysWholeAndTheNextFieldGivesOnlyWhatTheTextNeeds(): void
    {
        $notice = self::service(CueTextNotice::class);
        $name = Str\repeat('Oluwatobiloba', 40);

        foreach (['First dance', 'Cake cutting', 'Opening toast'] as $title) {
            $body = $notice->sms('Ire Events', $name, $title, 'Garden', '15:30', 'https://soirely.test/c/' . Str\repeat('x', 22), 'en', self::AMERICAN);
            $count = SmsSegmentCounter::count($body);

            self::assertFalse($count->unicode, $body);
            self::assertStringContainsString('..., ' . $title . ' at Garden', $body, $body);
            self::assertSame(3 * 153, $count->characters, $body);
        }
    }

    #[Test]
    public function noTextGoesWhileAnotherOfTheOwnersCuesIsRunningAndItsCreditsAreGivenBack(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->pressed('Ceremony', 'skip');
        $held = $this->holds('whatsapp');

        $this->runAt('2027-03-06T13:50:00Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame($held - 2, $this->holds('whatsapp'), 'Welcome started and First dance fell due while it ran');
    }

    #[Test]
    public function thePageOffersNoCueOnceTheOwnersLastCueIsRunning(): void
    {
        $token = $this->tokenFor('Tunde');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'skip');
        $this->pressed('First dance', 'skip');
        $this->pressed('Toasts', 'start');

        $texts = $this->texts($token);
        self::assertSame([[], true], [$texts['cues'], $texts['running']]);
    }

    #[Test]
    public function noTextForACueStartedOrSkippedBeforeItsTextAndItsCreditsAreGivenBack(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T12:30:00Z'));
        $this->pressed('Toasts', 'skip');
        $this->runAt('2027-03-06T12:31:00Z');

        self::assertSame(['held', 'held'], Vec\map($this->texts($token)['cues'], static fn (array $cue): mixed => $cue['text']));
        self::assertSame(3, $this->holds('whatsapp'), 'the code and two texts');
    }

    #[Test]
    public function theFifthCodeInADayIsTheLastAndTheSixthIsRefusedWithRetryAfter(): void
    {
        $token = $this->tokenFor('Tunde');

        foreach (Vec\range(1, 5) as $send) {
            self::mockTime(new DateTimeImmutable('2027-03-06T11:00:00Z')->modify('+' . $send . ' minutes'));
            $this->sendCode($token, '0803 123 456' . $send, 'NG');
            self::assertSame(204, $this->statusCode(), $this->raw());
        }

        self::mockTime(new DateTimeImmutable('2027-03-06T11:07:00Z'));
        $sent = Iter\count(self::service(RecordingWhatsAppSender::class)->sent);
        $this->sendCode($token, '0803 123 4569', 'NG');

        self::assertSame(429, $this->statusCode());
        self::assertSame('codes_today', $this->reason());
        self::assertSame((string) (24 * 3600 - 6 * 60), $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame($sent, Iter\count(self::service(RecordingWhatsAppSender::class)->sent));
    }

    #[Test]
    public function theEleventhCodeForALinkIsRefusedWithNoRetryAfterAndANewLinkStartsItsOwnCount(): void
    {
        $token = $this->tokenFor('Tunde');

        foreach ([0, 1] as $day) {
            self::service(Connection::class)->executeStatement("UPDATE cue_text_codes SET sent_at = sent_at - INTERVAL '1 day'");

            foreach (Vec\range(0, 4) as $send) {
                self::mockTime(new DateTimeImmutable('2027-03-06T11:00:00Z')->modify('+' . ($send * 2) . ' minutes'));
                $this->sendCode($token, '0803 123 45' . $day . $send, 'NG');
                self::assertSame(204, $this->statusCode(), $this->raw());
            }
        }

        self::mockTime(new DateTimeImmutable('2027-03-06T11:30:00Z'));
        $this->sendCode($token, '0803 123 4567', 'NG');
        self::assertSame(429, $this->statusCode());
        self::assertSame('link_codes_spent', $this->reason());
        self::assertNull($this->client->getResponse()->headers->get('Retry-After'));

        $this->as('POST', '/api/events/' . $this->eventId . '/cue-links/replace', ['owner' => 'Tunde']);
        $this->sendCode($this->tokenFor('Tunde'), '0803 123 4567', 'NG');
        self::assertSame(204, $this->statusCode(), $this->raw());
    }

    #[Test]
    public function aNumberThatStoppedThisOrganisersMessagesIsRefusedWithNothingSent(): void
    {
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::WhatsApp, self::NIGERIAN, GuestSuppressionReason::OptedOut);

        $this->sendCode($this->tokenFor('Tunde'), '08031234567', 'NG');

        self::assertSame(409, $this->statusCode());
        self::assertSame('number_stopped', $this->reason());
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->sent);
    }

    #[Test]
    public function anAustralianNumberGetsItsCodeAndItsTextsBySmsAtTheFormulasPrice(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, '+61412345678', 'AU');

        self::assertSame('sms', Type\dict(Type\string(), Type\mixed())->coerce($this->texts($token)['on'])['channel']);
        self::assertSame([[10]], Vec\unique(self::service(Connection::class)->fetchAllNumeric("SELECT credits_per_unit FROM usage_reservations WHERE country = 'AU'")));
        $hold = $this->holdOf('Welcome');
        self::service(ScriptedSmsPriceList::class)->prices['AU'] = 126_000;
        $this->runAt('2027-03-06T12:50:00Z');

        self::assertCount(1, Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => Str\contains($sent['body'], 'Welcome')));
        self::assertSame(10, self::service(Connection::class)->fetchOne('SELECT credits_per_unit FROM usage_records WHERE reservation_id = ?', [$hold]));
    }

    /** sc-149052 */
    #[Test]
    public function withARateCardInForceAnAustralianNumberGetsItsCodeAndItsTextsByWhatsApp(): void
    {
        self::putStandIn();
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, '+61412345678', 'AU');

        self::assertSame('whatsapp', Type\dict(Type\string(), Type\mixed())->coerce($this->texts($token)['on'])['channel']);
        self::assertSame([['whatsapp', 2]], Vec\unique(self::service(Connection::class)->fetchAllNumeric("SELECT kind, credits_per_unit FROM usage_reservations WHERE country = 'AU'")));
    }

    /** sc-149052 */
    #[Test]
    public function withARateCardInForceANumberInACountryWithNoSmsPriceGetsItsCodeAndItsTextsByWhatsApp(): void
    {
        self::putStandIn();
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::CUBAN, 'CU');

        self::assertSame('whatsapp', Type\dict(Type\string(), Type\mixed())->coerce($this->texts($token)['on'])['channel']);
        self::assertSame(Vec\fill(4, ['whatsapp', 2]), $this->reservedFor('CU'), 'the code and a text for each of three cues');
    }

    /** sc-149052 */
    #[Test]
    public function aFailedWhatsAppCodeInACountryWithNoSmsPriceShowsTheNumberUnreachable(): void
    {
        self::putStandIn();
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, self::CUBAN, 'CU');
        self::assertSame(204, $this->statusCode(), $this->raw());

        $this->whatsAppStatus(self::service(RecordingWhatsAppSender::class)->sent[0]['id'], 'failed');

        $texts = $this->texts($token);
        self::assertTrue(Type\dict(Type\string(), Type\mixed())->coerce($texts['code'])['unreachable']);
        self::assertNull($texts['refused']);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    /** sc-149052 */
    #[Test]
    public function aCodeFirstTextedIsResentAndHeldBySmsOnceARateCardComesIntoForce(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '+61412345678', 'AU');
        self::assertSame(204, $this->statusCode(), $this->raw());
        self::putStandIn();
        self::service(Connection::class)->executeStatement("UPDATE verification_challenges SET created_at = created_at - INTERVAL '5 minutes'");
        self::em()->clear();

        $this->post('/api/cue-links/texts/code/resend', ['token' => $token]);

        self::assertSame(204, $this->statusCode(), $this->raw());
        self::assertSame([['sms', 10], ['sms', 10]], $this->reservedFor('AU'));
        self::assertCount(2, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->sent);
    }

    #[Test]
    public function aNumberInACountryWithNoPriceIsRefusedInItsOwnWordsWithNothingSentOrCounted(): void
    {
        $token = $this->tokenFor('Tunde');
        $before = $this->credits();
        $this->sendCode($token, self::CUBAN, 'CU');

        self::assertSame([409, 'no_country_price'], [$this->statusCode(), $this->reason()], $this->raw());
        self::assertSame('Texts cannot be sent to this country. Keep this screen open.', $this->last()['detail'] ?? null);
        self::assertSame([0, $before], [$this->numbers(), $this->credits()]);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM cue_text_codes')));
    }

    #[Test]
    public function changeNumberToACountryWithNoPriceKeepsTheNumberOnAndItsHolds(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::AMERICAN, 'US');
        $on = $this->texts($token)['on'];
        $held = $this->holds('sms');

        $this->sendCode($token, self::CUBAN, 'CU');

        self::assertSame([409, 'no_country_price'], [$this->statusCode(), $this->reason()], $this->raw());
        self::assertSame([$on, $held], [$this->texts($token)['on'], $this->holds('sms')]);
    }

    #[Test]
    public function aPriceThatCannotBeReadIsAServerFailureAndNeverARefusal(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '+3546112345', 'IS');

        self::assertSame([503, ''], [$this->statusCode(), $this->reason()], $this->raw());
        self::assertSame(0, $this->numbers());
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function sendCodeIsRefusedWithNothingSentWhenTheCreditsCannotCoverTheCodeAndTheTexts(): void
    {
        $this->setCredits(0);
        $this->spendIncluded();
        $token = $this->tokenFor('Tunde');

        $this->sendCode($token, '08031234567', 'NG');

        self::assertSame(409, $this->statusCode());
        self::assertSame('no_credits', $this->reason());
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->sent);
        self::assertNull($this->texts($token)['code']);
        self::assertSame(0, $this->numbers());
    }

    #[Test]
    public function stopTextsErasesTheNumberAndGivesBackEveryHoldWhateverTheCredits(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->setCredits(0);

        $this->post('/api/cue-links/texts/stop', ['token' => $token]);

        self::assertSame(204, $this->statusCode(), $this->raw());
        self::assertNull($this->texts($token)['on']);
        self::assertSame(0, $this->numbers());
        self::assertSame(1, $this->holds('whatsapp'), 'only the code, until its reports charge it');
    }

    #[Test]
    public function aStopTextedFromTheNumberDoesWhatStopTextsDoes(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::AMERICAN, 'US');

        self::service(\App\Domain\Messaging\Sms\SmsKeywordAnswerer::class)->answer(self::AMERICAN, 'STOP');

        self::assertNull($this->texts($token)['on']);
        self::assertSame(0, $this->numbers());
    }

    #[Test]
    public function aStopAppliedInATransactionTellsTheScreensOnlyAfterTheCommit(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $hub = self::service(RecordingHub::class);
        $hub->published = [];
        $topic = RealtimeTopic::EventScreens->for($this->eventId);

        self::service(Connection::class)->transactional(static fn () => self::service(WhatsAppConsents::class)->stopEverywhere(self::NIGERIAN));
        self::assertSame(0, $this->numbers());
        self::assertNull($hub->lastOn($topic));

        self::service(AfterResponse::class)->run();
        self::assertNotNull($hub->lastOn($topic));
    }

    #[Test]
    public function theNumbersOnAnEventGoWhenItIsFinishedAndWithTheOldLinkWhenItIsReplaced(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->turnOn($this->tokenFor('Bisi'), self::AMERICAN, 'US');

        $this->as('POST', '/api/events/' . $this->eventId . '/cue-links/replace', ['owner' => 'Bisi']);
        self::assertSame(1, $this->numbers());

        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'ended', ended_at = :now WHERE id = :id", ['now' => '2027-03-06 11:00:00', 'id' => $this->eventId]);
        self::em()->clear();
        $this->runAt('2027-03-06T11:01:00Z');

        self::assertSame(0, $this->numbers());
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function aNumberWhoseCodeIsNeverEnteredIsErasedWhenTheCodeExpires(): void
    {
        $this->sendCode($this->tokenFor('Tunde'), '08031234567', 'NG');
        $this->runAt('2027-03-06T11:14:00Z');
        self::assertSame(1, $this->numbers());

        self::service(Connection::class)->executeStatement("UPDATE verification_challenges SET expires_at = NOW() - INTERVAL '1 second' WHERE cue_text_number_id IS NOT NULL");
        self::em()->clear();
        $this->runAt('2027-03-06T11:16:00Z');
        self::assertSame(0, $this->numbers());
    }

    #[Test]
    public function aNewNumberTakesThePlaceOfTheOneOnOnlyOnceItsCodeIsRight(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:05:00Z'));
        $this->sendCode($token, '0803 765 4321', 'NG');

        $texts = $this->texts($token);
        self::assertSame("+234\u{00A0}••••\u{00A0}4567", $texts['on']['number'] ?? null);
        self::assertSame(["+234\u{00A0}••••\u{00A0}4321", true], [$texts['code']['number'], $texts['code']['changing']]);

        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo('+2348037654321')]);
        self::assertSame(204, $this->statusCode(), $this->raw());
        self::assertSame("+234\u{00A0}••••\u{00A0}4321", $this->texts($token)['on']['number'] ?? null);
        self::assertSame(1, $this->numbers());
    }

    #[Test]
    public function theNumberIsInNoMembersResponseAndThePreviewDrawsTheCardOff(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');

        $preview = $this->as('POST', '/api/events/' . $this->eventId . '/cue-links/preview', ['owner' => 'Tunde']);
        self::assertSame(200, $this->statusCode());
        self::assertTrue($preview['texts']['preview'] ?? false);
        self::assertNull($preview['texts']['on']);

        foreach (['/cue-links', '/schedule'] as $path) {
            $this->as('GET', '/api/events/' . $this->eventId . $path);
            self::assertStringNotContainsString('4567', $this->raw());
        }
    }

    #[Test]
    public function aCodeDeliveredByWhatsAppIsChargedOnceAndItsOtherHoldIsGivenBack(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $id = self::service(RecordingWhatsAppSender::class)->sent[0]['id'];

        self::service(CueCodeCharges::class)->whatsAppReported($id, 'delivered');
        self::service(CueCodeCharges::class)->whatsAppReported($id, 'read');

        self::assertSame(['whatsapp'], $this->charged());
        self::assertSame(['cues'], self::service(Connection::class)->fetchFirstColumn('SELECT line FROM usage_records'), 'the code is under Cue links in Usage this period (sc-134121)');
        self::assertSame(0, $this->holds('whatsapp'));
    }

    #[Test]
    public function aCodeThatWentBothWaysIsChargedOnceForTheChannelThatDeliveredFirst(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $id = self::service(RecordingWhatsAppSender::class)->sent[0]['id'];
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(1, $this->fallBack());
        $sid = Vec\values(self::service(RecordingTextMessageSender::class)->sent)[0]['statusCallback'] ?? null;
        self::assertNotNull($sid, 'the code by SMS asks for its reports');

        self::service(CueCodeCharges::class)->smsReported($this->smsSid(), 'delivered');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:02:00Z'));
        self::service(CueCodeCharges::class)->whatsAppReported($id, 'delivered');

        self::assertSame(['sms'], $this->charged());
        self::assertSame(0, $this->holds('whatsapp') + $this->holds('sms'));
    }

    #[Test]
    public function aCodeSmsTheCreditsCannotCoverAfterWhatsAppFailedEndsInCantSendAndErasesTheNumber(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $id = self::service(RecordingWhatsAppSender::class)->sent[0]['id'];
        $this->setCredits(0);
        $this->spendIncluded();

        $this->whatsAppStatus($id, 'failed');
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        $this->runAt('2027-03-06T11:01:00Z');

        $texts = $this->texts($token);
        self::assertSame('credits', $texts['refused']);
        self::assertNull($texts['code']);
        self::assertSame(0, $this->numbers());

        $this->setCredits(50);
        self::assertSame('credits', $this->texts($token)['refused'], 'a top-up that covers a WhatsApp code and its texts does not cover the code again by SMS');

        $this->setCredits(80);
        self::assertNull($this->texts($token)['refused'], 'a top-up that covers the code by SMS and its texts offers Text me again');
    }

    /** @return iterable<string, array{string, string, string, int}> the step refused, a number, its country, and what a fresh code and three texts cost there */
    public static function refusals(): iterable
    {
        foreach (['code', 'resend', 'verify'] as $step) {
            yield $step . ', WhatsApp first' => [$step, self::NIGERIAN, 'NG', 8];
            yield $step . ', SMS only' => [$step, self::AMERICAN, 'US', 20];
        }
    }

    #[Test]
    #[DataProvider('refusals')]
    public function aRefusalForCreditsStandsUntilAFreshCodeAndItsTextsAreCoveredAndSendsNothingItself(string $step, string $number, string $country, int $needed): void
    {
        $token = $this->tokenFor('Tunde');
        $code = $this->refusedAt($step, $token, $number, $country);

        self::assertSame([409, 'no_credits'], [$this->statusCode(), $this->reason()], $this->raw());
        $sent = $this->sentSoFar();
        $held = $this->held();
        $texts = $this->texts($token);
        self::assertSame(['credits', null, null], [$texts['refused'], $texts['code'], $texts['on']]);
        self::assertStringNotContainsString(Str\slice($number, -4), $this->raw());
        self::assertSame(0, $this->numbers());

        $this->setCredits($held + $needed - 1);
        self::assertSame('credits', $this->texts($token)['refused'], 'one credit short');
        $this->setCredits($held + $needed);
        self::assertNull($this->texts($token)['refused']);
        self::assertSame([$sent, $held, 0], [$this->sentSoFar(), $this->held(), $this->numbers()], 'recovery alone sends and holds nothing');

        if (null !== $code) {
            $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $code]);
            self::assertGreaterThanOrEqual(400, $this->statusCode(), 'the refused code is spent');
            self::assertNull($this->texts($token)['on']);
        }

        self::mockTime(new DateTimeImmutable('2027-03-06T11:10:00Z'));
        $this->sendCode($token, $number, $country);
        self::assertSame(204, $this->statusCode(), $this->raw());
        self::assertNull($this->texts($token)['refused']);
    }

    #[Test]
    #[DataProvider('refusals')]
    public function aChangeRefusedBeforeItsStopIsSeenRecoversToo(string $step, string $number, string $country): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::BRITISH, 'GB');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:05:00Z'));
        $this->refusedAt($step, $token, $number, $country);
        self::assertSame('cannot_move', $this->reason(), $this->raw());

        self::service(CueTexts::class)->stoppedByNumber(self::BRITISH);
        $this->setCredits(0);
        $texts = $this->texts($token);
        self::assertSame(['credits', null, null], [$texts['refused'], $texts['code'], $texts['on']]);

        $this->setCredits(100000);
        $texts = $this->texts($token);
        self::assertSame([null, null, null], [$texts['refused'], $texts['code'], $texts['on']]);
    }

    #[Test]
    public function aRefusedChangeTheOwnerKeptTheirNumberAfterIsNotBroughtBackByALaterStop(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::BRITISH, 'GB');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:05:00Z'));
        $this->refusedAt('code', $token, self::AMERICAN, 'US');
        self::assertSame('cannot_move', $this->reason(), $this->raw());

        $this->post('/api/cue-links/texts/keep', ['token' => $token]);
        self::assertNotNull($this->texts($token)['on']);
        self::service(CueTexts::class)->stoppedByNumber(self::BRITISH);
        $this->setCredits(0);

        self::assertNull($this->texts($token)['refused']);
    }

    #[Test]
    public function aRefusalIsTheAffectedLinksAloneAndOnlyItsOwnOrganisationsCreditsLiftIt(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->refusedAt('code', $token, self::NIGERIAN, 'NG');
        self::assertNull($this->texts($this->tokenFor('Bisi'))['refused']);

        $other = self::service(UserRegistrar::class)->register('other@ayo.events', 'Ayo Bello', self::PASSWORD)->user;
        self::onboard($other, withOrganisation: false);
        $funded = self::service(OrganisationFounder::class)->found($other, 'Ayo Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::service(Connection::class)->executeStatement(
            'UPDATE billing_accounts SET credit_balance = 100000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$funded->getId()->toRfc4122()],
        );

        self::assertSame('credits', $this->texts($token)['refused']);
    }

    #[Test]
    public function aSendCodeRefusedAfterTheCodesOwnSmsWasLiftsAtTheFreshCodesPrice(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, self::NIGERIAN, 'NG');
        $this->setCredits(0);
        $this->spendIncluded();
        $this->whatsAppStatus(self::service(RecordingWhatsAppSender::class)->sent[0]['id'], 'failed');
        $this->runAt('2027-03-06T11:01:00Z');
        self::assertSame('credits', $this->texts($token)['refused']);

        $this->sendCode($token, self::NIGERIAN, 'NG');
        self::assertSame('no_credits', $this->reason(), $this->raw());

        $this->setCredits($this->held() + 8);
        self::assertNull($this->texts($token)['refused']);
    }

    #[Test]
    public function aCodeSmsTheCreditsCannotCoverWhileWhatsAppIsOnlySilentKeepsTheCodeStep(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $this->setCredits(0);
        $this->spendIncluded();
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(0, $this->fallBack());
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        $texts = $this->texts($token);
        self::assertNull($texts['refused']);
        self::assertNotNull($texts['code']);
    }

    #[Test]
    public function noTextForACueMovedToAnotherOwnerAndItsCreditsAreGivenBack(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->ownedBy('First dance', 'Bisi');

        $this->runAt('2027-03-06T12:00:00Z');
        self::assertSame(['Welcome', 'Toasts'], Vec\map($this->texts($token)['cues'], static fn (array $cue): mixed => $cue['title']));
        self::assertSame(3, $this->holds('whatsapp'), 'the code and two texts');

        $this->runAt('2027-03-06T13:50:00Z');
        self::assertNotContains('First dance', $this->textedCues());
    }

    #[Test]
    public function theTextFollowsTheExpectedStartAsPressesMoveIt(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:10:00Z'));
        $this->pressed('Welcome', 'start');

        $this->runAt('2027-03-06T13:29:00Z');
        self::assertNotContains('Ceremony', $this->textedCues(), 'Welcome started 10 minutes late in the same garden, so Ceremony is expected at 14:40');

        $this->runAt('2027-03-06T13:30:00Z');
        $sent = Vec\filter(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): bool => 'Ceremony' === ($sent['message']->body[2] ?? null));
        self::assertCount(1, $sent);
        self::assertSame('14:40', Vec\values($sent)[0]['message']->body[4] ?? null);
    }

    #[Test]
    public function inAWhatsAppFirstCountryTheTextsGoBySmsOnceTheCodeWentBySms(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(1, $this->fallBack());
        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo(self::NIGERIAN)]);
        self::assertSame(204, $this->statusCode(), $this->raw());

        self::assertSame('sms', $this->texts($token)['on']['channel'] ?? null);
        self::assertSame(3, $this->holds('sms') - 1, 'a text for each of three cues, beside the code');

        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertCount(1, Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => Str\contains($sent['body'], 'Welcome')));
    }

    #[Test]
    public function aTextIsChargedForTheSmsPartsItTookAtThePriceItWasSetAsideAt(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::AMERICAN, 'US');
        $hold = $this->holdOf('Toasts');
        $price = Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT credits_per_unit FROM usage_reservations WHERE id = ?', [$hold]));
        $this->publishUnitCosts(['sms_per_segment', 'US'], $price + 50);

        $this->runAt('2027-03-06T14:20:00Z');

        $body = Vec\values(Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => Str\contains($sent['body'], 'Toasts')))[0]['body'] ?? self::fail('no text for Toasts');
        self::assertSame(2, SmsSegmentCounter::count($body)->parts, 'a text of 2 parts, set aside at 3: ' . $body);
        $record = self::service(Connection::class)->fetchAssociative('SELECT quantity, credits_per_unit FROM usage_records WHERE reservation_id = ?', [$hold]) ?: self::fail('the text was not charged');
        self::assertSame([2, $price], [Type\int()->coerce($record['quantity']), Type\int()->coerce($record['credits_per_unit'])]);
        self::assertSame('cues', self::service(Connection::class)->fetchOne('SELECT line FROM usage_records WHERE reservation_id = ?', [$hold]), 'the cue text is under Cue links (sc-134121)');
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT included_held + credit_units_held FROM usage_reservations WHERE id = ?', [$hold])), 'the third part goes back');
    }

    #[Test]
    public function aCodeNeitherChannelDeliveredIsChargedForItsSmsOnceADayHasPassed(): void
    {
        $this->sendCode($this->tokenFor('Tunde'), '08031234567', 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(1, $this->fallBack());

        self::mockTime(new DateTimeImmutable('2027-03-07T10:59:00Z'));
        self::assertSame(0, self::service(CueCodeCharges::class)->chargeLapsed());
        self::assertSame([], $this->charged());

        self::mockTime(new DateTimeImmutable('2027-03-07T11:02:00Z'));
        self::assertSame(1, self::service(CueCodeCharges::class)->chargeLapsed());
        self::assertSame(['sms'], $this->charged());
        self::assertSame(0, $this->holds('whatsapp') + $this->holds('sms'));
    }

    #[Test]
    public function aCodeWhoseSmsFailedAndWhoseWhatsAppFailedIsChargedNothing(): void
    {
        $this->sendCode($this->tokenFor('Tunde'), '08031234567', 'NG');
        $id = self::service(RecordingWhatsAppSender::class)->sent[0]['id'];
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(1, $this->fallBack());

        self::service(CueCodeCharges::class)->smsReported($this->smsSid(), 'failed');
        self::service(CueCodeCharges::class)->whatsAppReported($id, 'failed');

        self::assertSame([], $this->charged());
        self::assertSame(0, $this->holds('whatsapp') + $this->holds('sms'));
    }

    #[Test]
    public function aTextSetAsideAtTheCodeStillGoesOnceTheCreditsRunOut(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->setCredits(0);
        $this->spendIncluded();

        $this->runAt('2027-03-06T12:50:00Z');

        self::assertSame(['Welcome'], $this->textedCues());
    }

    #[Test]
    public function aCueTextSetAsideThreeDaysBeforeItsCueOutlastsThe24HourReleaseAndGoesOnItsHoldWhenDue(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $hold = $this->holdOf('Welcome');
        self::service(Connection::class)->executeStatement("UPDATE usage_reservations SET reserved_at = reserved_at - INTERVAL '3 days'");
        $this->spendIncluded();
        $this->setCredits($this->held());

        self::mockTime(new DateTimeImmutable('2027-03-06T12:00:00Z'));
        $this->releaseExpired();
        self::assertNull($this->releasedAt($hold), 'a cue text is not taken before it falls due');

        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame(['Welcome'], $this->textedCues());
        self::service(WhatsAppStatusWebhook::class)->receive(self::service(RecordingWhatsAppSender::class)->templates[0]['id'], 'delivered', 'utility', null);

        $record = self::service(Connection::class)->fetchAssociative('SELECT late, credits_taken FROM usage_records WHERE reservation_id = ?', [$hold]) ?: self::fail('the text was not charged');
        self::assertFalse(Type\bool()->coerce($record['late']));
        self::assertGreaterThanOrEqual(0, $this->balance());
        self::assertSame($this->held(), $this->balance(), 'charged out of its own hold, the rest still set aside');
    }

    #[Test]
    public function aCueTextNotHandedOffWithin24HoursOfFallingDueIsNotSentAndItsCreditsComeBack(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $hold = $this->holdOf('Welcome');
        self::mockTime(new DateTimeImmutable('2027-03-06T12:50:00Z'));
        self::service(CueTextRun::class)->run();
        $held = $this->held();

        self::mockTime(new DateTimeImmutable('2027-03-07T12:49:00Z'));
        $this->releaseExpired();
        self::assertNull($this->releasedAt($hold), 'its 24 hours start when it falls due, not when it was set aside');

        self::mockTime(new DateTimeImmutable('2027-03-07T12:50:00Z'));
        $this->releaseExpired();
        $this->runAt('2027-03-07T12:51:00Z');

        self::assertNotNull($this->releasedAt($hold));
        self::assertSame([], $this->textedCues());
        self::assertSame('stopped_after_24h', self::service(Connection::class)->fetchOne('SELECT not_sent_reason FROM notification_deliveries WHERE type = ?', [CueTextNotice::NAME]));
        self::assertLessThan($held, $this->held(), 'its credits are back');
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aCodeWithNoReportIsChargedOnceOutOfItsHoldWhenItsDayCatchesTheReleaseInEitherOrder(bool $releaseFirst): void
    {
        $this->sendCode($this->tokenFor('Tunde'), '08031234567', 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(1, $this->fallBack());
        $this->spendIncluded();
        $this->setCredits($this->held());

        self::mockTime(new DateTimeImmutable('2027-03-07T11:02:00Z'));

        if ($releaseFirst) {
            $this->releaseExpired();
        }

        self::assertSame(1, self::service(CueCodeCharges::class)->chargeLapsed());

        if (!$releaseFirst) {
            $this->releaseExpired();
        }

        self::assertSame(['sms'], $this->charged());
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM usage_records WHERE late')));
        self::assertGreaterThan(0, Type\int()->coerce(self::service(Connection::class)->fetchOne("SELECT credits_taken FROM usage_records WHERE kind = 'sms'")), 'charged, not passed by as released');
        self::assertSame(0, $this->holds('whatsapp') + $this->holds('sms'));
        self::assertSame(0, $this->held());
        self::assertGreaterThanOrEqual(0, $this->balance(), 'the SMS was charged out of what was set aside for it');
    }

    #[Test]
    public function aCueThatComesToTheOwnerLaterWithNoCreditsLeftIsNamedAsHavingNoText(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->setCredits(0);
        $this->spendIncluded();
        $this->ownedBy('Ceremony', 'Tunde');

        $this->runAt('2027-03-06T12:00:00Z');

        $cues = Type\vec(Type\shape(['title' => Type\string(), 'text' => Type\nullable(Type\string())], true))->coerce($this->texts($token)['cues']);
        self::assertSame([['Welcome', 'held'], ['Ceremony', 'uncovered'], ['First dance', 'held'], ['Toasts', 'held']], Vec\map($cues, static fn (array $cue): array => [$cue['title'], $cue['text']]));
    }

    #[Test]
    public function changeNumberRefusedForCreditsAtSendCodeKeepsTheNumberOnAndItsHolds(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $held = $this->holds('whatsapp');
        $this->setCredits(0);
        $this->spendIncluded();
        self::mockTime(new DateTimeImmutable('2027-03-06T11:05:00Z'));

        $this->sendCode($token, '(650) 253-0000', 'US');

        self::assertSame(409, $this->statusCode(), $this->raw());
        self::assertSame('cannot_move', $this->reason());
        $texts = $this->texts($token);
        self::assertSame("+234\u{00A0}••••\u{00A0}4567", $texts['on']['number'] ?? null);
        self::assertNull($texts['code']);
        self::assertSame(['held', 'held', 'held'], Vec\map($texts['cues'], static fn (array $cue): mixed => $cue['text']));
        self::assertSame($held, $this->holds('whatsapp'));
        self::assertSame([], Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => self::AMERICAN === $sent['to']));
    }

    #[Test]
    public function changeNumberRefusedForCreditsAtTheCodeErasesTheNewNumberAndKeepsTheOneOn(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T11:05:00Z'));
        $this->sendCode($token, '(650) 253-0000', 'US');
        self::assertSame(204, $this->statusCode(), $this->raw());
        $held = $this->holds('whatsapp');
        $this->setCredits(0);
        $this->spendIncluded();

        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo(self::AMERICAN)]);

        self::assertSame(409, $this->statusCode(), $this->raw());
        self::assertSame('cannot_move', $this->reason());
        $texts = $this->texts($token);
        self::assertSame("+234\u{00A0}••••\u{00A0}4567", $texts['on']['number'] ?? null);
        self::assertNull($texts['code']);
        self::assertSame(['held', 'held', 'held'], Vec\map($texts['cues'], static fn (array $cue): mixed => $cue['text']));
        self::assertSame($held, $this->holds('whatsapp'), 'the texts are set aside again on the number kept');
        self::assertSame(1, $this->numbers());
    }

    #[Test]
    #[TestWith(['code'])]
    #[TestWith(['verify'])]
    public function aChangeThatOnlyCreditsLapsingWithTheTextsWouldCoverIsRefusedBeforeAnyIsGivenBack(string $step): void
    {
        $token = $this->tokenFor('Tunde');
        $this->monthEndingAt('2027-03-06 11:04:00');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $texts = Vec\map(['Welcome', 'First dance', 'Toasts'], $this->holdOf(...));
        $this->setCredits($this->held());
        self::mockTime(new DateTimeImmutable('2027-03-06T11:05:00Z'));
        self::assertSame(1, self::service(IncludedCredits::class)->lapseEnded());

        if ('verify' === $step) {
            $this->setCredits(100000);
            $this->sendCode($token, '0803 765 4321', 'NG');
            self::assertSame(204, $this->statusCode(), $this->raw());
        }

        $this->setCredits($this->held() + 4);
        'code' === $step
            ? $this->sendCode($token, '0803 765 4321', 'NG')
            : $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo(self::OTHER_NIGERIAN)]);

        self::assertSame(409, $this->statusCode(), $this->raw());
        self::assertSame('cannot_move', $this->reason());
        self::assertSame(['held', 'held', 'held'], $this->textStates($token));
        self::assertSame($texts, Vec\map(['Welcome', 'First dance', 'Toasts'], $this->holdOf(...)), 'none was given back and set aside again');
    }

    #[Test]
    public function aCodeTheSmsProviderRefusesShowsTheNumberUnreachableAndChargesNothing(): void
    {
        $token = $this->tokenFor('Tunde');
        self::service(AnsweringTextMessageSender::class)->answerWith(new MockResponse('{"code":21211,"message":"Invalid To"}', ['http_code' => 400]));

        $this->sendCode($token, '(650) 253-0000', 'US');

        self::assertSame(204, $this->statusCode(), $this->raw());
        $code = Type\dict(Type\string(), Type\mixed())->coerce($this->texts($token)['code']);
        self::assertSame([true, 'sms'], [$code['unreachable'], $code['channel']]);
        self::assertSame(0, $this->holds('sms'));
        self::assertSame([], $this->charged());
    }

    #[Test]
    public function aFallbackSmsRefusedWhileWhatsAppIsSilentKeepsTheTextsOnWhatsAppOnceItDelivers(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $id = self::service(RecordingWhatsAppSender::class)->sent[0]['id'];
        self::service(AnsweringTextMessageSender::class)->answerWith(new MockResponse('{"code":21408,"message":"Permission to send an SMS has not been enabled for the region"}', ['http_code' => 400]));
        self::mockTime(new DateTimeImmutable('2027-03-06T11:01:00Z'));
        self::assertSame(1, $this->fallBack());

        $code = Type\dict(Type\string(), Type\mixed())->coerce($this->texts($token)['code']);
        self::assertSame([false, 'whatsapp'], [$code['unreachable'], $code['channel']], 'WhatsApp is only silent');

        self::service(CueCodeCharges::class)->whatsAppReported($id, 'delivered');
        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo(self::NIGERIAN)]);
        self::assertSame(204, $this->statusCode(), $this->raw());

        self::assertSame('whatsapp', $this->texts($token)['on']['channel'] ?? null);
        self::assertSame(['whatsapp'], $this->charged());
        self::assertSame([3, 0], [$this->holds('whatsapp'), $this->holds('sms')], 'a text for each of three cues, on WhatsApp');
    }

    #[Test]
    public function aFallbackSmsRefusedAfterWhatsAppFailedShowsTheNumberUnreachableAndChargesNothing(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $id = self::service(RecordingWhatsAppSender::class)->sent[0]['id'];
        self::service(AnsweringTextMessageSender::class)->answerWith(new MockResponse('{"code":21610,"message":"Attempt to send to unsubscribed recipient"}', ['http_code' => 400]));

        $this->whatsAppStatus($id, 'failed');
        $this->runAt('2027-03-06T11:01:00Z');

        $code = Type\dict(Type\string(), Type\mixed())->coerce($this->texts($token)['code']);
        self::assertTrue($code['unreachable']);
        self::assertSame([], $this->charged());
        self::assertSame(0, $this->holds('whatsapp') + $this->holds('sms'));
    }

    #[Test]
    public function aCodeWhoseTextsDoNotFitErasesTheNumberAndKeepsOnlyTheCodesHold(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, '08031234567', 'NG');
        $this->setCredits(0);
        $this->spendIncluded();

        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo(self::NIGERIAN)]);

        self::assertSame(409, $this->statusCode(), $this->raw());
        self::assertSame('no_credits', $this->reason());
        self::assertSame(0, $this->numbers());
        self::assertSame(1, $this->holds('whatsapp'), 'only the code, until its reports charge it');
    }

    #[Test]
    public function deletingTheEventErasesItsNumbersAndGivesBackTheirHolds(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = :now WHERE id = :id', ['now' => '2027-03-06 11:00:00', 'id' => $this->eventId]);
        self::em()->clear();

        $this->runAt('2027-03-06T11:01:00Z');

        self::assertSame(0, $this->numbers());
        self::assertSame(1, $this->holds('whatsapp'), 'only the code, until its reports charge it');
        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function anEditTenMinutesLaterAfterTheTextSendsOneCorrectionOnItsChannel(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([['soirely_cue_later', 'en', ['Ìrè Events', 'Tunde', 'Welcome', '14:10'], $token]], $this->corrections());
        self::assertSame(['sent', 'held', 'held'], Vec\map($this->texts($token)['cues'], static fn (array $cue): mixed => $cue['text']), 'the cue page is unchanged');
    }

    #[Test]
    public function aCueTextAndItsCorrectionLoseThePersonsNameWithinThirtyDaysOfTheirSend(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        $this->runAt('2027-03-06T12:51:00Z');
        $names = static fn (): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(self::service(Connection::class)->fetchAllKeyValue("SELECT type, payload ->> 'name' FROM scheduled_notifications WHERE type LIKE 'run_of_show.cue_%' ORDER BY type"));

        self::mockTime(new DateTimeImmutable('2027-04-03T12:49:00Z'));
        self::service(MemberNoticeEraser::class)->eraseNames();
        self::assertSame(['run_of_show.cue_later' => 'Tunde', 'run_of_show.cue_soon' => 'Tunde'], $names());

        self::mockTime(new DateTimeImmutable('2027-04-03T12:51:00Z'));
        self::service(MemberNoticeEraser::class)->eraseNames();
        self::assertSame(['run_of_show.cue_later' => null, 'run_of_show.cue_soon' => null], $names());
        self::assertSame(2, self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM scheduled_notifications WHERE type LIKE 'run_of_show.cue_%' AND payload ->> 'startsAt' IS NOT NULL"), 'the rest stays');
    }

    #[Test]
    public function aCorrectionWaitingWhenSoirelyStopsTheOrganisationsMessagesIsNotSent(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        self::service(MessagesStopper::class)->stop($this->organisation->getId()->toRfc4122(), 'Adaeze from support', 'Texts its staff never agreed to', true);
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([], $this->corrections());
        self::assertSame(['messages_stopped'], self::service(Connection::class)->fetchFirstColumn('SELECT not_sent_reason FROM notification_deliveries WHERE type = ?', [CueCorrectionNotice::NAME]));
    }

    #[Test]
    public function noCorrectionGoesForAnEditMadeWhileSoirelyStopsTheOrganisationsMessages(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        self::service(MessagesStopper::class)->stop($this->organisation->getId()->toRfc4122(), 'Adaeze from support', 'Texts its staff never agreed to', true);
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([], $this->corrections());
    }

    #[Test]
    public function lengtheningTheItemBeforeTheCueSendsTheCueOneCorrection(): void
    {
        $this->turnOn($this->tokenFor('Bisi'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        self::assertContains('Ceremony', $this->textedCues());

        $this->runAt('2027-03-06T13:21:00Z');
        $this->edit('Welcome', ['lengthMinutes' => 45]);
        $this->runAt('2027-03-06T13:22:00Z');

        self::assertSame([['Bisi', 'Ceremony', '14:45']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][1], $sent[2][2], $sent[2][3]]), 'Ceremony was not edited; Welcome running 45 minutes moved it');
    }

    #[Test]
    public function aMoveThatPutsTheCueLaterAfterTheTextSendsOneCorrection(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        $this->moveToEnd('Welcome');
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([['Welcome', '14:30']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]), 'Welcome now follows Ceremony, which moved up to 14:00');
    }

    #[Test]
    public function aCueGetsOneCorrectionAtMostWhateverChangesAfterIt(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        $this->runAt('2027-03-06T12:51:00Z');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:40']);
        $this->runAt('2027-03-06T12:52:00Z');

        self::assertCount(1, $this->corrections());
    }

    #[Test]
    public function changesThatAddUpToTenMinutesLaterSendOneCorrectionOnTheSecond(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:06']);
        $this->runAt('2027-03-06T12:51:00Z');
        self::assertSame([], $this->corrections(), '6 minutes later so far');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:12']);
        $this->runAt('2027-03-06T12:52:00Z');

        self::assertSame([['Welcome', '14:10']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]), '14:12, rounded down to 5 minutes as the run view shows it');
    }

    #[Test]
    public function aMoveItsUndoAndAnEditOfSixMinutesEachSendNone(): void
    {
        $this->edit('Ceremony', ['lengthMinutes' => 6]);
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        $moved = $this->moveToEnd('Welcome');
        self::assertSame('2027-03-06T14:06', $this->startOf('Welcome'), 'Welcome now follows a 6-minute Ceremony');
        $this->as('POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);
        self::assertSame(200, $this->statusCode(), $this->raw());
        self::assertSame('2027-03-06T14:00', $this->startOf('Welcome'));
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:06']);
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([], $this->corrections(), '+6, -6 for the Undo, +6');
    }

    #[Test]
    public function anOverrunNeverCountsTowardTheTenMinutes(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        self::assertContains('Ceremony', $this->textedCues());

        $this->runAt('2027-03-06T13:39:00Z');
        $this->edit('Welcome', ['lengthMinutes' => 40]);
        $this->runAt('2027-03-06T13:40:00Z');

        self::assertSame([], $this->corrections(), 'Welcome ran 9 minutes over, then the edit moved Ceremony 1 minute later');
    }

    #[Test]
    public function aChangeOfTenMinutesAfterAnOverrunGivesTheExpectedStartOverrunIncluded(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');

        $this->runAt('2027-03-06T13:39:00Z');
        $this->edit('Welcome', ['lengthMinutes' => 49]);
        $this->runAt('2027-03-06T13:40:00Z');

        self::assertSame([['Ceremony', '14:45']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]), 'Ceremony was expected at 14:39 and the edit put it at 14:49, rounded down to 5 minutes');
    }

    #[Test]
    #[TestWith(['2027-03-06T14:09'])]
    #[TestWith(['2027-03-06T14:05'])]
    public function noCorrectionForAChangeUnderTenMinutes(string $startsAt): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');

        $this->edit('Welcome', ['startsAt' => $startsAt]);
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([], $this->corrections());
    }

    #[Test]
    public function noCorrectionForAChangeEarlier(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:20']);
        $this->runAt('2027-03-06T13:10:00Z');
        self::assertContains('Welcome', $this->textedCues());

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:15']);
        $this->runAt('2027-03-06T13:11:00Z');

        self::assertSame([], $this->corrections());
    }

    #[Test]
    public function noCorrectionForAnItemRunningOverNorForAnEditThatLeavesTheCueWhereItWas(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        self::assertContains('Ceremony', $this->textedCues());

        $this->runAt('2027-03-06T13:45:00Z');
        $this->edit('Ceremony', ['note' => 'Rings from the best man']);
        $this->runAt('2027-03-06T13:46:00Z');

        self::assertSame([], $this->corrections(), 'Welcome running 15 minutes over moved Ceremony, not the edit');
    }

    #[Test]
    public function noCorrectionOnceTheCueIsSkipped(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:20']);

        $this->pressed('Welcome', 'skip');
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([], $this->corrections());
        self::assertSame('dropped', $this->correctionOf('Welcome'));
    }

    #[Test]
    public function aCorrectionDueWhileTheOwnersOtherCueRunsGoesWhenItEnds(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:21:00Z'));
        $this->pressed('Toasts', 'start');

        $this->edit('Ceremony', ['startsAt' => '2027-03-06T15:00']);
        $this->runAt('2027-03-06T13:22:00Z');
        self::assertSame([], $this->corrections(), 'Toasts is running');

        self::mockTime(new DateTimeImmutable('2027-03-06T13:25:00Z'));
        $this->pressed('Toasts', 'done');
        $this->runAt('2027-03-06T13:26:00Z');

        self::assertSame([['Ceremony', '15:00']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]));
    }

    #[Test]
    public function aCorrectionDueWhileTheOwnersOtherCueRunsIsDroppedOnceItsOwnCueHasStarted(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:21:00Z'));
        $this->pressed('Toasts', 'start');
        $this->edit('Ceremony', ['startsAt' => '2027-03-06T15:00']);
        $this->runAt('2027-03-06T13:22:00Z');

        self::mockTime(new DateTimeImmutable('2027-03-06T13:24:00Z'));
        $this->pressed('Welcome', 'done');
        $this->pressed('Ceremony', 'start');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:25:00Z'));
        $this->pressed('Toasts', 'done');
        $this->runAt('2027-03-06T13:26:00Z');

        self::assertSame([], $this->corrections());
        self::assertSame('dropped', $this->correctionOf('Ceremony'));
    }

    #[Test]
    public function aCorrectionTheCreditsDoNotCoverIsHeldAndGoesOnceTheyReturn(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $this->setCredits(0);
        $this->spendIncluded();
        $held = $this->holds('whatsapp');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:20']);

        $this->runAt('2027-03-06T12:51:00Z');
        self::assertSame([], $this->corrections());
        self::assertSame(['pending', 'credits'], $this->correctionDelivery());
        self::assertSame($held, $this->holds('whatsapp'), 'nothing is set aside for a correction');

        $this->setCredits(100000);
        $this->runAt('2027-03-06T12:52:00Z');

        self::assertCount(1, $this->corrections());
        self::assertSame('sent', $this->correctionDelivery()[0]);
    }

    #[Test]
    public function aCorrectionStillHeldForCreditsWhenItsCueIsDueIsRecordedTooLate(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        $this->setCredits(0);
        $this->spendIncluded();
        $this->edit('Ceremony', ['startsAt' => '2027-03-06T14:45']);
        $this->runAt('2027-03-06T13:21:00Z');

        self::mockTime(new DateTimeImmutable('2027-03-06T13:44:00Z'));
        $this->pressed('Welcome', 'done');
        $this->pressed('Ceremony', 'start');
        $this->setCredits(100000);
        $this->runAt('2027-03-06T13:46:00Z');

        self::assertSame([], $this->corrections());
        self::assertSame('too_late', $this->correctionDelivery()[0]);
    }

    #[Test]
    public function aCorrectionUndoneWhileTheOwnersOtherCueRunsSendsNoneAndASecondMoveSendsOne(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-06T12:51:00Z'));
        $this->pressed('Toasts', 'start');

        $moved = $this->moveToEnd('Welcome');
        $this->runAt('2027-03-06T12:52:00Z');
        self::assertSame([], $this->corrections(), 'Toasts is running');
        $this->as('POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);
        self::assertSame(200, $this->statusCode(), $this->raw());
        self::mockTime(new DateTimeImmutable('2027-03-06T13:01:00Z'));
        $this->pressed('Toasts', 'done');
        $this->runAt('2027-03-06T13:02:00Z');

        self::assertSame([], $this->corrections(), '+30 for the Move, -30 for its Undo');
        self::assertNull($this->correctionOf('Welcome'), 'not recorded too late: the cue keeps its one correction');

        self::mockTime(new DateTimeImmutable('2027-03-06T13:03:00Z'));
        $this->moveToEnd('Welcome');
        $this->runAt('2027-03-06T13:04:00Z');

        self::assertSame([['Welcome', '14:30']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]));
    }

    #[Test]
    public function aCorrectionHeldForCreditsThenUndoneSendsNoneAndTheCueKeepsItsCorrection(): void
    {
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $this->setCredits(0);
        $this->spendIncluded();
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:20']);
        $this->runAt('2027-03-06T12:51:00Z');
        self::assertSame(['pending', 'credits'], $this->correctionDelivery());

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:00']);
        $this->setCredits(100000);
        $this->runAt('2027-03-06T12:52:00Z');
        $this->runAt('2027-03-06T12:53:00Z');

        self::assertSame([], $this->corrections());
        self::assertSame('cancelled', $this->correctionDelivery()[0], 'not too late');
        self::assertNull($this->correctionOf('Welcome'));

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:15']);
        $this->runAt('2027-03-06T12:54:00Z');

        self::assertSame([['Welcome', '14:15']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]));
    }

    #[Test]
    public function aCorrectionHeldForCreditsGivesTheExpectedStartWhenItGoesOverrunIncluded(): void
    {
        $this->ownedBy('Welcome', 'Bisi');
        $this->ownedBy('Ceremony', 'Tunde');
        $this->turnOn($this->tokenFor('Tunde'), self::NIGERIAN, 'NG');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->runAt('2027-03-06T13:20:00Z');
        $this->setCredits(0);
        $this->spendIncluded();
        $this->edit('Welcome', ['lengthMinutes' => 45]);
        $this->runAt('2027-03-06T13:21:00Z');
        self::assertSame(['pending', 'credits'], $this->correctionDelivery(), 'due at 14:45');

        $this->setCredits(100000);
        $this->runAt('2027-03-06T13:50:00Z');

        self::assertSame([['Ceremony', '14:50']], Vec\map($this->corrections(), static fn (array $sent): array => [$sent[2][2], $sent[2][3]]), 'Welcome has run 5 minutes over its 45');
    }

    #[Test]
    #[TestWith(['stop'])]
    #[TestWith(['replace'])]
    #[TestWith(['finished'])]
    public function noCorrectionOnceTextsHaveStopped(string $how): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:20']);

        match ($how) {
            'stop' => $this->post('/api/cue-links/texts/stop', ['token' => $token]),
            'replace' => $this->as('POST', '/api/events/' . $this->eventId . '/cue-links/replace', ['owner' => 'Tunde']),
            default => self::service(Connection::class)->executeStatement("UPDATE events SET status = 'ended', ended_at = :now WHERE id = :id", ['now' => '2027-03-06 12:50:00', 'id' => $this->eventId]),
        };
        self::em()->clear();
        $this->runAt('2027-03-06T12:51:00Z');

        self::assertSame([], $this->corrections());
    }

    #[Test]
    public function theCorrectionGoesBySmsWithinThreePartsAsTheTextDid(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::AMERICAN, 'US');
        $this->runAt('2027-03-06T12:50:00Z');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        $this->runAt('2027-03-06T12:51:00Z');

        $sent = Vec\values(Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => Str\contains($sent['body'], 'Welcome')));
        self::assertCount(2, $sent, 'the text, then its correction');
        $body = $sent[1]['body'];
        self::assertStringStartsWith('Ìrè Events: Tunde, Welcome is now about 14:10.', $body);
        self::assertStringContainsString('/c/' . $token, $body);
        self::assertLessThanOrEqual(3, SmsSegmentCounter::count($body)->parts);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function theCorrectionGoesInTheLanguageOfTheTextItCorrects(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->sendCode($token, self::NIGERIAN, 'NG', 'fr');
        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo(self::NIGERIAN)]);
        self::assertSame(204, $this->statusCode(), $this->raw());
        $this->runAt('2027-03-06T12:50:00Z');

        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:10']);
        $this->runAt('2027-03-06T12:51:00Z');

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertSame(['soirely_cue_soon_place', 'soirely_cue_later'], Vec\map($templates, static fn (array $sent): string => $sent['message']->name));
        self::assertSame(['fr', 'fr'], Vec\map($templates, static fn (array $sent): string => $sent['message']->language));
    }

    #[Test]
    public function deletingAnAccountEndsTheTextsToItsVerifiedNumbersAndGivesTheirCreditsBack(): void
    {
        $leaving = $this->leaving();
        $this->item(['title' => 'Cake', 'startsAt' => '2027-03-06T14:30', 'lengthMinutes' => 30, 'place' => 'Terrace', 'ownerName' => 'Ada']);
        $whatsApp = $this->tokenFor('Tunde');
        $stranger = $this->tokenFor('Ada');
        $this->turnOn($whatsApp, self::NIGERIAN, 'NG');
        $this->turnOn($stranger, self::BRITISH, 'GB');
        $this->eventId = $this->live();
        $this->item(['title' => 'Speeches', 'startsAt' => '2027-03-06T15:00', 'lengthMinutes' => 30, 'ownerName' => 'Kemi']);
        $sms = $this->tokenFor('Kemi');
        $this->turnOn($sms, self::AMERICAN, 'US');
        self::mockTime(new DateTimeImmutable('2027-03-06T12:50:00Z'));
        self::service(CueTextRun::class)->run();
        self::assertSame([['status' => 'pending', 'address' => self::NIGERIAN]], $this->cueDeliveries(), 'due and queued, not yet sent');
        $stops = $this->stops();
        $theirs = Vec\map(['Welcome', 'First dance', 'Toasts', 'Speeches'], $this->heldFor(...));
        $strangers = $this->heldFor('Cake');

        $this->accept($leaving);

        self::assertSame([null, null], [$this->texts($whatsApp)['on'], $this->texts($sms)['on']]);
        self::assertNotNull($this->texts($stranger)['on']);
        self::assertSame([self::BRITISH], self::service(Connection::class)->fetchFirstColumn('SELECT number FROM cue_text_numbers'));
        self::assertSame([['status' => 'cancelled', 'address' => null]], $this->cueDeliveries());
        self::assertSame([], Vec\filter($theirs, fn (string $hold): bool => null === $this->releasedAt($hold)));
        self::assertNull($this->releasedAt($strangers));
        self::assertSame($stops, $this->stops());

        $this->runAt('2027-03-06T12:51:00Z');
        $this->runAt('2027-03-06T13:20:00Z');
        $this->runAt('2027-03-06T13:50:00Z');
        self::assertSame([self::BRITISH], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
        self::assertSame([], Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): bool => Str\contains($sent['body'], '/c/')));
    }

    #[Test]
    public function removingAnAccountTakesItsNumberAndNameOutOfTheCueTextsAlreadySent(): void
    {
        $leaving = $this->leaving();
        $this->item(['title' => 'Cake', 'startsAt' => '2027-03-06T14:30', 'lengthMinutes' => 30, 'place' => 'Terrace', 'ownerName' => 'Ada']);
        $ended = $this->tokenFor('Tunde');
        $this->turnOn($ended, self::NIGERIAN, 'NG');
        $this->turnOn($this->tokenFor('Ada'), self::BRITISH, 'GB');
        $this->item(['title' => 'Speeches', 'startsAt' => '2027-03-06T14:00', 'lengthMinutes' => 30, 'ownerName' => 'Kemi']);
        $this->turnOn($this->tokenFor('Kemi'), self::AMERICAN, 'US');
        $this->runAt('2027-03-06T12:50:00Z');
        $unreported = Type\string()->coerce(self::service(Connection::class)->fetchOne("SELECT usage_reservation_id FROM notification_deliveries WHERE type = 'run_of_show.cue_soon' AND channel = 'whatsapp'"));
        $this->runAt('2027-03-06T13:20:00Z');
        $this->post('/api/cue-links/texts/stop', ['token' => $ended]);
        self::assertSame(204, $this->statusCode(), $this->raw());
        self::assertSame(['Ada', 'Kemi', 'Tunde'], $this->copiedNames());
        $clocks = $this->copyClocks();

        $this->accept($leaving);
        self::assertSame(['Ada', 'Kemi', 'Tunde'], $this->copiedNames(), 'the copies go at removal');
        self::mockTime(new DateTimeImmutable('2027-03-07T03:00:00Z'));
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());

        self::assertSame(['', '', 'Ada'], $this->copiedNames());
        self::assertSame($clocks, $this->copyClocks());
        self::assertCount(1, $this->cueDeliveries());
        self::assertSame(1, self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM scheduled_notifications WHERE payload ->> 'numberHash' IS NOT NULL"), 'the stranger\'s');
        self::assertNotNull($this->releasedAt($unreported));
        self::assertSame(4, self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM schedule_items WHERE owner_name IN ('Tunde', 'Kemi')"));

        foreach (['cue_text_numbers', 'notification_deliveries', 'scheduled_notifications'] as $table) {
            self::assertSame(0, self::service(Connection::class)->fetchOne(Str\format('SELECT COUNT(*) FROM %s t WHERE t::text LIKE ANY (ARRAY[?, ?])', $table), ['%' . self::NIGERIAN . '%', '%' . self::AMERICAN . '%']), $table);
        }
    }

    /** @return iterable<string, array{RecordedDeletionKind, list<string>, int}> */
    public static function replays(): iterable
    {
        yield 'while removal is pending' => [RecordedDeletionKind::AccountClosing, ['Tunde'], 1];
        yield 'after removal' => [RecordedDeletionKind::Account, [''], 0];
    }

    /** @param list<string> $names */
    #[Test]
    #[DataProvider('replays')]
    public function aBackupTakenBeforeTheDeletionEndsTheTextsAgain(RecordedDeletionKind $kind, array $names, int $deliveries): void
    {
        $leaving = $this->leaving();
        $token = $this->tokenFor('Tunde');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->runAt('2027-03-06T12:50:00Z');
        $waiting = $this->heldFor('First dance');

        self::service(AccountDeletionReplayer::class)->replay(new RecordedDeletion($kind, [$leaving->getId()->toRfc4122()], new DateTimeImmutable('2027-03-06T12:40:00Z'), false, null, null));

        self::assertSame(0, $this->numbers());
        self::assertNotNull($this->releasedAt($waiting));
        self::assertSame($names, $this->copiedNames());
        self::assertCount($deliveries, $this->cueDeliveries());
        $this->runAt('2027-03-06T13:50:00Z');
        self::assertSame(['Welcome'], $this->textedCues());
    }

    /** An account with a Nigerian and an American number it proved, and a British one it only typed. */
    private function leaving(): User
    {
        $user = self::service(UserRegistrar::class)->register('tunde@home.example', 'Tunde Bello', self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::onboard($user, withOrganisation: false);

        foreach ([[self::NIGERIAN, 'NG', true], [self::AMERICAN, 'US', true], [self::BRITISH, 'GB', false]] as [$number, $country, $verified]) {
            $phone = new PhoneNumber($user, $number, false, $country);
            $phone->setVerifiedAt($verified ? new DateTimeImmutable() : null);
            $user->addPhoneNumber($phone);
            self::em()->persist($phone);
        }

        self::em()->flush();

        return $user;
    }

    private function accept(User $user): void
    {
        $ask = function (string $path, array $body) use ($user): void {
            $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
            $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who)], content: Json\encode($body));
        };
        $ask('/api/account/deletion/proof', ['password' => self::PASSWORD]);
        self::assertSame(200, $this->statusCode(), $this->raw());
        $ask('/api/account/deletion', ['proof' => $this->last()['proof'] ?? null]);
        self::assertSame(202, $this->statusCode(), $this->raw());
    }

    private function heldFor(string $title): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT COALESCE(t.hold, d.usage_reservation_id) FROM cue_texts t LEFT JOIN notification_deliveries d ON d.source_id = t.id::text WHERE t.item_id = ?', [$this->items[$title]]));
    }

    /** @return list<array<string, mixed>> */
    private function cueDeliveries(): array
    {
        return self::service(Connection::class)->fetchAllAssociative("SELECT status, address FROM notification_deliveries WHERE type = 'run_of_show.cue_soon' ORDER BY id");
    }

    /** @return list<mixed> */
    private function copiedNames(): array
    {
        return self::service(Connection::class)->fetchFirstColumn("SELECT payload ->> 'name' FROM scheduled_notifications WHERE type = 'run_of_show.cue_soon' ORDER BY payload ->> 'name' COLLATE \"C\"");
    }

    /** @return list<mixed> what each copy's 28 days are counted from */
    private function copyClocks(): array
    {
        return self::service(Connection::class)->fetchAllAssociative("SELECT id, status, finished_at FROM scheduled_notifications WHERE type = 'run_of_show.cue_soon' ORDER BY id");
    }

    /** @return list<mixed> */
    private function stops(): array
    {
        return self::service(Connection::class)->fetchFirstColumn('SELECT address_hash FROM guest_suppressions UNION ALL SELECT address_hash FROM text_stops ORDER BY 1');
    }

    private function turnOn(#[SensitiveParameter] string $token, string $number, string $country): void
    {
        $this->sendCode($token, $number, $country);
        self::assertSame(204, $this->statusCode(), $this->raw());
        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo($number)]);
        self::assertSame(204, $this->statusCode(), $this->raw());
    }

    /** @return ?string the code sent before the refusal, where the step has one */
    private function refusedAt(string $step, #[SensitiveParameter] string $token, string $number, string $country): ?string
    {
        $code = null;

        if ('code' !== $step) {
            $this->sendCode($token, $number, $country);
            self::assertSame(204, $this->statusCode(), $this->raw());
            $code = $this->codeTo($number);
            self::service(Connection::class)->executeStatement("UPDATE verification_challenges SET created_at = created_at - INTERVAL '10 minutes' WHERE revoked_at IS NULL");
            self::em()->clear();
        }

        $this->setCredits(0);
        $this->spendIncluded();

        match ($step) {
            'code' => $this->sendCode($token, $number, $country),
            'resend' => $this->post('/api/cue-links/texts/code/resend', ['token' => $token]),
            default => $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $code]),
        };

        return $code;
    }

    /** @return array{int, int} */
    private function sentSoFar(): array
    {
        return [
            Iter\count(self::service(RecordingWhatsAppSender::class)->sent) + Iter\count(self::service(RecordingWhatsAppSender::class)->templates),
            Iter\count(self::service(RecordingTextMessageSender::class)->sent),
        ];
    }

    private function sendCode(#[SensitiveParameter] string $token, string $number, string $country, string $locale = 'en'): void
    {
        $this->post('/api/cue-links/texts/code', ['token' => $token, 'number' => $number, 'countryCode' => $country, 'locale' => $locale]);
    }

    /** @param array<string, mixed> $changes over the item as it now stands, its start as the event's local time */
    private function edit(string $title, array $changes): void
    {
        $item = Iter\search($this->scheduleItems(), static fn (array $one): bool => $title === $one['title']) ?? self::fail('no item ' . $title);
        $body = [
            'title' => $item['title'],
            'startsAt' => Str\slice(Type\string()->coerce($item['startsAt']), 0, 16),
            'lengthMinutes' => $item['lengthMinutes'],
            'place' => $item['place'],
            'ownerName' => $item['ownerName'],
            'note' => $item['note'],
        ];
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request('PUT', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items[$title], server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_IF_MATCH' => '"' . Type\int()->coerce($item['version']) . '"',
        ], content: Json\encode([...$body, ...$changes]));
        self::assertSame(200, $this->statusCode(), $this->raw());
    }

    /** @return array<array-key, mixed> the answer, with its `undo` */
    private function moveToEnd(string $title): array
    {
        $items = $this->scheduleItems();
        $place = (Iter\search($items, static fn (array $one): bool => $title === $one['title']) ?? self::fail('no item ' . $title))['place'];
        $seen = Vec\map(
            Vec\filter($items, static fn (array $one): bool => $place === $one['place']),
            static fn (array $one): array => ['id' => Type\string()->coerce($one['id']), 'version' => Type\int()->coerce($one['version'])],
        );
        $moved = $this->as('POST', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items[$title] . '/moves', ['to' => 'end', 'after' => null, 'seen' => $seen]);
        self::assertSame(200, $this->statusCode(), $this->raw());

        return $moved;
    }

    private function startOf(string $title): string
    {
        $item = Iter\search($this->scheduleItems(), static fn (array $one): bool => $title === $one['title']) ?? self::fail('no item ' . $title);

        return Str\slice(Type\string()->coerce($item['startsAt']), 0, 16);
    }

    /** @return list<array<string, mixed>> */
    private function scheduleItems(): array
    {
        $answer = $this->as('GET', '/api/events/' . $this->eventId . '/schedule');

        return Type\shape(['items' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($answer['schedule'] ?? null)['items'];
    }

    /** @return list<array{0: string, 1: string, 2: list<mixed>, 3: ?string}> each WhatsApp correction's template, language, body and button, in the order sent */
    private function corrections(): array
    {
        return Vec\map(
            Vec\values(Vec\filter(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): bool => 'soirely_cue_later' === $sent['message']->name)),
            static fn (array $sent): array => [$sent['message']->name, $sent['message']->language, $sent['message']->body, $sent['message']->button],
        );
    }

    private function correctionOf(string $title): mixed
    {
        return self::service(Connection::class)->fetchOne('SELECT correction FROM cue_texts WHERE item_id = ?', [$this->items[$title]]);
    }

    /** @return array{0: mixed, 1: mixed} the correction's delivery status, and what it is held for */
    private function correctionDelivery(): array
    {
        $row = self::service(Connection::class)->fetchNumeric("SELECT status, held FROM notification_deliveries WHERE type = 'run_of_show.cue_later'") ?: self::fail('no correction was queued');

        return [$row[0] ?? null, $row[1] ?? null];
    }

    private function ownedBy(string $title, string $owner): void
    {
        self::service(Connection::class)->executeStatement('UPDATE schedule_items SET owner_name = :owner WHERE id = :id', ['owner' => $owner, 'id' => $this->items[$title]]);
        self::em()->clear();
    }

    /** @return list<string> the cues each WhatsApp text named, in the order sent */
    private function textedCues(): array
    {
        return Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => Type\string()->coerce($sent['message']->body[2] ?? ''));
    }

    #[Test]
    public function textsWhoseCreditsARefundTookWaitForCreditsAndGoOnceOthersArrive(): void
    {
        $token = $this->refundedAfterTurningOn();

        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame(['pending', 'credits', null], $this->cueDelivery());
        self::assertSame(['waiting', 'waiting', 'waiting'], $this->textStates($token));

        $this->pack('txn_2');
        $this->runAt('2027-03-06T12:52:00Z');

        self::assertSame(['Welcome'], $this->textedCues());
        self::assertSame('sent', $this->cueDelivery()[0]);
        self::assertSame(['sent', 'held', 'held'], $this->textStates($token));
        self::assertSame(4, $this->holds('whatsapp'), 'the code and the three texts');
    }

    #[Test]
    public function aWaitingCueTextIsOnMessagesByItsOwnerAndCueAndNotInTheGuestRepliesEmailsCount(): void
    {
        $this->refundedAfterTurningOn();
        $waiting = fn (): array => Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', '/api/events/' . $this->eventId . '/messages/waiting')['held'] ?? null);
        self::assertSame([], $waiting(), 'not due yet');
        $hub = self::service(RecordingHub::class);
        $hub->published = [];

        $this->runAt('2027-03-06T12:50:00Z');

        $rows = $waiting();
        self::assertStringNotContainsString('4567', $this->raw());
        self::assertSame([['guestId' => null, 'guestName' => 'Tunde', 'channel' => 'whatsapp', 'messageId' => null, 'automatic' => null, 'cue' => 'Welcome']], Vec\map($rows, static fn (array $row): array => Dict\filter_keys($row, static fn (string $key): bool => 'id' !== $key)));
        self::assertNotNull($hub->lastOn(RealtimeTopic::EventMessages->for($this->eventId)));
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        self::assertSame(1, self::service(GuestMessageCounts::class)->of($event)['heldForCredits']);
        self::assertSame(0, self::service(WaitingForCredits::class)->toGuestsOn($event));

        $hub->published = [];
        $this->pack('txn_2');
        $this->runAt('2027-03-06T12:52:00Z');

        self::assertSame([], $waiting());
        self::assertNotNull($hub->lastOn(RealtimeTopic::EventMessages->for($this->eventId)));
    }

    #[Test]
    #[TestWith([CreditPackAdjustmentAction::Refund])]
    #[TestWith([CreditPackAdjustmentAction::Chargeback])]
    public function aTextWhoseCreditsReturnBeforeItIsDueIsSetAsideAgainAndGoesAtItsUsualTime(CreditPackAdjustmentAction $action): void
    {
        $token = $this->refundedAfterTurningOn($action);
        self::assertSame(['waiting', 'waiting', 'waiting'], $this->textStates($token));
        self::assertNotNull($this->texts($token)['on']);
        self::assertStringNotContainsString('8031234567', $this->raw());

        $this->runAt('2027-03-06T12:00:00Z');
        self::assertSame(['waiting', 'waiting', 'waiting'], $this->textStates($token));

        $this->pack('txn_2');
        $this->runAt('2027-03-06T12:01:00Z');
        self::assertSame(['held', 'held', 'held'], $this->textStates($token));
        self::assertSame([], $this->textedCues());

        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame(['Welcome'], $this->textedCues());
        self::assertSame(['sent', 'held', 'held'], $this->textStates($token));
    }

    #[Test]
    public function creditsForOneTextGoToTheSoonestCue(): void
    {
        $token = $this->refundedAfterTurningOn();
        $this->setCredits($this->balance() + Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT MAX(credits_per_unit) FROM usage_reservations WHERE unfunded_at IS NOT NULL')));

        $this->runAt('2027-03-06T12:00:00Z');

        self::assertSame(['held', 'waiting', 'waiting'], $this->textStates($token));
        self::assertSame(['Welcome', 'First dance', 'Toasts'], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->texts($token)['cues']), static fn (array $cue): mixed => $cue['title']));
    }

    #[Test]
    public function aTextWaitingWhileItsCueMovesLaterGivesTheNewStartWithNoCorrection(): void
    {
        $token = $this->refundedAfterTurningOn();
        $this->runAt('2027-03-06T12:50:00Z');
        $this->edit('Welcome', ['startsAt' => '2027-03-06T14:20']);
        $this->runAt('2027-03-06T12:51:00Z');
        $this->runAt('2027-03-06T13:04:00Z');
        self::assertSame(['pending', 'credits', null], $this->cueDelivery(), 'the event has started, its cue has not');

        $this->pack('txn_2');
        $this->runAt('2027-03-06T13:05:00Z');
        $this->runAt('2027-03-06T13:06:00Z');

        $sent = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertSame([['Welcome', '14:20']], Vec\map($sent, static fn (array $one): array => [$one['message']->body[2], $one['message']->body[4]]));
        self::assertSame([], $this->corrections());
        self::assertSame(['sent', 'held', 'held'], $this->textStates($token));
    }

    #[Test]
    #[TestWith(['start', true])]
    #[TestWith(['start', false])]
    #[TestWith(['skip', true])]
    #[TestWith(['skip', false])]
    #[TestWith(['reassign', true])]
    #[TestWith(['reassign', false])]
    public function aTextWaitingWhenItsCueStartsOrIsCalledOffIsTooLateWhateverTheCredits(string $what, bool $minuteRunFirst): void
    {
        $token = $this->refundedAfterTurningOn();
        $this->runAt('2027-03-06T12:50:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-06T12:54:00Z'));
        'reassign' === $what ? $this->edit('Welcome', ['ownerName' => 'Bisi']) : $this->pressed('Welcome', $what);
        $this->pack('txn_2');

        if ($minuteRunFirst) {
            $this->runAt('2027-03-06T12:55:00Z');
        }

        self::mockTime(new DateTimeImmutable('2027-03-06T12:55:00Z'));
        $this->deliverDue();

        self::assertSame([], $this->textedCues());
        self::assertSame(['too_late', 'waited_for_credits'], [$this->cueDelivery()[0], $this->cueDelivery()[2]]);
        $this->runAt('2027-03-06T12:56:00Z');
        self::assertSame(['held', 'held'], $this->textStates($token), 'the two cues still to start');
    }

    #[Test]
    public function aTextLeftTooLateWhileItsCueWasAnothersIsNotWaitingOnceTheCueComesBack(): void
    {
        $token = $this->refundedAfterTurningOn();
        $this->runAt('2027-03-06T12:50:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-06T12:51:00Z'));
        $this->edit('Welcome', ['ownerName' => 'Bisi']);
        $this->runAt('2027-03-06T12:52:00Z');
        self::assertSame('too_late', $this->cueDelivery()[0]);

        self::mockTime(new DateTimeImmutable('2027-03-06T12:53:00Z'));
        $this->edit('Welcome', ['ownerName' => 'Tunde']);
        self::assertSame(['none', 'waiting', 'waiting'], $this->textStates($token));

        $this->pack('txn_2');
        $this->runAt('2027-03-06T12:54:00Z');
        self::assertSame(['none', 'held', 'held'], $this->textStates($token));
        self::assertSame([], $this->textedCues());
        self::assertSame([], $this->corrections());
    }

    #[Test]
    public function changeNumberRefusedWhileTextsWaitForCreditsLeavesThemWaiting(): void
    {
        $token = $this->refundedAfterTurningOn();

        $this->sendCode($token, '0803 765 4321', 'NG');
        self::assertSame('cannot_move', $this->reason());
        self::assertSame(['waiting', 'waiting', 'waiting'], $this->textStates($token));
        $this->pack('txn_2');
        $this->turnOn($token, self::OTHER_NIGERIAN, 'NG');
        self::assertSame(['held', 'held', 'held'], $this->textStates($token));
    }

    #[Test]
    public function aTextWaitingForCreditsWhileItsCueRunsLateGoesOnceTheyArriveBeforeItStarts(): void
    {
        $token = $this->refundedAfterTurningOn();
        $minute = function (string $minute): void {
            self::mockTime(new DateTimeImmutable('2027-03-06T' . $minute . ':00Z'));
            self::service(CueTextRun::class)->run();
            self::mockTime(new DateTimeImmutable('2027-03-06T' . $minute . ':10Z'));
            $this->deliverDue();
        };

        foreach (['12:50', '13:00', '13:05'] as $late) {
            $minute($late);
            self::assertSame(['pending', 'credits', null], $this->cueDelivery(), 'nobody has started its cue');
        }

        $this->pack('txn_2');
        $minute('13:06');
        $this->pressed('Welcome', 'start');
        $minute('13:07');

        $sent = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertSame([['Welcome', '14:05']], Vec\map($sent, static fn (array $one): array => [$one['message']->body[2], $one['message']->body[4]]));
        self::assertSame('sent', $this->cueDelivery()[0]);
        self::assertSame(['held', 'held'], $this->textStates($token));
    }

    #[Test]
    public function aTextWhoseCreditsGoJustBeforeItsHandOffWaitsForOthers(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->setCredits(0);
        $this->pack('txn_1');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->spendIncluded();
        $this->takeBackPackBeforeTheNextHandOff('txn_1');

        $this->runAt('2027-03-06T12:50:00Z');
        self::assertSame([], $this->textedCues());
        self::assertSame(['pending', 'credits', null], $this->cueDelivery());

        $this->pack('txn_2');
        $this->runAt('2027-03-06T12:52:00Z');
        self::assertSame(['Welcome'], $this->textedCues());
    }

    /** Three texts set aside on one pack, and the code that turned them on already on its way. */
    private function refundedAfterTurningOn(CreditPackAdjustmentAction $action = CreditPackAdjustmentAction::Refund): string
    {
        $token = $this->tokenFor('Tunde');
        $this->setCredits(0);
        $this->pack('txn_1');
        $this->turnOn($token, self::NIGERIAN, 'NG');
        $this->spendIncluded();
        self::assertSame(4, $this->holds('whatsapp'));

        $this->takeBackPack('txn_1', $action);

        self::assertSame(1, $this->holds('whatsapp'), 'only the code keeps its hold');
        self::assertSame($this->held(), $this->balance());

        return $token;
    }

    /** @return list<mixed> */
    private function textStates(#[SensitiveParameter] string $token): array
    {
        return Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->texts($token)['cues']), static fn (array $cue): mixed => $cue['text']);
    }

    /** @return array{0: string, 1: ?string, 2: ?string} status, what holds it, and why it was not sent */
    private function cueDelivery(): array
    {
        return Type\shape([0 => Type\string(), 1 => Type\nullable(Type\string()), 2 => Type\nullable(Type\string())])->coerce(self::service(Connection::class)->fetchNumeric('SELECT status, held, not_sent_reason FROM notification_deliveries WHERE type = ?', [CueTextNotice::NAME]));
    }

    /** @return list<list<mixed>> each reservation's kind and credits, in the order held */
    private function reservedFor(string $country): array
    {
        return self::service(Connection::class)->fetchAllNumeric('SELECT kind, credits_per_unit FROM usage_reservations WHERE country = ? ORDER BY id', [$country]);
    }

    private function holdOf(string $title): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT hold FROM cue_texts WHERE item_id = ?', [$this->items[$title]]));
    }

    /** @param non-empty-list<string> $path */
    private function publishUnitCosts(array $path, int $credits): void
    {
        $terms = (self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::UnitCosts, '2026-10-19') ?? self::fail('The first version is missing.'))->getTerms();
        $cell = &$terms;

        foreach ($path as $key) {
            if (!\is_array($cell)) {
                self::fail('The unit costs have no ' . Str\join($path, '.'));
            }

            $cell = &$cell[$key];
        }

        $cell = $credits;
        unset($cell);

        self::service(CatalogueKeeper::class)->publish(CataloguePart::UnitCosts, '2027-03-06', $terms, 'Twilio repriced', 'Ada at Soirely');
    }

    private function fallBack(): int
    {
        self::service(Connection::class)->executeStatement("UPDATE verification_challenges SET created_at = NOW() - INTERVAL '31 seconds' WHERE revoked_at IS NULL");

        return self::service(PhoneCodeDispatch::class)->fallBackAllDue();
    }

    private function runAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::service(CueTextRun::class)->run();
        $this->deliverDue();
    }

    private function deliverDue(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    /** @return array<string, mixed> */
    private function texts(#[SensitiveParameter] string $token): array
    {
        $page = $this->post('/api/cue-links/page', ['token' => $token]);
        self::assertSame(200, $this->statusCode(), $this->raw());

        return Type\dict(Type\string(), Type\mixed())->coerce($page['texts'] ?? null);
    }

    private function numbers(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM cue_text_numbers'));
    }

    private function holds(string $kind): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT COUNT(*) FROM usage_reservations WHERE organisation_id = ? AND kind = ? AND released_at IS NULL AND (included_held > 0 OR credit_units_held > 0)',
            [$this->organisation->getId()->toRfc4122(), $kind],
        ));
    }

    /** @return list<string> */
    private function charged(): array
    {
        return Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn(
            "SELECT kind FROM usage_records WHERE organisation_id = ? AND kind IN ('sms', 'whatsapp') ORDER BY occurred_at, id",
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function smsSid(): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT sms_sid FROM cue_text_codes WHERE sms_sid IS NOT NULL'));
    }

    private function credits(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance - credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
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

    /** A month of 8 included credits, what the code and its three texts set aside. */
    private function monthEndingAt(string $end): void
    {
        self::service(Connection::class)->executeStatement(
            "INSERT INTO included_credit_grants (id, billing_account_id, organisation_id, period_start, period_end, amount, used)
             SELECT gen_random_uuid(), billing_account_id, organisation_id, '2027-02-06 11:04:00', ?, 8, 0 FROM subscriptions WHERE organisation_id = ?",
            [$end, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function held(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function releasedAt(string $hold): mixed
    {
        return self::service(Connection::class)->fetchOne('SELECT released_at FROM usage_reservations WHERE id = ?', [$hold]);
    }

    private function releaseExpired(): void
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:usage:release-expired'));
        self::assertSame(0, $tester->execute([]));
    }

    private function spendIncluded(): void
    {
        self::service(Connection::class)->executeStatement(
            'UPDATE usage_totals SET included_used = 100000 WHERE organisation_id = ?',
            [$this->organisation->getId()->toRfc4122()],
        );
    }

    private function whatsAppStatus(string $id, string $status): void
    {
        $body = Json\encode(['object' => 'whatsapp_business_account', 'entry' => [['id' => '1', 'changes' => [['field' => 'messages', 'value' => ['messaging_product' => 'whatsapp', 'statuses' => [['id' => $id, 'status' => $status]]]]]]]]);
        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, 'development-app-secret'),
        ], content: $body);
    }

    private function pressed(string $title, string $kind): void
    {
        $this->as('POST', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items[$title] . '/presses', ['kind' => $kind], $kind . '-' . $title);
        self::assertSame(200, $this->statusCode(), $this->raw());
    }

    /** @param array<string, mixed> $body */
    private function item(array $body): void
    {
        $answer = $this->as('POST', '/api/events/' . $this->eventId . '/schedule/items', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        $this->items[Type\string()->coerce($body['title'])] = Type\string()->coerce($answer['itemId'] ?? null);
    }

    private function tokenFor(string $owner): string
    {
        $answer = $this->as('GET', '/api/events/' . $this->eventId . '/cue-links');

        foreach (Type\vec(Type\shape(['owner' => Type\string(), 'token' => Type\string()], true))->coerce($answer['links'] ?? null) as $link) {
            if ($owner === $link['owner']) {
                return $link['token'];
            }
        }

        self::fail('no link for ' . $owner);
    }

    private function live(): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => 'Owambe', 'type' => 'wedding', 'startsAt' => '2027-03-06T14:00', 'endsAt' => '2027-03-07T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), $this->raw());

        return $id;
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function post(string $path, array $body): array
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));

        return $this->last();
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]), content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = $this->raw();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function raw(): string
    {
        return (string) $this->client->getResponse()->getContent();
    }

    private function reason(): string
    {
        return Type\string()->coerce($this->last()['reason'] ?? '');
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
