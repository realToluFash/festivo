<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\Meter\WhatsAppPriceBook;
use App\Domain\Messaging\Conversations\InboundReceiver;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\WhatsApp\WhatsAppSubsidy;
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
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\GuestSuppressionReason;
use App\Enum\WhatsAppCategory;
use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use App\Repository\GuestRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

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
            'soirely_invitation_no_date' => ['en' => WhatsAppCategory::Utility, 'fr' => WhatsAppCategory::Marketing],
            'soirely_invitation_answers_no_date' => ['fr' => WhatsAppCategory::Utility],
        ];

        self::assertSame(2, $this->used(['whatsapp']));
        $this->send(['whatsapp']);
        $this->work();

        $message = self::service(RecordingWhatsAppSender::class)->templates[0]['message'];
        self::assertSame(['soirely_invitation_answers_no_date', 'fr', WhatsAppCategory::Utility], [$message->name, $message->language, $message->category]);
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
        self::service(RecordingWhatsAppSender::class)->approved['soirely_invitation_answers_no_date'] = ['en' => WhatsAppCategory::Marketing];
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
    #[TestWith([0, GuestReply::NotComing])]
    #[TestWith([1, GuestReply::Maybe])]
    public function aReplyButtonIsForItsInvitationNumberAndStartsOneDoneConversation(int $button, GuestReply $reply): void
    {
        $emeka = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN, companions: ['Ada Nwosu']));
        $this->agreed($this->add('Lucia Diaz', self::BRITISH, 'es'));
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved['soirely_invitation_answers_no_date'] = ['en' => WhatsAppCategory::Utility];

        $preview = $this->as('GET', $this->messages() . '/preview/' . $emeka . '?kind=invitation');
        $card = Vec\filter(self::rows($preview['notices']), static fn (array $one): bool => 'whatsapp' === $one['channel'])[0];
        self::assertSame(['Yes, I’ll be there', 'Sorry, I can’t', 'I’m not sure yet'], Vec\values(Type\dict(Type\string(), Type\string())->coerce($card['answers'])));
        $this->send(['whatsapp']);
        $this->work();
        $answer = Vec\filter($sender->templates, static fn (array $out): bool => self::NIGERIAN === $out['to'])[0]['message'];
        $fallback = Vec\filter($sender->templates, static fn (array $out): bool => self::BRITISH === $out['to'])[0]['message'];
        self::assertSame('soirely_invitation_answers_no_date', $answer->name);
        self::assertSame($this->guest($emeka)->getLinkToken(), $answer->button);
        self::assertCount(2, $answer->quickReplies);
        self::assertNotSame($answer->quickReplies[0], $answer->quickReplies[1]);
        self::assertMatchesRegularExpression('/^[a-f0-9]{32}$/D', $answer->quickReplies[$button]);
        self::assertSame('soirely_invitation_no_date', $fallback->name);
        self::assertSame([], $fallback->quickReplies);

        $this->tap('unsigned', self::NIGERIAN, $answer->quickReplies[$button], false);
        self::assertSame(401, $this->statusCode());
        $this->tap('wrong-number', self::BRITISH, $answer->quickReplies[$button]);
        $this->tap('unknown', self::NIGERIAN, Str\repeat('a', 32));
        self::em()->clear();
        self::assertSame(GuestReply::NoReply, $this->guest($emeka)->getReply());

        $credits = $this->credits();
        self::mockTime(new DateTimeImmutable('2026-11-21T22:00:00+01:00'));
        $this->tap('tap-one', self::NIGERIAN, $answer->quickReplies[$button]);
        $this->tap('tap-one', self::NIGERIAN, $answer->quickReplies[$button]);
        $this->work();
        self::em()->clear();
        self::assertSame($reply, $this->guest($emeka)->getReply());
        self::assertSame(GuestReplySource::WhatsAppButton, $this->guest($emeka)->getReplySource());
        self::assertCount(1, $sender->sessionTexts);
        self::assertStringContainsString(
            GuestReply::NotComing === $reply ? 'Your companions won’t be coming either.' : 'Your companions are on hold until you decide.',
            $sender->sessionTexts[0]['text'],
        );
        self::assertStringContainsString('the buttons in the invitation still work', $sender->sessionTexts[0]['text']);
        $this->report($sender->sessionTexts[0]['id'], 'read', null);
        self::assertSame($credits - 2, $this->credits());

        $base = '/api/events/' . $this->eventId . '/conversations';
        $list = $this->as('GET', $base);
        self::assertSame(0, $list['waiting']);
        $rows = Vec\filter(self::rows($list['conversations']), static fn (array $row): bool => $emeka === ($row['guestId'] ?? null));
        self::assertSame('done', $rows[0]['section']);
        $conversation = $this->as('GET', $base . '/guest:' . $emeka);
        $items = self::rows($conversation['items']);
        self::assertSame(['answer', 'whatsappTap'], Vec\map($items, static fn (array $item): mixed => $item['type']));
        self::assertSame($reply->value, $items[1]['answer']);
        self::assertTrue($items[1]['recorded']);
        self::assertSame('read', Type\dict(Type\string(), Type\mixed())->coerce($items[1]['receipt'])['state']);

        $this->tap('repeat-one', self::NIGERIAN, $answer->quickReplies[$button]);
        $this->tap('repeat-two', self::NIGERIAN, $answer->quickReplies[$button]);
        $this->work();
        self::assertCount(2, $sender->sessionTexts);
        self::assertStringContainsString('already down', $sender->sessionTexts[1]['text']);
        self::mockTime(new DateTimeImmutable('2026-11-22T22:01:00+01:00'));
        $this->tap('repeat-three', self::NIGERIAN, $answer->quickReplies[$button]);
        $this->work();
        self::assertCount(3, $sender->sessionTexts);
        self::assertSame([], $this->guestEmailSubjects($emeka));
        self::assertSame([], $this->replyReceiptStates($emeka));

        $other = GuestReply::NotComing === $reply ? GuestReply::Maybe : GuestReply::NotComing;
        $this->tap('changed-answer', self::NIGERIAN, $answer->quickReplies[1 - $button]);
        $this->work();
        self::em()->clear();
        self::assertSame($other, $this->guest($emeka)->getReply());
        self::assertSame(GuestReplySource::WhatsAppButton, $this->guest($emeka)->getReplySource());
        self::assertCount(4, $sender->sessionTexts);
        self::assertStringContainsString(
            GuestReply::NotComing === $other ? 'Your companions won’t be coming either.' : 'Your companions are on hold until you decide.',
            $sender->sessionTexts[3]['text'],
        );
        $guests = $this->as('GET', '/api/events/' . $this->eventId . '/guests');
        $row = Vec\filter(self::rows($guests['guests']), static fn (array $row): bool => $emeka === $row['id'])[0];
        self::assertSame('held', self::rows($row['companions'])[0]['state']);
    }

    #[Test]
    #[TestWith(['credits'])]
    #[TestWith(['stopped'])]
    #[TestWith(['failed'])]
    #[TestWith(['subsidised'])]
    #[TestWith(['subsidised-failed'])]
    public function aTapRecordsEvenWhenItsConfirmationCannotReachTheGuest(string $case): void
    {
        $guest = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved['soirely_invitation_answers_no_date'] = ['en' => WhatsAppCategory::Utility];
        $this->send(['whatsapp']);
        $this->work();
        $sent = $sender->templates[0];
        $this->report($sent['id'], 'delivered', 'utility');

        if ('stopped' === $case) {
            $this->stopped($guest);
        }

        if ('failed' !== $case) {
            self::putStandIn();
            $this->setCredits(0);
        }

        if ('credits' === $case) {
            $this->seedSubsidySpend(WhatsAppSubsidy::CAP_MICRO_DOLLARS);
        }

        $credits = $this->credits();
        $this->tap('tap-refusal', self::NIGERIAN, $sent['message']->quickReplies[0]);
        $this->work();

        if ('credits' === $case || 'stopped' === $case) {
            self::assertSame([], $sender->sessionTexts);
        } else {
            self::assertCount(1, $sender->sessionTexts);
            $id = $sender->sessionTexts[0]['id'];
            $this->report($id, 'sent', 'subsidised' === $case ? 'marketing' : 'service');
            $this->report($id, 'subsidised' === $case ? 'delivered' : 'failed', null);
            $this->report($id, 'sent', 'service');
        }

        $charges = self::service(Connection::class)->fetchFirstColumn(
            'SELECT cost_micro_dollars FROM whatsapp_subsidised_messages WHERE month = :month',
            ['month' => '2026-11'],
        );
        self::assertSame(match ($case) {
            'credits' => [WhatsAppSubsidy::CAP_MICRO_DOLLARS],
            'subsidised' => [60_000],
            'subsidised-failed' => [0],
            default => [],
        }, $charges);

        self::assertSame('credits' === $case ? ['tap-refusal'] : [], $sender->read);
        self::assertSame($credits, $this->credits());
        self::em()->clear();
        self::assertSame(GuestReply::NotComing, $this->guest($guest)->getReply());
        $conversation = $this->as('GET', '/api/events/' . $this->eventId . '/conversations/guest:' . $guest);
        $tap = Vec\filter(self::rows($conversation['items']), static fn (array $one): bool => 'whatsappTap' === $one['type'])[0];
        $receipt = Type\dict(Type\string(), Type\mixed())->coerce($tap['receipt']);
        self::assertNull($receipt['held']);
        self::assertSame(match ($case) {
            'credits' => ['not_sent', 'no_credits'],
            'stopped' => ['not_sent', 'opted_out'],
            'subsidised' => ['delivered', null],
            default => ['bounced', null],
        }, [$receipt['state'], $receipt['reason']]);

        self::mockTime(new DateTimeImmutable('2026-11-21T15:26:00+00:00'));
        $this->work();
        self::assertSame([], $this->guestEmailSubjects($guest));
        self::assertSame([], $this->replyReceiptStates($guest));
    }

    #[Test]
    #[TestWith([false])]
    #[TestWith([true])]
    public function onlyAQuickReplyThatChangesTheAnswerCancelsItsPendingEmail(bool $changes): void
    {
        $guest = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved['soirely_invitation_answers_no_date'] = ['en' => WhatsAppCategory::Utility];
        $this->send(['whatsapp']);
        $this->work();
        $invitation = $sender->templates[0]['message'];

        $this->as('POST', '/api/guest-links/reply', ['token' => $invitation->button, 'answer' => GuestReply::NotComing->value]);
        self::assertSame(200, $this->statusCode());

        self::mockTime(new DateTimeImmutable('2026-11-21T15:22:00+00:00'));
        $this->tap('pending-receipt-tap', self::NIGERIAN, $invitation->quickReplies[$changes ? 1 : 0]);
        self::mockTime(new DateTimeImmutable('2026-11-21T15:25:00+00:00'));
        $this->work();
        self::assertSame($changes ? [] : ["Amara & Tobi's wedding: you’re not coming"], $this->guestEmailSubjects($guest));
        self::assertSame($changes ? [] : ['sent'], $this->replyReceiptStates($guest));

        self::mockTime(new DateTimeImmutable('2026-11-21T15:28:00+00:00'));
        $this->work();
        self::assertSame($changes ? [] : ['sent'], $this->replyReceiptStates($guest));

        $this->as('POST', '/api/guest-links/reply', ['token' => $invitation->button, 'answer' => GuestReply::Coming->value, 'whatsAppLink' => true]);
        self::assertSame(200, $this->statusCode());
        self::em()->clear();
        self::assertSame(GuestReplySource::WhatsAppLink, $this->guest($guest)->getReplySource());

        self::mockTime(new DateTimeImmutable('2026-11-21T15:33:00+00:00'));
        $this->work();
        self::assertSame($changes ? ['sent'] : ['sent', 'sent'], $this->replyReceiptStates($guest));
        self::assertSame([
            ...$changes ? [] : ["Amara & Tobi's wedding: you’re not coming"],
            "Amara & Tobi's wedding: you’re coming",
        ], $this->guestEmailSubjects($guest));
    }

    #[Test]
    #[TestWith(['coming', false])]
    #[TestWith(['coming', true])]
    #[TestWith(['closed', false])]
    #[TestWith(['closed', true])]
    #[TestWith(['removed', false])]
    #[TestWith(['waiting', false])]
    public function aTapRespectsTheReplyAndConversationAlreadyOnTheGuest(string $case, bool $subsidised): void
    {
        $id = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN));
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved['soirely_invitation_answers_no_date'] = ['en' => WhatsAppCategory::Utility];
        $this->send(['whatsapp']);
        $this->work();
        $delivery = $sender->templates[0];
        $this->report($delivery['id'], 'delivered', 'utility');
        $now = self::service(ClockInterface::class)->now();

        if ('coming' === $case) {
            $this->guest($id)->reply(GuestReply::Coming, $now, GuestReplySource::GuestPage);
        } elseif ('removed' === $case) {
            $this->guest($id)->remove($now, null);
        } elseif ('closed' === $case) {
            $this->replyBy('2026-11-21');
            self::mockTime(new DateTimeImmutable('2026-11-22T12:00:00+00:00'));
        } else {
            self::service(InboundReceiver::class)->whatsApp(self::NIGERIAN, 'Can I park nearby?', 'parking-question', $delivery['id']);
        }
        self::em()->flush();

        if ($subsidised) {
            self::putStandIn();
            $this->setCredits(0);
        }

        $this->tap('tap-case', self::NIGERIAN, $delivery['message']->quickReplies[0]);
        $this->work();
        if ($subsidised) {
            self::assertSame(0, $this->credits());
        }

        self::em()->clear();
        self::assertSame(match ($case) {
            'coming' => GuestReply::Coming,
            'waiting' => GuestReply::NotComing,
            default => GuestReply::NoReply,
        }, $this->guest($id)->getReply());

        if ('removed' === $case) {
            self::assertSame([], $sender->sessionTexts);

            return;
        }

        self::assertCount(1, $sender->sessionTexts);
        self::assertStringContainsString(match ($case) {
            'coming' => 'You’re down as Coming',
            'closed' => 'Answers closed on 21 November 2026.',
            default => 'Thank you.',
        }, $sender->sessionTexts[0]['text']);
        $base = '/api/events/' . $this->eventId . '/conversations';
        $list = $this->as('GET', $base);
        self::assertSame('waiting' === $case ? 1 : 0, $list['waiting']);
        $row = Vec\filter(self::rows($list['conversations']), static fn (array $one): bool => $id === ($one['guestId'] ?? null))[0];
        self::assertSame('waiting' === $case ? 'needsYou' : 'done', $row['section']);
        $tap = Type\dict(Type\string(), Type\mixed())->coerce($row['tap']);
        self::assertSame('waiting' === $case, $tap['recorded']);
    }

    #[Test]
    #[TestWith([1, GuestReply::NoReply, null, 'first'])]
    #[TestWith([0, GuestReply::Coming, '2026-11-23', 'waiting'])]
    #[TestWith([0, GuestReply::NotComing, '2026-11-20', 'repeat'])]
    #[TestWith([1, GuestReply::NoReply, '2026-11-23', 'credits'])]
    #[TestWith([0, GuestReply::NoReply, null, 'stopped'])]
    public function aPausedTapLeavesTheReplyAloneAndShowsItsNotice(int $button, GuestReply $saved, ?string $replyBy, string $case): void
    {
        $locale = 'waiting' === $case ? 'es' : 'en';
        $id = $this->agreed($this->add('Emeka Nwosu', self::NIGERIAN, $locale, ['Ada Nwosu']));
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved['soirely_invitation_answers_no_date'] = [$locale => WhatsAppCategory::Utility];
        $this->send(['whatsapp']);
        $this->work();
        $invitation = $sender->templates[0];
        $this->report($invitation['id'], 'delivered', 'utility');
        $tap = $invitation['message']->quickReplies[$button];
        $base = '/api/events/' . $this->eventId;

        if (null !== $replyBy) {
            $this->replyBy($replyBy);
        }

        if (GuestReply::NoReply !== $saved) {
            $this->guest($id)->reply($saved, self::service(ClockInterface::class)->now(), GuestReplySource::GuestPage);
            self::em()->flush();
        }

        if ('waiting' === $case) {
            self::service(InboundReceiver::class)->whatsApp(self::NIGERIAN, 'Can I park nearby?', 'pause-parking-question', $invitation['id']);
        } elseif ('credits' === $case) {
            self::putStandIn();
            $this->setCredits(0);
            $this->seedSubsidySpend(WhatsAppSubsidy::CAP_MICRO_DOLLARS);
        } elseif ('stopped' === $case) {
            $this->stopped($id);
        }

        $this->as('POST', $base . '/pause');
        self::assertSame(200, $this->statusCode());
        self::mockTime(new DateTimeImmutable('2026-11-21T22:00:00+01:00'));
        $companions = self::service(GuestRepository::class);
        [$companion] = $companions->findCompanionsOf($this->guest($id));
        $versions = [$this->guest($id)->getVersion(), $companion->getVersion()];
        $this->tap('paused-tap', self::NIGERIAN, $tap);
        $this->tap('paused-tap', self::NIGERIAN, $tap);
        $this->work();

        $text = 'es' === $locale
            ? 'No se pueden enviar respuestas mientras el evento está en pausa. Su respuesta no ha cambiado.'
            : 'Answers are closed while the event is paused. Your answer has not changed.';
        $reason = match ($case) {
            'credits' => 'no_credits',
            'stopped' => 'opted_out',
            default => null,
        };
        self::assertSame(null === $reason ? [$text] : [], Vec\map($sender->sessionTexts, static fn (array $out): string => $out['text']));
        self::assertSame('credits' === $case ? ['paused-tap'] : [], $sender->read);

        if (null === $reason) {
            $this->report($sender->sessionTexts[0]['id'], 'read', null);
        }

        self::em()->clear();
        self::assertSame($saved, $this->guest($id)->getReply());
        [$companion] = $companions->findCompanionsOf($this->guest($id));
        self::assertSame($versions, [$this->guest($id)->getVersion(), $companion->getVersion()]);
        self::assertFalse(self::service(Connection::class)->fetchOne('SELECT 1 FROM guest_reply_changes WHERE guest_id = ?', [$id]));
        $list = $this->as('GET', $base . '/conversations');
        self::assertSame('waiting' === $case ? 1 : 0, $list['waiting']);
        $row = Vec\filter(self::rows($list['conversations']), static fn (array $one): bool => $id === ($one['guestId'] ?? null))[0];
        self::assertSame('waiting' === $case ? 'needsYou' : 'done', $row['section']);
        self::assertNull($row['done']);
        $answer = 0 === $button ? GuestReply::NotComing : GuestReply::Maybe;
        self::assertSame(['answer' => $answer->value, 'recorded' => false], $row['tap']);
        $conversation = $this->as('GET', $base . '/conversations/guest:' . $id);
        $items = Vec\filter(self::rows($conversation['items']), static fn (array $one): bool => 'whatsappTap' === $one['type']);
        self::assertCount(1, $items);
        self::assertSame([$answer->value, false, $locale, $text], [$items[0]['answer'], $items[0]['recorded'], $items[0]['language'], $items[0]['text']]);
        $receipt = Type\dict(Type\string(), Type\mixed())->coerce($items[0]['receipt']);
        self::assertSame([null === $reason ? 'read' : 'not_sent', $reason, null], [$receipt['state'], $receipt['reason'], $receipt['held']]);

        if ('first' === $case) {
            $this->tap('another-paused-tap', self::NIGERIAN, $tap);
            $this->work();
            self::assertCount(2, $sender->sessionTexts);
            $this->as('POST', $base . '/resume');
            self::assertSame(200, $this->statusCode());
            $this->work();
            self::em()->clear();
            self::assertSame($saved, $this->guest($id)->getReply());
            $this->tap('resumed-tap', self::NIGERIAN, $tap);
            $this->work();
            self::em()->clear();
            self::assertSame($answer, $this->guest($id)->getReply());
        }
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
        self::putStandIn();
        $this->setCredits(0);
        $check = $this->check(['email', 'whatsapp']);
        self::assertSame([1, 1], [$check['toldByWhatsApp'], $check['whatsAppHeld']], Json\encode($check));

        $id = Type\string()->coerce($this->send(['email', 'whatsapp'])['id']);
        $this->work();

        $emails = Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => $emeka === $sent['recipient']->id->toRfc4122());
        self::assertCount(1, $emails);
        self::assertContains([$emeka, 'whatsapp', 'queued', null], self::deliveryStates($this->shown($id)));
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertFalse(self::service(Connection::class)->fetchOne('SELECT 1 FROM whatsapp_subsidised_messages'));

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T15:21:30+00:00'));
        $this->work();

        self::assertSame([self::NIGERIAN], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
    }

    #[Test]
    public function theSubsidyCountsTheBilledCountryAndReopensInTheNextUtcMonth(): void
    {
        self::putStandIn();
        $guest = $this->agreed($this->add('Oliver Grant', self::CANADIAN));
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved['soirely_invitation_answers_no_date'] = ['en' => WhatsAppCategory::Utility];
        $this->send(['whatsapp']);
        $this->work();
        $invitation = $sender->templates[0];
        $this->report($invitation['id'], 'delivered', 'utility');

        $this->setCredits(0);
        $this->seedSubsidySpend(49_993_200);
        $logger = self::serviceById('logger', Logger::class);
        $log = new TestHandler();
        $logger->pushHandler($log);
        $connection = self::service(Connection::class);
        self::mockTime(new DateTimeImmutable('2026-12-01T00:59:00+01:00'));

        $this->tap('cap-first', self::CANADIAN, $invitation['message']->quickReplies[0]);
        $this->work();
        self::assertCount(1, $sender->sessionTexts);

        $this->tap('cap-repeat', self::CANADIAN, $invitation['message']->quickReplies[0]);
        $this->work();
        self::assertCount(2, $sender->sessionTexts);
        self::assertStringContainsString('already down', $sender->sessionTexts[1]['text']);
        self::assertSame([null, null], $connection->fetchFirstColumn("SELECT cost_micro_dollars FROM whatsapp_subsidised_messages WHERE country = 'CA' AND month = '2026-11'"));

        $this->report($sender->sessionTexts[0]['id'], 'delivered', 'marketing');
        self::assertSame(
            ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'country' => 'CA', 'month' => '2026-11', 'billed_category' => 'marketing', 'cost_micro_dollars' => 25_000],
            $connection->fetchAssociative("SELECT organisation_id, country, month, billed_category, cost_micro_dollars FROM whatsapp_subsidised_messages WHERE country = 'CA' AND billed_category = 'marketing'"),
        );

        $startedAgain = new WhatsAppSubsidy($connection, self::service(WhatsAppPriceBook::class), $logger);
        $repeatDelivery = Type\string()->coerce($connection->fetchOne(
            'SELECT id FROM notification_deliveries WHERE provider_message_id = ?',
            [$sender->sessionTexts[1]['id']],
        ));
        $startedAgain->report($repeatDelivery, false, WhatsAppCategory::Service, true);
        self::assertSame(3_400, $connection->fetchOne('SELECT cost_micro_dollars FROM whatsapp_subsidised_messages WHERE delivery_id = ?', [$repeatDelivery]));
        self::assertFalse($startedAgain->reserve(Uuid::v7()->toRfc4122(), $this->organisation->getId(), 'CA', new DateTimeImmutable('2026-11-30T23:59:30Z')));

        $this->tap('cap-floor', self::CANADIAN, $invitation['message']->quickReplies[1]);
        $this->work();
        self::assertCount(2, $sender->sessionTexts);
        self::assertSame(['cap-floor'], $sender->read);
        self::em()->clear();
        self::assertSame(GuestReply::Maybe, $this->guest($guest)->getReply());
        $messages = $this->as('GET', '/api/events/' . $this->eventId . '/conversations/guest:' . $guest);
        $taps = Vec\filter(self::rows($messages['items']), static fn (array $item): bool => 'whatsappTap' === $item['type']);
        self::assertContains(['not_sent', 'no_credits', null], Vec\map($taps, static function (array $item): array {
            $receipt = Type\dict(Type\string(), Type\mixed())->coerce($item['receipt']);

            return [$receipt['state'], $receipt['reason'], $receipt['held']];
        }));

        self::mockTime(new DateTimeImmutable('2026-12-01T00:00:00Z'));
        $this->tap('next-month', self::CANADIAN, $invitation['message']->quickReplies[0]);
        $this->work();
        self::assertCount(3, $sender->sessionTexts);
        $this->report($sender->sessionTexts[2]['id'], 'delivered', 'utility');
        self::assertSame(3_400, $connection->fetchOne("SELECT cost_micro_dollars FROM whatsapp_subsidised_messages WHERE month = '2026-12'"));
        self::assertSame(0, $this->credits());
        $alerts = Vec\filter($log->getRecords(), static fn (LogRecord $record): bool => WhatsAppSubsidy::CAP_REACHED === $record->message);
        self::assertCount(1, $alerts);
        self::assertSame(Level::Critical, $alerts[0]->level);
        self::assertSame(['month' => '2026-11', 'total_usd' => 50.0182], $alerts[0]->context);
        $logger->popHandler();
    }

    private function seedSubsidySpend(int $microDollars): void
    {
        $connection = self::service(Connection::class);
        $connection->insert('whatsapp_subsidy_months', ['month' => '2026-11', 'cap_reached' => false], ['cap_reached' => 'boolean']);
        $connection->insert('whatsapp_subsidised_messages', [
            'delivery_id' => Uuid::v7()->toRfc4122(),
            'organisation_id' => $this->organisation->getId()->toRfc4122(),
            'country' => 'NG',
            'month' => '2026-11',
            'reserved_at' => '2026-11-01 12:00:00',
            'reserved_micro_dollars' => $microDollars,
            'cost_micro_dollars' => $microDollars,
            'billed_category' => 'service',
        ]);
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

    /** @return list<string> */
    private function guestEmailSubjects(string $guest): array
    {
        $emails = Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => $guest === $sent['recipient']->id->toRfc4122());

        return Vec\map($emails, static fn (array $sent): string => $sent['notification']->subject);
    }

    /** @return list<string> */
    private function replyReceiptStates(string $guest): array
    {
        $response = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest);
        self::assertSame(200, $this->statusCode());
        $details = Type\shape(['replyReceipts' => Type\vec(Type\shape(['state' => Type\string()], true))], true)->coerce($response['guest'] ?? null);

        return Vec\map($details['replyReceipts'], static fn (array $receipt): string => $receipt['state']);
    }

    private function tap(string $id, string $from, string $payload, bool $signed = true): void
    {
        $body = Json\encode(['entry' => [['changes' => [['value' => ['messages' => [[
            'id' => $id, 'from' => Str\trim_left($from, '+'), 'type' => 'button', 'button' => ['payload' => $payload],
        ]]]]]]]]);

        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            ...$signed ? ['HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, 'development-app-secret')] : [],
        ], content: $body);

        if ($signed) {
            self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());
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

    /** @param list<string> $companions */
    private function add(string $name, ?string $mobile, ?string $language = null, array $companions = []): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', [
            'fullName' => $name,
            'email' => SecureRandom\string(12, 'abcdefghijklmnopqrstuvwxyz') . '@example.test',
            'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion]),
        ]);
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
