<?php

declare(strict_types=1);

namespace App\Tests\Unit\Messaging;

use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\MailStream;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Mailer\Bridge\Postmark\Transport\MessageStreamHeader;
use Symfony\Component\Mailer\Header\MetadataHeader;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Symfony\Component\Translation\Translator;
use Symfony\Component\Uid\Uuid;

final class EmailSenderTest extends TestCase
{
    #[Test]
    public function anUnsubscribeLinkIsOneHttpsUrlAndNoMailto(): void
    {
        $sent = null;
        $mailer = $this->createStub(MailerInterface::class);
        $mailer->method('send')->willReturnCallback(static function (RawMessage $message) use (&$sent): void {
            $sent = $message;
        });

        new EmailSender($mailer, 'hello@soirely.com', new MemberEmailHtml(new Translator('en')))->send(
            Uuid::v7(),
            new Recipient(NotificationAudienceKind::Guest, Uuid::v7(), 'Ada', 'en', 'ada@example.com'),
            NotificationCategory::Messages,
            new RenderedNotification('Hi', 'Body', unsubscribe: 'https://soirely.com/unsubscribe/abc'),
        );

        self::assertInstanceOf(Email::class, $sent);
        self::assertSame('<https://soirely.com/unsubscribe/abc>', $sent->getHeaders()->get('List-Unsubscribe')?->getBodyAsString());
        self::assertSame('List-Unsubscribe=One-Click', $sent->getHeaders()->get('List-Unsubscribe-Post')?->getBodyAsString());
    }

    /** @return iterable<string, array{NotificationAudienceKind, bool, MailStream}> */
    public static function streams(): iterable
    {
        yield 'a code to a person' => [NotificationAudienceKind::Person, true, MailStream::Account];
        yield 'an account email to a member' => [NotificationAudienceKind::Member, true, MailStream::Account];
        yield 'a notice to a member' => [NotificationAudienceKind::Member, false, MailStream::Notifications];
        yield 'a notice to staff' => [NotificationAudienceKind::Staff, false, MailStream::Notifications];
        yield 'a notice to a person' => [NotificationAudienceKind::Person, false, MailStream::Notifications];
        yield 'an invitation to a guest' => [NotificationAudienceKind::Guest, false, MailStream::Guests];
    }

    #[Test]
    #[DataProvider('streams')]
    public function eachEmailGoesOnItsStreamAndCarriesItsDelivery(NotificationAudienceKind $kind, bool $accountMail, MailStream $stream): void
    {
        $sent = null;
        $mailer = $this->createStub(MailerInterface::class);
        $mailer->method('send')->willReturnCallback(static function (RawMessage $message) use (&$sent): void {
            $sent = $message;
        });
        $deliveryId = Uuid::v7();

        new EmailSender($mailer, 'hello@soirely.com', new MemberEmailHtml(new Translator('en')))->send(
            $deliveryId,
            new Recipient($kind, Uuid::v7(), 'Ada', 'en', 'ada@example.com'),
            NotificationCategory::AccountSecurity,
            new RenderedNotification('Hi', 'Body', accountMail: $accountMail),
        );

        self::assertInstanceOf(Email::class, $sent);
        $streamHeader = $sent->getHeaders()->get('X-PM-Message-Stream');
        self::assertInstanceOf(MessageStreamHeader::class, $streamHeader);
        self::assertSame($stream->value, $streamHeader->getBodyAsString());
        $metadata = $sent->getHeaders()->get('X-Metadata-delivery');
        self::assertInstanceOf(MetadataHeader::class, $metadata);
        self::assertSame('delivery', $metadata->getKey());
        self::assertSame($deliveryId->toRfc4122(), $metadata->getBodyAsString());
    }
}
