<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Interfaces\AutomaticSendsInterface;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Entity\Event;
use Psl\Type;
use Psl\Vec;

/** Every automatic send Messages lists: each day's Reminders to answer (sc-3974) and the event's Before you come (sc-4329), newest first. */
final readonly class AutomaticSends implements AutomaticSendsInterface
{
    public function __construct(
        private AnswerReminderSends $answerReminderSends,
        private BeforeYouComeSends $beforeYouComeSends,
    ) {
    }

    public function list(Event $event): array
    {
        return Vec\reverse(Vec\sort_by(
            [...$this->answerReminderSends->list($event), ...$this->beforeYouComeSends->list($event)],
            static fn (array $send): string => Type\string()->coerce($send['sentAt']),
        ));
    }

    public function nameOf(string $notificationType): ?string
    {
        return BeforeYouCome::NAME === $notificationType ? BeforeYouComeSends::NAME : $this->answerReminderSends->nameOf($notificationType);
    }

    public function details(Event $event, string $day, bool $addresses): ?array
    {
        return BeforeYouComeNoticeInterface::ID === $day ? $this->beforeYouComeSends->details($event, $addresses) : $this->answerReminderSends->details($event, $day, $addresses);
    }
}
