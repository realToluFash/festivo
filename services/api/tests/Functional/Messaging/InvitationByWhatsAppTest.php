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
use App\Enum\GuestInvitationMethod;
use App\Enum\GuestSuppressionReason;
use App\Enum\WhatsAppCategory;
use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-45251: the invitation goes by WhatsApp to guests who agreed, in Soirely's approved template, priced at the category Meta approved it in. */
final class InvitationByWhatsAppTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array NOT_YET_INVITED = [['type' => 'notInvited']];

    private const string NIGERIAN = '+2348031234567';

    private const string BRITISH = '+447700900123';

    private const string AMERICAN = '+12025550123';

    private const string CANADIAN = '+14165550123';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-21T15:20:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live("Amara & Tobi's wedding");
        $this->approve(WhatsAppCategory::Utility);
    }

    #[Test]
    public function itGoesOnlyToAGuestWhoseConsentIsInForce(): void
    {
        $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $this->add('Kemi Bello', '+2348037654321');
        $this->stopped($this->agreed($this->add('Ngozi Eze', '+2348031112222')));
        $this->add('Tunde Bello', null);

        $check = $this->check(['email', 'whatsapp']);

        self::assertSame(1, $check['toldByWhatsApp'], Json\encode($check));
        self::assertSame(
            [['Kemi Bello', 'no_whatsapp_consent'], ['Ngozi Eze', 'opted_out'], ['Tunde Bello', 'no_address']],
            self::reasons($check['cantBeToldByWhatsApp']),
        );
    }

    #[Test]
    public function eachWayOfAgreeingAllowsTheInvitation(): void
    {
        $ids = [];
        foreach (WhatsAppConsentHow::cases() as $index => $how) {
            $id = $this->add($how->value, '+234803123456' . $index);
            $this->agreed($id, $how);
            $ids[] = $id;
        }

        $id = $this->add('Guest consent', self::BRITISH);
        self::service(WhatsAppConsents::class)->byGuest($this->guest($id), WhatsAppConsentSource::CheckAndSend, ['label' => 'Send me updates on WhatsApp', 'line' => 'Reply STOP at any time.', 'language' => 'en']);
        $ids[] = $id;
        $this->send(['whatsapp']);
        $this->work();

        self::assertEqualsCanonicalizing(
            Vec\map($ids, fn (string $id): ?string => $this->guest($id)->getMobile()),
            Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']),
        );
    }

    #[Test]
    public function anInvitationDueAtNineAtNightWaitsUntilNineInTheMorning(): void
    {
        $this->agreed($this->add('Oliver Grant', self::BRITISH));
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
    public function itIsTheApprovedTemplateWithEachGuestsOwnLinkAndNeverTheNote(): void
    {
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $ngozi = $this->agreed($this->add('Ngozi Eze', '+2348031112222'));
        $this->rename("Amara\n\tand    Tobi's\n\nwedding");
        $this->replyBy('2030-10-01');

        $this->send(['email', 'whatsapp'], 'A secret only the page should hold.');
        $this->work();

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(2, $templates);
        $emekas = $templates[0]['message'];
        self::assertSame('soirely_invitation', $emekas->name);
        self::assertSame('en', $emekas->language);
        self::assertSame(['Emeka Nwosu', 'Funmi Adeyemi', "Amara and Tobi's wedding"], Vec\take($emekas->body, 3));
        self::assertStringContainsString('November', $emekas->body[3]);
        self::assertStringContainsString('October', $emekas->body[4]);
        self::assertSame($this->guest($emeka)->getLinkToken(), $emekas->button);
        self::assertSame($this->guest($ngozi)->getLinkToken(), $templates[1]['message']->button);
        self::assertStringNotContainsString('secret', Json\encode([$emekas->body, $templates[1]['message']->body]));
    }

    #[Test]
    public function withNoReplyByDateItIsTheNoDateTemplateInTheGuestsLanguage(): void
    {
        $this->agreed($this->add('Catarina Sousa', self::NIGERIAN, 'pt'));

        $this->send(['whatsapp']);
        $this->work();

        $message = self::service(RecordingWhatsAppSender::class)->templates[0]['message'];
        self::assertSame(['soirely_invitation_no_date', 'pt'], [$message->name, $message->language]);
        self::assertCount(4, $message->body);
    }

    #[Test]
    #[TestWith(['2027-03-05', 'soirely_invitation', 'Friday 5 March 2027'])]
    #[TestWith([null, 'soirely_invitation_no_date', null])]
    public function englishDatesUseTheEventTimeZoneAndBritishDateOrder(?string $replyBy, string $template, ?string $formattedReplyBy): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $zone = new DateTimeZone($event->getTimeZone());
        $event->setTimes(new DateTimeImmutable('2027-03-14 00:30', $zone), new DateTimeImmutable('2027-03-14 03:00', $zone));
        self::em()->flush();
        if (null !== $replyBy) {
            $this->replyBy($replyBy);
        }
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));

        $preview = $this->as('GET', $this->messages() . '/preview/' . $emeka . '?kind=invitation');
        self::assertSame(200, $this->statusCode(), Json\encode($preview));
        $whatsApp = Vec\filter(self::rows($preview['notices'] ?? null), static fn (array $notice): bool => 'whatsapp' === $notice['channel']);
        self::assertCount(1, $whatsApp);
        $lines = Str\split(Type\string()->coerce($whatsApp[0]['text']), "\n");
        self::assertStringEndsWith('on Sunday 14 March 2027.', $lines[1]);
        self::assertStringStartsWith(null === $formattedReplyBy ? 'Please reply when you can.' : 'Please reply by ' . $formattedReplyBy . '.', $lines[2]);

        $this->send(['whatsapp']);
        $this->work();

        $message = self::service(RecordingWhatsAppSender::class)->templates[0]['message'];
        self::assertSame([$template, 'en'], [$message->name, $message->language]);
        self::assertSame(['Sunday 14 March 2027', ...null === $formattedReplyBy ? [] : [$formattedReplyBy]], Vec\drop($message->body, 3));
    }

    #[Test]
    public function aGuestWithoutALanguageUsesTheEventsLanguageAndItsApprovedCategory(): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $organisation->setLocale('fr');
        self::em()->flush();
        $this->agreed($this->add('Chloé Tremblay', self::NIGERIAN));
        self::service(RecordingWhatsAppSender::class)->approved = [
            'soirely_invitation_no_date' => ['en' => WhatsAppCategory::Marketing, 'fr' => WhatsAppCategory::Utility],
        ];

        self::assertSame(2, $this->used(['whatsapp']));
        $this->send(['whatsapp']);
        $this->work();

        $message = self::service(RecordingWhatsAppSender::class)->templates[0]['message'];
        self::assertSame(['fr', WhatsAppCategory::Utility], [$message->language, $message->category]);
    }

    #[Test]
    public function thePreviewShowsTheTemplateOnlyForAGuestItReaches(): void
    {
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $kemi = $this->add('Kemi Bello', '+2348037654321');

        $whatsApp = Vec\filter(self::rows($this->as('GET', $this->messages() . '/preview/' . $emeka . '?kind=invitation')['notices'] ?? null), static fn (array $notice): bool => 'whatsapp' === $notice['channel']);
        $none = Vec\filter(self::rows($this->as('GET', $this->messages() . '/preview/' . $kemi . '?kind=invitation')['notices'] ?? null), static fn (array $notice): bool => 'whatsapp' === $notice['channel']);

        self::assertCount(1, $whatsApp);
        self::assertSame('Reply on your page', $whatsApp[0]['button']);
        $lines = Str\split(Type\string()->coerce($whatsApp[0]['text']), "\n");
        self::assertSame('Dear Emeka Nwosu,', $lines[0]);
        self::assertStringStartsWith("This is your invitation from Funmi Adeyemi to Amara & Tobi's wedding on ", $lines[1]);
        self::assertStringStartsWith('Please reply when you can.', $lines[2]);
        self::assertSame([], $none);
    }

    #[Test]
    public function withSmsTickedTooAGuestSentItIsNotAlsoTexted(): void
    {
        $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $this->add('Kemi Bello', '+2348037654321');

        $check = $this->check(['email', 'sms', 'whatsapp']);

        self::assertSame([1, 1, 1], [$check['toldByWhatsApp'], $check['toldByTexts'], $check['insteadOfTexts']], Json\encode($check));
    }

    #[Test]
    public function eachGuestIsCountedAtTheirOwnCountrysRateForTheApprovedCategory(): void
    {
        $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $this->setCredits(1000);
        self::assertSame(2, $this->used(['whatsapp']));

        $this->approve(WhatsAppCategory::Marketing);
        $nigerian = $this->used(['whatsapp']);
        self::assertSame(10, $nigerian);

        $this->agreed($this->add('Oliver Grant', self::BRITISH));
        $both = $this->used(['whatsapp']);
        $this->markInvited($this->idOf('Emeka Nwosu'));
        $british = $this->used(['whatsapp']);

        self::assertSame($nigerian + $british, $both, 'never one country\'s rate times the guests');
        self::assertNotSame(0, $british);
    }

    #[Test]
    public function eachLanguageIsCountedAtTheCategoryItsTemplateWasApprovedIn(): void
    {
        $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $this->agreed($this->add('Catarina Sousa', '+2348031112222', 'pt'));
        $this->setCredits(1000);
        self::service(RecordingWhatsAppSender::class)->approved = ['soirely_invitation_no_date' => ['en' => WhatsAppCategory::Utility, 'pt' => WhatsAppCategory::Marketing]];

        self::assertSame(2 + 10, $this->used(['whatsapp']));
    }

    #[Test]
    public function atMarketingAUsNumberIsTextedInsteadAndACanadianOneIsSentIt(): void
    {
        self::putStandIn();
        $this->approve(WhatsAppCategory::Marketing);
        $lina = $this->agreed($this->add('Lina Saleh', self::AMERICAN));
        $usTextCredits = $this->used(['sms']);
        self::assertSame($usTextCredits, $this->used(['email', 'sms', 'whatsapp']));
        $this->agreed($this->add('Chloé Tremblay', self::CANADIAN));

        $whatsApp = $this->check(['email', 'whatsapp']);
        self::assertSame(1, $whatsApp['toldByWhatsApp'], Json\encode($whatsApp));
        self::assertSame([['Lina Saleh', 'us_number']], self::reasons($whatsApp['cantBeToldByWhatsApp']));

        $both = $this->check(['email', 'sms', 'whatsapp']);
        self::assertSame([1, 1, 1], [$both['toldByWhatsApp'], $both['toldByTexts'], $both['insteadOfTexts']], Json\encode($both));
        self::assertGreaterThan($usTextCredits, $this->used(['email', 'sms', 'whatsapp']));
        $id = Type\string()->coerce($this->send(['sms', 'whatsapp'])['id']);
        $this->work();
        self::assertSame([self::AMERICAN], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): string => $sent['to']));
        self::assertSame([self::CANADIAN], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
        $shown = $this->shown($id);
        self::assertContains([$lina, 'whatsapp', 'not_sent', 'us_number'], self::deliveryStates($shown));
        self::assertSame([], $shown['textable']);
    }

    #[Test]
    public function aUsNumberOffersTrySmsInsteadWhenNothingElseReachesIt(): void
    {
        $this->approve(WhatsAppCategory::Marketing);
        $lina = $this->agreed($this->add('Lina Saleh', self::AMERICAN));
        $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));

        $id = Type\string()->coerce($this->send(['whatsapp'])['id']);
        $this->work();

        $shown = $this->shown($id);
        self::assertContains([$lina, 'whatsapp', 'not_sent', 'us_number'], self::deliveryStates($shown));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([$lina], $shown['textable']);
    }

    #[Test]
    public function atUtilityAUsNumberIsSentItLikeAnyOther(): void
    {
        $this->agreed($this->add('Lina Saleh', self::AMERICAN));

        self::assertSame(1, $this->check(['whatsapp'])['toldByWhatsApp']);
    }

    #[Test]
    public function aUsInvitationHeldForCreditsIsRefusedIfMetaReclassifiesItBeforeSending(): void
    {
        $lina = $this->agreed($this->add('Lina Saleh', self::AMERICAN));
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['whatsapp'])['id']);
        $this->work();
        self::assertSame([[$lina, 'whatsapp', 'queued', null]], self::deliveryStates($this->shown($id)));

        $this->approve(WhatsAppCategory::Marketing);
        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T15:21:30+00:00'));
        $this->work();

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        $shown = $this->shown($id);
        self::assertSame([[$lina, 'whatsapp', 'not_sent', 'us_number']], self::deliveryStates($shown));
        self::assertSame([$lina], $shown['textable']);
        self::assertSame(100000, $this->credits());
    }

    #[Test]
    public function aCountdownUsesTheApprovalAtReleaseToChooseBetweenWhatsAppAndSms(): void
    {
        $this->agreed($this->add('Lina Saleh', self::AMERICAN));
        $sent = $this->as('POST', $this->messages(), [
            'kind' => 'invitation',
            'audience' => 'conditions',
            'conditions' => self::NOT_YET_INVITED,
            'channels' => ['sms', 'whatsapp'],
            'goes' => 'countdown',
        ]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        $this->approve(WhatsAppCategory::Marketing);
        self::mockTime(new DateTimeImmutable('2026-11-21T15:21:00+00:00'));
        $this->work();

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([self::AMERICAN], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): string => $sent['to']));
    }

    #[Test]
    public function anUnknownApprovalPricesAsMarketingWithoutRefusingAUsNumber(): void
    {
        self::putStandIn();
        $this->agreed($this->add('Lina Saleh', self::AMERICAN));
        $this->send(['whatsapp']);
        self::service(RecordingWhatsAppSender::class)->approved = ['soirely_invitation_no_date' => []];
        $this->work();

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        self::assertSame(self::AMERICAN, $templates[0]['to']);
        self::assertSame(WhatsAppCategory::Marketing, $templates[0]['message']->category);
    }

    #[Test]
    public function makeLivesSendThemSendsItInPlaceOfTheText(): void
    {
        $this->approve(WhatsAppCategory::Marketing);
        $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $lina = $this->agreed($this->add('Lina Saleh', self::AMERICAN));
        $this->guest($lina)->setEmail(null);
        self::em()->flush();

        $id = Type\string()->coerce($this->send(['email', 'sms', 'whatsapp'])['id']);
        $this->work();

        self::assertSame([self::NIGERIAN], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
        self::assertSame([self::AMERICAN], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $sent): string => $sent['to']));
        $shown = $this->shown($id);
        self::assertContains([$lina, 'whatsapp', 'not_sent', 'us_number'], self::deliveryStates($shown));
        self::assertSame([], $shown['textable']);
    }

    #[Test]
    public function deliveredOrReadMakesTheGuestInvitedAndSentAloneDoesNot(): void
    {
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $ngozi = $this->agreed($this->add('Ngozi Eze', '+2348031112222'));
        $this->send(['whatsapp']);
        $this->work();
        [$toEmeka, $toNgozi] = Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['id']);

        self::em()->clear();
        self::assertFalse($this->guest($emeka)->isInvited(), 'handed to Meta is not delivered');

        $this->report($toEmeka, 'sent', 'utility');
        self::em()->clear();
        self::assertFalse($this->guest($emeka)->isInvited());

        $this->report($toEmeka, 'delivered', 'utility');
        $this->report($toNgozi, 'read', 'utility');
        self::em()->clear();
        self::assertSame([GuestInvitationMethod::SoirelyMessage, GuestInvitationMethod::SoirelyMessage], [$this->guest($emeka)->getInvitationMethod(), $this->guest($ngozi)->getInvitationMethod()]);
    }

    #[Test]
    public function aFailedOneCostsNothingAndMakesNobodyInvited(): void
    {
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $id = Type\string()->coerce($this->send(['whatsapp'])['id']);
        $this->work();

        $this->report(self::service(RecordingWhatsAppSender::class)->templates[0]['id'], 'failed', null, 131049);

        self::em()->clear();
        self::assertFalse($this->guest($emeka)->isInvited());
        self::assertSame(100000, $this->credits());
        $shown = $this->shown($id);
        self::assertSame([[$emeka, 'whatsapp', 'bounced', null]], self::deliveryStates($shown));
        self::assertSame([$emeka], $shown['textable']);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        $resend = $this->as('POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['sms']]);
        self::assertSame([200, 1, 0], [$this->statusCode(), $resend['people'], $resend['leftOutInProgress']], Json\encode($resend));
    }

    #[Test]
    public function withTooFewCreditsItIsHeldAndTheEmailStillGoes(): void
    {
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $this->setCredits(0);
        $check = $this->check(['email', 'whatsapp']);
        self::assertSame([1, 1], [$check['toldByWhatsApp'], $check['whatsAppHeld']], Json\encode($check));

        $id = Type\string()->coerce($this->send(['email', 'whatsapp'])['id']);
        $this->work();

        $emails = Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => $emeka === $sent['recipient']->id->toRfc4122());
        self::assertCount(1, $emails);
        self::assertContains([$emeka, 'whatsapp', 'queued', null], self::deliveryStates($this->shown($id)));
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T15:21:30+00:00'));
        $this->work();

        self::assertSame([self::NIGERIAN], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
    }

    /** @return array<string, mixed> */
    private function shown(string $id): array
    {
        $shown = $this->as('GET', $this->messages() . '/' . $id);
        self::assertSame(200, $this->statusCode(), Json\encode($shown));

        return Type\dict(Type\string(), Type\mixed())->coerce($shown['message'] ?? null);
    }

    /**
     * @param array<string, mixed> $shown
     *
     * @return list<array{mixed, mixed, mixed, mixed}>
     */
    private static function deliveryStates(array $shown): array
    {
        return Vec\map(self::rows($shown['deliveries']), static fn (array $row): array => [$row['guestId'], $row['channel'], $row['state'], $row['reason']]);
    }

    private function approve(WhatsAppCategory $category): void
    {
        $everywhere = ['en' => $category, 'es' => $category, 'fr' => $category, 'pt' => $category];
        self::service(RecordingWhatsAppSender::class)->approved = ['soirely_invitation' => $everywhere, 'soirely_invitation_no_date' => $everywhere];
    }

    /** @param list<string> $channels */
    private function used(array $channels): int
    {
        $check = $this->check($channels);

        return Type\shape(['used' => Type\int()], true)->coerce($check['credits'] ?? null)['used'];
    }

    /** @param list<string> $channels */
    private function check(array $channels): array
    {
        $check = $this->as('POST', $this->messages() . '/check', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => $channels]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /** @param list<string> $channels */
    private function send(array $channels, ?string $note = null): array
    {
        $sent = $this->as('POST', $this->messages(), ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => $channels, 'note' => $note]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        return $sent;
    }

    private function messages(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    private function report(string $messageId, string $status, ?string $category, ?int $error = null): void
    {
        $body = Json\encode(['object' => 'whatsapp_business_account', 'entry' => [['id' => '1', 'changes' => [['field' => 'messages', 'value' => ['messaging_product' => 'whatsapp', 'statuses' => [[
            'id' => $messageId,
            'status' => $status,
            'timestamp' => (string) self::service(ClockInterface::class)->now()->getTimestamp(),
            'recipient_id' => '2348031234567',
            ...null === $category ? [] : ['pricing' => ['billable' => true, 'pricing_model' => 'PMP', 'category' => $category]],
            ...null === $error ? [] : ['errors' => [['code' => $error, 'title' => 'Message undeliverable']]],
        ]]]]]]]]);

        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, 'development-app-secret'),
        ], content: $body);
        self::assertSame(200, $this->statusCode());
    }

    private function credits(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance - credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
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

    private function add(string $name, ?string $mobile, ?string $language = null): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => SecureRandom\string(12, 'abcdefghijklmnopqrstuvwxyz') . '@example.test']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::em()->clear();
        $guest = $this->guest($id);
        $guest->setMobile($mobile);
        $guest->setLanguage($language);
        self::em()->flush();

        return $id;
    }

    private function idOf(string $name): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE full_name = ?', [$name]));
    }

    private function agreed(string $guestId, WhatsAppConsentHow $how = WhatsAppConsentHow::InPerson): string
    {
        self::em()->clear();
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(WhatsAppConsents::class)->byHost($this->guest($guestId), $owner, $how);
        self::em()->clear();

        return $guestId;
    }

    private function stopped(string $guestId): string
    {
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::WhatsApp, $this->guest($guestId)->getMobile() ?? self::fail('no mobile'), GuestSuppressionReason::OptedOut);

        return $guestId;
    }

    private function markInvited(string $guestId): void
    {
        $this->as('PUT', '/api/events/' . $this->eventId . '/guests/' . $guestId . '/invitation', ['how' => 'inPerson']);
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

    private function replyBy(string $day): void
    {
        self::em()->clear();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $event->setReplyBy(new DateTimeImmutable($day));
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
