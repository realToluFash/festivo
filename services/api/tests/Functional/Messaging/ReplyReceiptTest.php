<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Event\EventLifecycle;
use App\Domain\Guest\Http\GuestSerialiser;
use App\Domain\Guest\Model\CompanionChoice;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Model\PageReply;
use App\Domain\Guest\Model\RecordedReply;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Guest\Reply\ReplyReceipt;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\EventType;
use App\Enum\GuestChannel;
use App\Enum\GuestInvitationMethod;
use App\Enum\GuestReply;
use App\Enum\GuestReplyHow;
use App\Enum\GuestReplySource;
use App\Enum\GuestSuppressionReason;
use App\Enum\NeedKind;
use App\Enum\SeededRole;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use DateTimeZone;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-4328: one receipt email, 5 minutes after the guest's last change to their reply, built from the reply as it stands then. */
final class ReplyReceiptTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string ZONE = 'Africa/Lagos';

    private Event $event;

    protected function setUp(): void
    {
        parent::setUp();
        self::at('2026-11-02 10:00');
        $starts = new DateTimeImmutable('2026-12-19 16:00', new DateTimeZone(self::ZONE));
        $this->event = new Event($this->organisation, 'Adaeze and Tobi’s wedding', EventType::Wedding, $starts, $starts->modify('+5 hours'), 'NGN');
        $this->event->makeLive(self::now());
        self::em()->persist($this->event);
        self::em()->flush();
    }

    #[Test]
    public function aReplySendsOneReceiptBetweenFiveAndSixMinutesLater(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);

        self::at('2026-11-02 10:04:59');
        self::runUntilIdle();
        self::assertSame([], $this->receipts(), 'Nothing goes while the 5 minutes run.');
        self::assertSame([], $this->rows($kwame), 'And the hosts see no row while it waits.');

        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        $sent = $this->receipts();
        self::assertCount(1, $sent);
        self::assertSame('Adaeze and Tobi’s wedding: you’re coming', $sent[0]->subject);
        self::assertStringContainsString('Dear Kwame Mensah,', $sent[0]->body);
        self::assertStringContainsString('You are coming.', $sent[0]->body);
        self::assertStringNotContainsString('recorded your answer', $sent[0]->body);
        self::assertStringContainsString("When\nSaturday, Dec 19 at 16:00\n", $sent[0]->body);
        self::assertStringContainsString('Change my answer: http', $sent[0]->body);
        self::assertMatchesRegularExpression('/^Stop emails from .+: http\S+$/m', $sent[0]->body);
        self::assertStringContainsString(Guest::PAGE_PATH . ($kwame->getLinkToken() ?? self::fail('No link.')), $sent[0]->body);
        self::assertNotNull($sent[0]->unsubscribe, 'It carries the one-click unsubscribe (RFC 8058).');
        self::assertNotNull($sent[0]->html);
        self::assertSame(0, self::rowCount('SELECT COUNT(*) FROM credit_ledger_entries'), 'It costs no credits.');
    }

    #[Test]
    public function aChangeAfterTheReceiptWentSendsASecondAndTheHostsSeeBothNewestFirst(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::at('2026-11-02 11:00');
        $this->reply($kwame, GuestReply::NotComing);
        self::at('2026-11-02 11:05');
        self::runUntilIdle();

        self::assertSame(['Adaeze and Tobi’s wedding: you’re coming', 'Adaeze and Tobi’s wedding: you’re not coming'], $this->subjects());
        $rows = $this->rows($kwame);
        self::assertCount(2, $rows);
        self::assertSame(['sent', 'sent'], Vec\map($rows, static fn (array $row): string => $row['state']));
        self::assertGreaterThan(Type\string()->coerce($rows[1]['at']), Type\string()->coerce($rows[0]['at']), 'Newest first.');
    }

    #[Test]
    public function threeChangesAMinuteApartSendOneEmailCarryingTheLastAnswer(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:01');
        $this->reply($kwame, GuestReply::Maybe);
        self::at('2026-11-02 10:02');
        $this->reply($kwame, GuestReply::NotComing);

        self::at('2026-11-02 10:06');
        self::runUntilIdle();
        self::assertSame([], $this->receipts(), 'Each change started the 5 minutes again.');

        self::at('2026-11-02 10:07');
        self::runUntilIdle();
        self::assertSame(['Adaeze and Tobi’s wedding: you’re not coming'], $this->subjects());
    }

    #[Test]
    public function theSameReplyAgainLeavesTheReceiptsTimeAsItWas(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:03');
        $this->reply($kwame, GuestReply::Coming);

        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::assertSame(['Adaeze and Tobi’s wedding: you’re coming'], $this->subjects());
    }

    #[Test]
    public function needsChangedAloneSendNothing(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::at('2026-11-02 11:00');
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], self::needs(['peanuts'])));
        self::service(GuestAnswers::class)->kitchen($kwame, self::needs(['peanuts', 'milk']), [], []);

        self::at('2026-11-02 12:00');
        self::runUntilIdle();
        self::assertCount(1, $this->receipts());
    }

    #[Test]
    public function theEmailSaysNeedsWereGivenAndNeverNamesThem(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], self::needs(['peanuts'])));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        $sent = $this->receipts()[0];
        self::assertStringContainsString('You told us about dietary needs.', $sent->body);
        self::assertStringNotContainsStringIgnoringCase('peanut', $sent->body);
        self::assertStringNotContainsStringIgnoringCase('peanut', $sent->html ?? '');
    }

    #[Test]
    public function aCompanionsDietCountsAsNeedsGiven(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        self::em()->persist($esi = Guest::companionOf($kwame, 'Esi Mensah', 'esi mensah', 1, null));
        self::em()->flush();
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([new CompanionChoice($esi->getId()->toRfc4122(), 'Esi Mensah', 'esi mensah', true, self::needs([], NeedKind::Diet, ['vegan']))], null));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertStringContainsString('You told us about dietary needs.', $this->receipts()[0]->body);
    }

    #[Test]
    public function anAccessNeedAloneIsNotNeedsGiven(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], new GuestNeeds(
            [...GuestNeeds::none()->codes, NeedKind::Access->value => [NeedKind::OTHER]],
            [...GuestNeeds::none()->others, NeedKind::Access->value => 'A seat near the door'],
            null,
        )));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertCount(1, $this->receipts());
        self::assertStringNotContainsString('You told us about', $this->receipts()[0]->body);
    }

    #[Test]
    public function aReceiptThatFallsDueWhileMessagesArePausedWaitsAndGoesWithTheReplyAsItStandsThen(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $ada = $this->member('ada', SeededRole::Admin);
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:02');
        self::service(EventLifecycle::class)->pause($this->event, $ada);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::assertSame([], $this->receipts(), 'It waits while the event is paused.');

        $kwame->reply(GuestReply::NotComing, self::now(), GuestReplySource::GuestPage);
        self::em()->flush();
        self::at('2026-11-02 11:00');
        self::service(EventLifecycle::class)->resume($this->event, $ada);
        self::runUntilIdle();
        self::at('2026-11-02 11:01');
        self::runUntilIdle();

        self::assertSame(['Adaeze and Tobi’s wedding: you’re not coming'], $this->subjects());
    }

    #[Test]
    public function aReceiptThatFallsDueAfterTheEventHasFinishedDoesNotGo(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:02');
        self::service(EventLifecycle::class)->end($this->event, $this->member('ada', SeededRole::Admin));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::at('2026-11-02 11:00');
        self::runUntilIdle();

        self::assertSame([], $this->receipts());
    }

    #[Test]
    public function aRecordedReplySaysTheHostsRecordedIt(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->record($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertSame(['Adaeze and Tobi’s wedding: you’re coming'], $this->subjects());
        self::assertStringContainsString('recorded your answer.', $this->receipts()[0]->body);
    }

    #[Test]
    public function aRecordedReplyTheGuestChangesWithinFiveMinutesSendsOneEmailInTheGuestsOwnWords(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->record($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:02');
        $this->reply($kwame, GuestReply::NotComing);
        self::at('2026-11-02 10:07');
        self::runUntilIdle();

        self::assertSame(['Adaeze and Tobi’s wedding: you’re not coming'], $this->subjects());
        self::assertStringNotContainsString('recorded your answer', $this->receipts()[0]->body);
    }

    #[Test]
    public function aOneTapAnswerFromTheInvitationSendsTheReceipt(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Maybe, source: GuestReplySource::EmailLink);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertSame(['Adaeze and Tobi’s wedding: you’re not sure yet'], $this->subjects());
    }

    #[Test]
    public function aCompanionChangeSendsOneAndTheEmailListsEachPlace(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        self::em()->persist(Guest::companionOf($kwame, 'Esi Mensah', 'esi mensah', 1, null));
        self::em()->persist(Guest::companionOf($kwame, null, null, 2, null));
        self::em()->flush();
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::at('2026-11-02 11:00');
        $esi = Vec\filter(self::service(GuestRepository::class)->findCompanionsOf($kwame), static fn (Guest $one): bool => null !== $one->getFullName())[0] ?? self::fail('No Esi.');
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([new CompanionChoice($esi->getId()->toRfc4122(), 'Esi Mensah', 'esi mensah', false)], null));
        self::at('2026-11-02 11:05');
        self::runUntilIdle();

        self::assertCount(2, $this->receipts());
        $last = $this->receipts()[1]->body;
        self::assertStringContainsString("Coming with you\n", $last);
        self::assertStringContainsString('Esi Mensah · Not coming', $last);
        self::assertStringContainsString('Not named yet', $last);
    }

    #[Test]
    public function aHouseholdComingWithoutItsNamedGuestGetsItsReceiptListingThemNotComing(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        self::em()->persist(Guest::companionOf($kwame, 'Esi Mensah', 'esi mensah', 1, null));
        $kwame->inviteAsHousehold(true);
        self::em()->flush();

        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], null, [], false));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertCount(1, $this->receipts(), 'it still goes to the named guest, whose link it is');
        $receipt = $this->receipts()[0];
        self::assertSame('Adaeze and Tobi’s wedding: your household is coming', $receipt->subject);
        self::assertStringContainsString("Dear Kwame Mensah,\n", $receipt->body);
        self::assertStringContainsString("Your household is coming. You are not.\n\nWho’s coming\nKwame Mensah · Not coming\nEsi Mensah · Coming", $receipt->body);
        self::assertStringNotContainsString('You are coming.', $receipt->body);
        self::assertStringContainsString('Your household is coming. You are not.', $receipt->html ?? '');
        self::assertStringContainsString('Who’s coming', $receipt->html ?? '');
        self::assertStringNotContainsString('Coming with you', $receipt->html ?? '');
    }

    #[Test]
    public function aRecordedReplyForAHouseholdComingWithoutItsNamedGuestSaysTheSame(): void
    {
        $kwame = $this->household();
        $host = $this->member('ada', SeededRole::Admin);
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], null, [], false), new RecordedReply($host, GuestReplyHow::InPerson, false));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        $receipt = $this->receipts()[0];
        self::assertSame('Adaeze and Tobi’s wedding: your household is coming', $receipt->subject);
        self::assertStringContainsString("Your household is coming. You are not.\n", $receipt->body);
        self::assertStringContainsString('recorded your answer.', $receipt->body);
        self::assertStringContainsString("Who’s coming\nKwame Mensah · Not coming", $receipt->body);
    }

    #[Test]
    public function aHouseholdWhoseNamedGuestIsComingKeepsTodaysWords(): void
    {
        $kwame = $this->household();
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], null, [], true));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        $receipt = $this->receipts()[0];
        self::assertSame('Adaeze and Tobi’s wedding: you’re coming', $receipt->subject);
        self::assertStringContainsString("You are coming.\n\nComing with you\nEsi Mensah · Coming", $receipt->body);
    }

    /** @return iterable<string, array{GuestReply, string, string}> */
    public static function householdNotComing(): iterable
    {
        yield 'not coming' => [GuestReply::NotComing, 'Adaeze and Tobi’s wedding: you’re not coming', 'You are not coming.'];
        yield 'not sure yet' => [GuestReply::Maybe, 'Adaeze and Tobi’s wedding: you’re not sure yet', 'You are not sure yet.'];
    }

    #[Test]
    #[DataProvider('householdNotComing')]
    public function aHouseholdThatWasComingWithoutItsNamedGuestThenSaysOtherwiseKeepsTodaysWords(GuestReply $reply, string $subject, string $answer): void
    {
        $kwame = $this->household();
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], null, [], false));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::at('2026-11-02 11:00');
        $this->reply($kwame, $reply);
        self::at('2026-11-02 11:05');
        self::runUntilIdle();

        self::assertCount(2, $this->receipts());
        $receipt = $this->receipts()[1];
        self::assertSame($subject, $receipt->subject);
        self::assertStringContainsString($answer . "\n", $receipt->body);
        self::assertStringNotContainsString('household is coming', $receipt->subject . $receipt->body . ($receipt->html ?? ''));
        self::assertStringNotContainsString('Who’s coming', $receipt->body . ($receipt->html ?? ''));
    }

    /** @return iterable<string, array{string, string, string, string}> */
    public static function chiefCaseWords(): iterable
    {
        yield 'es' => ['es', 'Adaeze and Tobi’s wedding: su hogar asistirá', 'Su hogar asistirá. Usted no.', 'Quién asistirá'];
        yield 'fr' => ['fr', "Adaeze and Tobi’s wedding\u{a0}: votre foyer vient", 'Votre foyer vient. Vous ne venez pas.', 'Qui vient'];
        yield 'pt' => ['pt', 'Adaeze and Tobi’s wedding: o seu agregado vai comparecer', 'O seu agregado vai comparecer. Você não.', 'Quem vai comparecer'];
    }

    #[Test]
    #[DataProvider('chiefCaseWords')]
    public function aHouseholdComingWithoutItsNamedGuestIsToldSoInTheirLanguage(string $locale, string $subject, string $answer, string $heading): void
    {
        $kwame = $this->household();
        $kwame->setLanguage($locale);
        self::em()->flush();
        self::service(GuestAnswers::class)->answer($kwame, GuestReply::Coming, new PageReply([], null, [], false));
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        $receipt = $this->receipts()[0];
        self::assertSame($subject, $receipt->subject);
        self::assertStringContainsString($answer . "\n\n" . $heading . "\n", $receipt->body);
        self::assertStringContainsString($heading, $receipt->html ?? '');
    }

    #[Test]
    public function aGuestWhoOptsOutWhileAReceiptWaitsGetsNothingAndTheRowSaysWhy(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:02');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Email, $kwame->getEmail() ?? '', GuestSuppressionReason::Unsubscribed);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertSame([], $this->receipts());
        self::assertSame([['not_sent', 'unsubscribed']], Vec\map($this->rows($kwame), static fn (array $row): array => [$row['state'], $row['reason']]));
    }

    #[Test]
    public function aGuestWithoutEmailGetsNothingAndEachReceiptLeavesARow(): void
    {
        $lucia = $this->guest('Lucía Ortega', null);
        $this->reply($lucia, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::at('2026-11-02 11:00');
        $this->reply($lucia, GuestReply::NotComing);
        self::at('2026-11-02 11:05');
        self::runUntilIdle();

        self::assertSame([], self::sender()->sent);
        self::assertSame([['not_sent', 'no_address'], ['not_sent', 'no_address']], Vec\map($this->rows($lucia), static fn (array $row): array => [$row['state'], $row['reason']]));
    }

    #[Test]
    public function aMemberWithoutGuestsManageIsSentNoReceiptRows(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        self::assertArrayNotHasKey('replyReceipts', self::service(GuestSerialiser::class)->details($kwame, contacts: false));
        self::assertCount(1, $this->rows($kwame));
    }

    #[Test]
    public function aRetriedJobSendsOnce(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $this->reply($kwame, GuestReply::Coming);
        self::sender()->failuresLeft = 1;
        self::at('2026-11-02 10:05');
        self::runUntilIdle();
        self::assertSame([], $this->receipts());
        self::assertSame([['queued', null]], Vec\map($this->rows($kwame), static fn (array $row): array => [$row['state'], $row['reason']]), 'Sending… while it waits for its retry.');

        self::at('2026-11-02 10:30');
        self::runUntilIdle();
        self::runUntilIdle();

        self::assertCount(1, $this->receipts());
        self::assertCount(1, $this->rows($kwame));
    }

    #[Test]
    public function itIsInTheGuestsLanguage(): void
    {
        $kwame = $this->guest('Kwame Mensah');
        $kwame->setLanguage('fr');
        self::em()->flush();
        $this->reply($kwame, GuestReply::Coming);
        self::at('2026-11-02 10:05');
        self::runUntilIdle();

        $body = $this->receipts()[0]->body;
        self::assertSame(self::service(TranslatorInterface::class)->trans('guest_message.notice.dear', ['greeting' => 'Kwame Mensah'], 'messages', 'fr'), Str\split($body, "\n")[0]);
        self::assertStringContainsString("Modifier ma réponse\u{a0}: http", $body, 'French puts a no-break space before the colon.');
        self::assertStringContainsString('samedi 19 déc. à 16:00', $body);
    }

    private function guest(string $name, ?string $email = 'kwame@example.test'): Guest
    {
        $guest = Guest::listed($this->event, $name, Str\lowercase($name), $email, null, null, Str\pad_right(Str\replace(Uuid::v4()->toBase58(), '1', 'x'), 43, 'a'), Uuid::v4()->toRfc4122());
        $guest->invite(GuestInvitationMethod::InPerson, self::now(), null);
        self::em()->persist($guest);
        self::em()->flush();

        return $guest;
    }

    private function household(): Guest
    {
        $kwame = $this->guest('Kwame Mensah');
        self::em()->persist(Guest::companionOf($kwame, 'Esi Mensah', 'esi mensah', 1, null));
        $kwame->inviteAsHousehold(true);
        self::em()->flush();

        return $kwame;
    }

    private function reply(Guest $guest, GuestReply $answer): void
    {
        self::service(GuestAnswers::class)->answer($guest, $answer);
        self::runUntilIdle();
    }

    private function record(Guest $guest, GuestReply $answer): void
    {
        $host = $this->member('ada', SeededRole::Admin);
        self::service(GuestAnswers::class)->answer($guest, $answer, null, new RecordedReply($host, GuestReplyHow::InPerson, false));
        self::runUntilIdle();
    }

    /**
     * @param list<string> $allergens
     * @param list<string> $codes     of $kind, besides the allergens
     */
    private static function needs(array $allergens, NeedKind $kind = NeedKind::Allergen, array $codes = []): GuestNeeds
    {
        $none = GuestNeeds::none();

        return new GuestNeeds([...$none->codes, NeedKind::Allergen->value => $allergens, ...(NeedKind::Allergen === $kind ? [] : [$kind->value => $codes])], $none->others, null);
    }

    /** @return list<RenderedNotification> */
    private function receipts(): array
    {
        $receipts = Vec\map(
            self::connection()->fetchFirstColumn('SELECT id FROM notification_deliveries WHERE type = :type', ['type' => ReplyReceipt::NAME]),
            static fn (mixed $id): string => Type\string()->coerce($id),
        );

        return Vec\values(Vec\map(
            Vec\filter(self::sender()->sent, static fn (array $sent): bool => Iter\contains($receipts, $sent['delivery'])),
            static fn (array $sent): RenderedNotification => $sent['notification'],
        ));
    }

    /** @return list<string> */
    private function subjects(): array
    {
        return Vec\map($this->receipts(), static fn (RenderedNotification $one): string => $one->subject);
    }

    /** @return list<array<string, mixed>> */
    private function rows(Guest $guest): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(self::service(GuestSerialiser::class)->details($guest, contacts: true)['replyReceipts'] ?? []);
    }

    private static function at(string $localTime): void
    {
        self::mockTime(new DateTimeImmutable($localTime, new DateTimeZone(self::ZONE))->setTimezone(new DateTimeZone('UTC')));
    }

    private static function now(): DateTimeImmutable
    {
        return self::service(ClockInterface::class)->now();
    }
}
