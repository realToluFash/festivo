<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\PaidTextInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use App\Enum\WhatsAppCategory;
use DateTimeImmutable;
use Psl\Type;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;
use Throwable;

final readonly class WhatsAppTapNotice implements NotificationTypeInterface, PaidTextInterface, UsageLineInterface
{
    public const string NAME = 'guest.whatsappTapNotice';

    public function __construct(private WhatsAppSenderInterface $sender, private LoggerInterface $logger)
    {
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Guest;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Messages;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Urgent;
    }

    public function channels(): array
    {
        return [NotificationChannel::WhatsApp];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::ClockedIn;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return $dueAt->modify('+24 hours');
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    public function reachesSuppressed(): bool
    {
        return false;
    }

    public function isGuestMessage(): bool
    {
        return true;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return true;
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        return new RenderedNotification('', Type\string()->coerce($payloads[0]['text']), whatsAppSession: true, whatsAppRate: WhatsAppCategory::Utility);
    }

    public function releaseAt(array $payload, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        return null;
    }

    public function waitsForCredits(): bool
    {
        return false;
    }

    public function usageLine(array $payload): UsageLine
    {
        return UsageLine::Guests;
    }

    /**
     * A confirmation of an invitation's tap may draw on Soirely's subsidy when the host's credits run out (sc-46367); a reminder's never does (sc-187551).
     *
     * @param array<string, mixed> $payload
     */
    public function mayBeSubsidised(array $payload): bool
    {
        return true !== ($payload['reminder'] ?? false);
    }

    /** @param array<string, mixed> $payload */
    public function markTapRead(array $payload): void
    {
        try {
            $this->sender->markRead(Type\string()->coerce($payload['tap']));
        } catch (Throwable $error) {
            $this->logger->warning('Could not mark a WhatsApp answer as read.', ['exception_class' => $error::class]);
        }
    }
}
