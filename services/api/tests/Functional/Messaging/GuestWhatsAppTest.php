<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-110578: New message tells guests by WhatsApp, only those who agreed, in the approved notice, held when credits run out. */
final class GuestWhatsAppTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string AUSTRALIAN = '+61412345678';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    #[Test]
    public function theCheckCountsEachGuestOnceAsNoMobileStoppedOrNotAgreed(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->add('Kemi Bello', null);
        $this->add('Tunde Bello', null);
        $this->stopped($this->agreed($this->add('Oliver Grant', '+447700900123')));
        $this->add('Emeka Nwosu', '+2348031234567');

        $check = $this->check(['email', 'whatsapp']);

        self::assertSame(5, $check['people'], Json\encode($check));
        self::assertSame(1, $check['toldByWhatsApp']);
        self::assertSame(
            [['Emeka Nwosu', 'no_whatsapp_consent'], ['Kemi Bello', 'no_address'], ['Oliver Grant', 'opted_out'], ['Tunde Bello', 'no_address']],
            Vec\sort(Vec\map(self::rows($check['cantBeToldByWhatsApp']), static fn (array $row): array => [$row['name'], $row['reason']])),
        );
    }

    /** sc-126757: the app asks once for both paid channels and shows each ticked one's line from that answer, so neither line may depend on the other tick. */
    #[Test]
    public function eachPaidChannelsReachIsTheSameTickedAloneOrWithTheOther(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->add('Kemi Bello', null);
        $this->stopped($this->agreed($this->add('Oliver Grant', '+447700900123')));
        $this->add('Emeka Nwosu', '+2348031234567');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348031234568', GuestSuppressionReason::OptedOut);
        $this->add('Ngozi Eze', '+2348031234568');

        $both = $this->check(['sms', 'whatsapp']);
        $sms = $this->check(['sms']);
        $whatsApp = $this->check(['whatsapp']);

        self::assertSame(
            [$sms['people'], $sms['toldByTexts'] + $sms['insteadOfTexts'], self::reasons($sms['cantBeToldByTexts'])],
            [$both['people'], $both['toldByTexts'] + $both['insteadOfTexts'], self::reasons($both['cantBeToldByTexts'])],
            Json\encode([$sms, $both]),
        );
        self::assertSame(
            [$whatsApp['people'], $whatsApp['toldByWhatsApp'], self::reasons($whatsApp['cantBeToldByWhatsApp'])],
            [$both['people'], $both['toldByWhatsApp'], self::reasons($both['cantBeToldByWhatsApp'])],
            Json\encode([$whatsApp, $both]),
        );
        self::assertSame([5, 3, 1], [$both['people'], $both['toldByTexts'] + $both['insteadOfTexts'], $both['toldByWhatsApp']], Json\encode($both));
    }

    #[Test]
    public function aChannelListWithWhatsAppAloneTellsNobodyElse(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));

        $sent = $this->send(['whatsapp']);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame(['whatsapp' => 1], $sent['queued']);
    }

    #[Test]
    public function theNoticeGoesAsTheApprovedTemplateWithTheHostsTextNever(): void
    {
        $ana = $this->agreed($this->add('Ana García', '+34612345678'));
        $this->rename("Amara\n\tand    Tobi's\n\nwedding");

        $sent = $this->send(['whatsapp'], 'A secret only the page should hold.');
        $this->work();

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates, Json\encode($sent));
        self::assertSame('+34612345678', $templates[0]['to']);
        self::assertSame('soirely_host_message', $templates[0]['message']->name);
        self::assertSame(['Funmi Adeyemi', "Amara and Tobi's wedding"], $templates[0]['message']->body);
        self::assertSame($this->guest($ana)->getLinkToken(), $templates[0]['message']->button);
        self::assertStringNotContainsString('secret', Json\encode($templates[0]['message']->body));
    }

    #[Test]
    public function aGuestWhoStoppedAfterTheSendIsNotSentAndShowsWhy(): void
    {
        $ana = $this->agreed($this->add('Ana García', '+34612345678'));
        $id = $this->send(['whatsapp'])['id'];
        $this->stopped($ana);

        $this->work();

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([['Ana García', 'whatsapp', 'not_sent', 'opted_out']], $this->states($id));
    }

    #[Test]
    public function aGuestWhoNeverAgreedIsRecordedNotSentWithNoConsent(): void
    {
        $this->add('Emeka Nwosu', '+2348031234567');

        $id = $this->send(['whatsapp'])['id'];
        $this->work();

        self::assertSame([['Emeka Nwosu', 'whatsapp', 'not_sent', 'no_whatsapp_consent']], $this->states($id));
    }

    /** @return iterable<string, array{string}> */
    public static function stops(): iterable
    {
        yield 'English' => ['STOP'];
        yield 'lower case with a full stop' => ['stop.'];
        yield 'Spanish' => ['BAJA'];
        yield 'French' => ['ARRÊT'];
        yield 'Portuguese' => ['PARAR'];
    }

    #[Test]
    #[DataProvider('stops')]
    public function stopSentToSoirelysNumberEndsItForTheOrganisation(string $word): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));

        $this->webhook(['messages' => [['from' => '34612345678', 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => $word]]]]);
        self::assertSame(200, $this->statusCode());

        self::assertSame([['Ana García', 'opted_out']], Vec\map(self::rows($this->check(['whatsapp'])['cantBeToldByWhatsApp']), static fn (array $row): array => [$row['name'], $row['reason']]));
    }

    #[Test]
    public function anyOtherWordLeavesTheAgreementInForce(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));

        $this->webhook(['messages' => [['from' => '34612345678', 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => 'Please stop by at seven']]]]);

        self::assertSame(1, $this->check(['whatsapp'])['toldByWhatsApp']);
    }

    #[Test]
    public function eachReceiptMovesTheLineAndAFailedOneCostsNothing(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->agreed($this->add('Oliver Grant', '+447700900123'));
        $id = $this->send(['whatsapp'])['id'];
        $this->work();
        [$ana, $oliver] = $this->messageIds();

        self::assertSame([['Ana García', 'whatsapp', 'sent', null], ['Oliver Grant', 'whatsapp', 'sent', null]], $this->states($id));

        $this->report($ana, 'sent', 'utility');
        $this->report($ana, 'delivered', 'utility');
        $this->report($oliver, 'failed', null, 131026);
        self::assertSame([['Ana García', 'whatsapp', 'delivered', null], ['Oliver Grant', 'whatsapp', 'bounced', null]], $this->states($id));

        self::mockTime(new DateTimeImmutable('2026-11-21T13:40:00+00:00'));
        $this->report($ana, 'read', 'utility');
        $this->report($ana, 'delivered', 'utility');
        $read = self::rows($this->deliveries($id))[0];
        self::assertSame(['read', '2026-11-21T13:40:00+00:00'], [$read['state'], $read['at']]);

        self::assertSame(100000 - 4, $this->credits());
        self::assertSame([['whatsapp', 'utility', 4]], $this->charged());
        self::assertSame(['guests'], self::service(Connection::class)->fetchFirstColumn("SELECT line FROM usage_records WHERE kind = 'whatsapp'"), 'under Messages to guests in Usage this period (sc-134121)');
    }

    /** A dearer category than the hold is absorbed, never charged above it (sc-3929, 26 Oct). */
    #[Test]
    public function aDeliveryIsSettledAtTheCategoryMetaBilledAndNeverAboveItsHold(): void
    {
        $this->agreed($this->add('Emeka Nwosu', '+2348031234567'));
        $this->setCredits(10);
        $this->send(['whatsapp']);
        $this->work();

        self::assertSame(8, $this->credits());
        self::assertSame([], $this->charged());

        $this->report($this->messageIds()[0], 'sent', 'marketing');

        self::assertSame([['whatsapp', 'marketing', 2]], $this->charged());
        self::assertSame(8, $this->credits());
    }

    #[Test]
    public function theCheckSumsEachReachedNumbersRateForItsCountry(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->agreed($this->add('Oliver Grant', '+447700900123'));
        $this->agreed($this->add('Emeka Nwosu', '+2348031234567'));
        $this->agreed($this->add('Bruna Silva', '+5511987654321'));
        $this->add('Kemi Bello', '+2348037654321');
        $this->setCredits(1000);

        $check = $this->check(['email', 'whatsapp']);

        self::assertSame(['used' => 4 + 5 + 2 + 2, 'after' => 1000 - 13], $check['credits'], Json\encode($check));
        self::assertSame(0, $check['whatsAppHeld']);
    }

    #[Test]
    public function aNoticeDueAt21InTheGuestsTimeWaitsUntilNine(): void
    {
        $this->agreed($this->add('Oliver Grant', '+447700900123'));
        self::mockTime(new DateTimeImmutable('2026-11-21T21:00:00+00:00'));

        self::assertSame(1, $this->check(['whatsapp'])['whatsAppWaiting']);
        $this->send(['whatsapp']);
        $this->work();
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);

        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function theCheckCountsEachPersonWaitingOnceWhicheverChannelWaits(): void
    {
        $this->agreed($this->add('Oliver Grant', '+447700900123'));
        $this->add('Emeka Nwosu', '+2348031234567');
        self::mockTime(new DateTimeImmutable('2026-11-21T21:00:00+00:00'));

        $check = $this->check(['sms', 'whatsapp']);

        self::assertSame([1, 1, 2], [$check['textsWaiting'], $check['whatsAppWaiting'], $check['peopleWaiting']], Json\encode($check));
    }

    #[Test]
    public function messagesTheCreditsDoNotCoverAreHeldAndGoInOrderOnceTheyReturn(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->agreed($this->add('Bruna Silva', '+5511987654321'));
        $this->agreed($this->add('Oliver Grant', '+447700900123'));
        $this->setCredits(4);

        self::assertSame(2, $this->check(['whatsapp'])['whatsAppHeld']);
        $id = $this->send(['email', 'whatsapp'])['id'];
        $this->work();

        self::assertSame(['+34612345678'], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
        self::assertSame([null, 'credits', 'credits'], Vec\map(Vec\filter(self::rows($this->deliveries($id)), static fn (array $row): bool => 'whatsapp' === $row['channel']), static fn (array $row): mixed => $row['held']));

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:30+00:00'));
        $this->work();

        self::assertSame(['+34612345678', '+5511987654321', '+447700900123'], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
    }

    #[Test]
    public function aHeldNoticeIsTooLateAfter48Hours(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->setCredits(0);
        $id = $this->send(['whatsapp'])['id'];
        $this->work();

        self::mockTime(new DateTimeImmutable('2026-11-23T13:25:00+00:00'));
        $this->work();

        self::assertSame([['Ana García', 'whatsapp', 'not_sent', 'too_late']], $this->states($id));
    }

    #[Test]
    public function thePreviewShowsTheApprovedNoticeNeverTheHostsText(): void
    {
        $ana = $this->add('Ana García', '+34612345678');
        $kemi = $this->add('Kemi Bello', null);

        $notices = self::rows($this->as('GET', '/api/events/' . $this->eventId . '/messages/preview/' . $ana)['notices'] ?? null);
        $whatsApp = Vec\values(Vec\filter($notices, static fn (array $notice): bool => 'whatsapp' === $notice['channel']));

        self::assertCount(1, $whatsApp);
        self::assertSame("Funmi Adeyemi sent you a message about Amara & Tobi's wedding. It is on your page.", $whatsApp[0]['text']);
        self::assertSame('Read it on your page', $whatsApp[0]['button']);
        self::assertSame(['email'], Vec\map(self::rows($this->as('GET', '/api/events/' . $this->eventId . '/messages/preview/' . $kemi)['notices'] ?? null), static fn (array $notice): mixed => $notice['channel']));
    }

    /** sc-114844: a person the check counted on WhatsApp is not texted instead once WhatsApp is left out. */
    #[Test]
    public function sendWithoutWhatsAppTextsOnlyThoseTheCheckCountedOnSms(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->add('Emeka Nwosu', '+2348031234567');

        $id = $this->sendWithout(['email', 'sms', 'whatsapp'], ['whatsapp'])['id'];
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:21+00:00'));
        $this->work();

        $paid = Vec\filter($this->states($id), static fn (array $row): bool => 'email' !== $row[1]);
        self::assertSame([['Emeka Nwosu', 'sms']], Vec\values(Vec\map($paid, static fn (array $row): array => [$row[0], $row[1]])));
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function sendWithoutSmsSendsNoWhatsAppTheCheckDidNotShow(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->add('Emeka Nwosu', '+2348031234567');

        $id = $this->sendWithout(['email', 'sms', 'whatsapp'], ['sms'])['id'];
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:21+00:00'));
        $this->work();

        $paid = Vec\filter($this->states($id), static fn (array $row): bool => 'email' !== $row[1] && 'not_sent' !== $row[2]);
        self::assertSame([['Ana García', 'whatsapp']], Vec\values(Vec\map($paid, static fn (array $row): array => [$row[0], $row[1]])));
    }

    #[Test]
    public function sendByEmailOnlyLeavesBothPaidChannelsOut(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->add('Emeka Nwosu', '+2348031234567');

        $id = $this->sendWithout(['email', 'sms', 'whatsapp'], ['sms', 'whatsapp'])['id'];
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:21+00:00'));
        $this->work();

        self::assertSame([], Vec\values(Vec\filter($this->states($id), static fn (array $row): bool => 'email' !== $row[1])));
    }

    #[Test]
    public function cancelInTheTenSecondsAfterASendWithoutSendsNothing(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->add('Emeka Nwosu', '+2348031234567');

        $id = Type\string()->coerce($this->sendWithout(['email', 'sms', 'whatsapp'], ['whatsapp'])['id']);
        $this->as('DELETE', '/api/events/' . $this->eventId . '/messages/' . $id . '/countdown');
        self::assertSame(204, $this->statusCode());
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:21+00:00'));
        $this->work();

        self::assertSame(0, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM notification_deliveries WHERE source_id = ?', [$id]));
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    /** @return iterable<string, array{list<string>, list<string>}> */
    public static function withoutsRefused(): iterable
    {
        yield 'email' => [['email', 'sms'], ['email']];
        yield 'a channel not ticked' => [['email', 'sms'], ['whatsapp']];
        yield 'not a channel' => [['email', 'sms'], ['post']];
        yield 'every ticked channel' => [['sms'], ['sms']];
        yield 'every ticked channel of two' => [['sms', 'whatsapp'], ['sms', 'whatsapp']];
    }

    /**
     * @param list<string> $channels
     * @param list<string> $without
     */
    #[Test]
    #[DataProvider('withoutsRefused')]
    public function sendWithoutTakesOffOnlyATickedPaidChannel(array $channels, array $without): void
    {
        $this->add('Emeka Nwosu', '+2348031234567');

        $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => $channels, 'without' => $without, 'goes' => 'countdown']);

        self::assertSame(422, $this->statusCode());
    }

    /** sc-149052: the unit costs list no WhatsApp figure for Australia or Japan. */
    #[Test]
    public function anUnlistedMarketIsCheckedHeldAndChargedAtTheCardsCredits(): void
    {
        self::putStandIn();
        self::mockTime(new DateTimeImmutable('2026-11-22T03:00:00+00:00'));
        $this->agreed($this->add('Ada Obi', self::AUSTRALIAN));
        $this->agreed($this->add('Yuki Sato', '+819012345678'));

        $check = $this->check(['whatsapp']);
        self::assertSame([2, 0, ['used' => 2 + 2, 'after' => 100000 - 4]], [$check['toldByWhatsApp'], $check['whatsAppHeld'], $check['credits']], Json\encode($check));

        $this->send(['whatsapp']);
        $this->work();
        self::assertSame(100000 - 4, $this->credits());

        foreach ($this->messageIds() as $id) {
            $this->report($id, 'delivered', 'utility');
        }

        self::assertSame([['whatsapp', 'utility', 2], ['whatsapp', 'utility', 2]], $this->charged());
        self::assertSame(100000 - 4, $this->credits());
    }

    #[Test]
    public function withNoCardInForceAnUnlistedMarketIsLeftOutOfTheCheckAndFailsForGood(): void
    {
        $this->agreed($this->add('Ana García', '+34612345678'));
        $this->agreed($this->add('Ada Obi', self::AUSTRALIAN));

        $check = $this->check(['whatsapp']);
        self::assertSame([1, 0, ['used' => 4, 'after' => 100000 - 4]], [$check['toldByWhatsApp'], $check['whatsAppHeld'], $check['credits']], Json\encode($check));

        $id = $this->send(['whatsapp'])['id'];
        $this->work();
        self::assertSame(['Ada Obi', 'whatsapp', 'not_sent', 'no_reason_given'], Vec\sort($this->states($id))[0], 'WhatsApp · Failed, as both clients read it');
        self::assertSame(100000 - 4, $this->credits());

        self::putStandIn();
        self::mockTime(new DateTimeImmutable('2026-11-22T13:20:00+00:00'));
        $this->work();
        self::assertSame(['+34612345678'], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
    }

    #[Test]
    public function aGuestWhatsAppHasNoPriceForIsTextedWhenSmsIsTickedToo(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-22T03:00:00+00:00'));
        $this->agreed($this->add('Ada Obi', self::AUSTRALIAN));

        $check = $this->check(['sms', 'whatsapp']);
        self::assertSame([1, 0, 0], [$check['toldByTexts'], $check['toldByWhatsApp'], $check['insteadOfTexts']], Json\encode($check));

        $this->send(['sms', 'whatsapp']);
        $this->work();
        self::assertSame([self::AUSTRALIAN], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): string => $sent['to']));
    }

    #[Test]
    public function anUnsignedReportIsRefused(): void
    {
        $this->webhook(['messages' => [['from' => '34612345678', 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => 'STOP']]]], 'not-the-secret');

        self::assertSame(403, $this->statusCode());
    }

    /** @param list<string> $channels */
    private function check(array $channels): array
    {
        return $this->as('POST', '/api/events/' . $this->eventId . '/messages/check', ['audience' => 'all', 'channels' => $channels]);
    }

    /** @param list<string> $channels */
    private function send(array $channels, string $message = 'Dinner starts at seven.'): array
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => $message, 'channels' => $channels]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        return $sent;
    }

    /**
     * @param list<string> $channels
     * @param list<string> $without
     */
    private function sendWithout(array $channels, array $without): array
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => $channels, 'without' => $without, 'goes' => 'countdown']);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        return $sent;
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    /** @return list<array{mixed, mixed, mixed, mixed}> */
    private function states(mixed $id): array
    {
        return Vec\map(self::rows($this->deliveries($id)), static fn (array $row): array => [$row['name'], $row['channel'], $row['state'], $row['reason']]);
    }

    private function deliveries(mixed $id): mixed
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->as('GET', '/api/events/' . $this->eventId . '/messages/' . Type\string()->coerce($id))['message'] ?? null)['deliveries'] ?? null;
    }

    /** @return list<array<string, mixed>> */
    private static function rows(mixed $rows): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($rows);
    }

    /** @return list<array{mixed, mixed}> */
    private static function reasons(mixed $rows): array
    {
        return Vec\sort(Vec\map(self::rows($rows), static fn (array $row): array => [$row['name'], $row['reason']]));
    }

    /** @return list<string> */
    private function messageIds(): array
    {
        return Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['id']);
    }

    private function report(string $messageId, string $status, ?string $category, ?int $error = null): void
    {
        $this->webhook(['statuses' => [[
            'id' => $messageId,
            'status' => $status,
            'timestamp' => '1795000000',
            'recipient_id' => '34612345678',
            ...null === $category ? [] : ['pricing' => ['billable' => true, 'pricing_model' => 'PMP', 'category' => $category]],
            ...null === $error ? [] : ['errors' => [['code' => $error, 'title' => 'Message undeliverable']]],
        ]]]);
        self::assertSame(200, $this->statusCode());
    }

    /** @param array<string, mixed> $value */
    private function webhook(array $value, string $signedWith = 'development-app-secret'): void
    {
        $body = Json\encode(['object' => 'whatsapp_business_account', 'entry' => [['id' => '1', 'changes' => [['field' => 'messages', 'value' => ['messaging_product' => 'whatsapp', ...$value]]]]]]);

        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, $signedWith),
        ], content: $body);
    }

    private function credits(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance - credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    /** @return list<array{mixed, mixed, mixed}> */
    private function charged(): array
    {
        return Vec\map(
            self::service(Connection::class)->fetchAllAssociative('SELECT kind, whats_app_category, credits_taken FROM usage_records WHERE organisation_id = ? AND kind = ? ORDER BY occurred_at, id', [$this->organisation->getId()->toRfc4122(), 'whatsapp']),
            static fn (array $row): array => [$row['kind'], $row['whats_app_category'], $row['credits_taken']],
        );
    }

    private function add(string $name, ?string $mobile): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];

        if (null !== $mobile) {
            self::em()->clear();
            $this->guest($id)->setMobile($mobile);
            self::em()->flush();
        }

        return $id;
    }

    private function agreed(string $guestId): string
    {
        self::em()->clear();
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(WhatsAppConsents::class)->byHost($this->guest($guestId), $owner, WhatsAppConsentHow::InPerson);
        self::em()->clear();

        return $guestId;
    }

    private function stopped(string $guestId): string
    {
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::WhatsApp, $this->guest($guestId)->getMobile() ?? self::fail('no mobile'), GuestSuppressionReason::OptedOut);

        return $guestId;
    }

    private function guest(string $id): Guest
    {
        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function rename(string $name): void
    {
        self::em()->clear();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $event->setName($name);
        self::em()->flush();
    }

    private function setCredits(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function live(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode());

        return $id;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => SecureRandom\string(16),
        ], content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
