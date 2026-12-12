<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\MessagesStop;
use App\Domain\Messaging\NotificationRegistry;
use App\Domain\RunOfShow\Cue\Texts\CueCorrectionNotice;
use App\Domain\RunOfShow\Cue\Texts\CueTextNotice;
use App\Domain\Staff\Link\Text\StaffLinkTextNotice;
use App\Domain\Staff\ShiftNotice\ShiftReminderNotice;
use App\Enum\AccountMail;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Tests\FunctionalTestCase;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Vec;

/** What a stop of an organisation's messages holds back, over every registered type (sc-156159). */
final class MessagesStopCoversTest extends FunctionalTestCase
{
    private const array SPEAKING = [NotificationChannel::Email, NotificationChannel::Sms, NotificationChannel::WhatsApp];

    #[Test]
    public function theStopHoldsBackEveryMessageToItsGuestsAndToThePeopleOnItsStaffByEmailTextOrWhatsApp(): void
    {
        $registry = self::service(NotificationRegistry::class);
        $staffOrGuests = Vec\filter($registry->types(), static fn ($type): bool => Iter\contains([NotificationAudienceKind::Guest, NotificationAudienceKind::Staff], $type->audienceKind()));

        self::assertContains(ShiftReminderNotice::NAME, Vec\map($staffOrGuests, static fn ($type): string => $type->name()));

        foreach ($staffOrGuests as $type) {
            foreach ($type->channels() as $channel) {
                self::assertSame(Iter\contains(self::SPEAKING, $channel), MessagesStop::covers($type, $channel), "{$type->name()} by {$channel->value}");
            }
        }
    }

    #[Test]
    public function theStopHoldsBackEveryMessageToOnePersonOtherThanAMembersOwnMailByEmailTextOrWhatsApp(): void
    {
        $registry = self::service(NotificationRegistry::class);
        $ownMail = Vec\map(Vec\filter(AccountMail::cases(), static fn (AccountMail $mail): bool => AccountMail::Invitation !== $mail), static fn (AccountMail $mail): string => $mail->typeName());
        $toOnePerson = Vec\filter($registry->types(), static fn ($type): bool => NotificationAudienceKind::Person === $type->audienceKind() && !Iter\contains($ownMail, $type->name()));
        $names = Vec\map($toOnePerson, static fn ($type): string => $type->name());

        foreach ([CueTextNotice::NAME, CueCorrectionNotice::NAME, StaffLinkTextNotice::NAME, AccountMail::Invitation->typeName()] as $name) {
            self::assertContains($name, $names);
        }

        foreach ($toOnePerson as $type) {
            foreach ($type->channels() as $channel) {
                self::assertSame(Iter\contains(self::SPEAKING, $channel), MessagesStop::covers($type, $channel), "{$type->name()} by {$channel->value}");
            }
        }
    }

    #[Test]
    public function theseStillGoAMembersOwnMailWhatTheOrganisationTellsItsMembersAndEveryPush(): void
    {
        $registry = self::service(NotificationRegistry::class);
        $ownMail = Vec\filter(AccountMail::cases(), static fn (AccountMail $mail): bool => AccountMail::Invitation !== $mail);

        foreach ($ownMail as $mail) {
            self::assertFalse(MessagesStop::covers($registry->type($mail->typeName()), NotificationChannel::Email), $mail->typeName());
        }

        $toMembers = Vec\filter($registry->types(), static fn ($type): bool => NotificationAudienceKind::Member === $type->audienceKind());
        self::assertNotEmpty($toMembers);

        foreach ($toMembers as $type) {
            foreach (NotificationChannel::cases() as $channel) {
                self::assertFalse(MessagesStop::covers($type, $channel), "{$type->name()} by {$channel->value}");
            }
        }

        foreach ($registry->types() as $type) {
            self::assertFalse(MessagesStop::covers($type, NotificationChannel::Push), $type->name());
            self::assertFalse(MessagesStop::covers($type, NotificationChannel::InApp), $type->name());
        }
    }
}
