<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reply;

use App\Domain\Guest\GuestListPublisher;
use App\Domain\Guest\Reminder\AnswerReminders;
use App\Domain\Guest\Reminder\AskAgainDates;
use App\Entity\Guest;
use App\Enum\AskAgain;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** When a Not sure yet guest is asked again (sc-1363): chosen once on their page, sent by Reminders to answer on that day, and changed only by answering. */
final readonly class GuestAskAgain
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private GuestAnswers $guestAnswers,
        private AnswerReminders $answerReminders,
        private GuestListPublisher $guestListPublisher,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** Refused 409 by the event's phase, 409 `reply_changed` once the reply is no longer Not sure yet, and 422 for an option not offered now; the last save is the one ask. */
    public function choose(Guest $guest, string $key): void
    {
        $this->entityManager->wrapInTransaction(function () use ($guest, $key): void {
            $this->entityManager->refresh($guest, LockMode::PESSIMISTIC_WRITE);
            $this->guestAnswers->refuseByPhase($guest);

            if (GuestReply::Maybe !== $guest->getReply()) {
                throw new ApiException(ErrorCode::ReplyChanged, 'guest.reply_changed');
            }

            $now = $this->clock->now();
            $option = ($this->choosable($guest, $now) ? AskAgainDates::offered($guest, $key, $now) : null) ?? throw ApiException::validation([[
                'propertyPath' => 'when',
                'message' => $this->translator->trans('validation.guest_ask_again_unoffered'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);

            $guest->askAgain(null === $option['on'] ? null : new DateTimeImmutable($option['on']));
            $this->entityManager->flush();
            $this->answerReminders->plan($guest->getEvent());
        });

        $this->guestListPublisher->publish($guest->getEvent());
    }

    /** Nothing chosen, Don't ask me again, or a day not yet asked; an ask that has gone or was too late is never armed again. */
    private function choosable(Guest $guest, DateTimeImmutable $now): bool
    {
        return match ($guest->getAskAgain()) {
            null, AskAgain::Never => true,
            AskAgain::On => !AskAgainDates::asked($guest, $now),
            AskAgain::TooLate => false,
        };
    }

    /** @return ?array{state: string, on: ?string, options: list<array{key: string, on: ?string}>, replyBy: bool} null unless Not sure yet with answers open */
    public function page(Guest $guest): ?array
    {
        if (GuestReply::Maybe !== $guest->getReply() || !$this->guestAnswers->open($guest)) {
            return null;
        }

        $now = $this->clock->now();
        $on = $guest->getAskAgainOn()?->format('Y-m-d');
        $options = null === $guest->getAskAgain() ? AskAgainDates::offer($guest, $now) : [];
        $state = match ($guest->getAskAgain()) {
            null => [] === $options ? 'none' : 'question',
            AskAgain::Never => 'wont',
            AskAgain::On => AskAgainDates::asked($guest, $now) ? 'none' : 'will',
            AskAgain::TooLate => 'none',
        };

        return ['state' => $state, 'on' => 'will' === $state ? $on : null, 'options' => $options, 'replyBy' => null !== AskAgainDates::replyBy($guest)];
    }

    /** @return ?array{kind: string, on?: string} the host's line; null as without the ask, Not sent: too late included */
    public static function host(Guest $guest, DateTimeImmutable $now): ?array
    {
        $on = $guest->getAskAgainOn()?->format('Y-m-d');

        return match (true) {
            GuestReply::Maybe !== $guest->getReply() => null,
            AskAgain::Never === $guest->getAskAgain() => ['kind' => 'wont'],
            AskAgain::On === $guest->getAskAgain() && null !== $on => ['kind' => AskAgainDates::asked($guest, $now) ? 'asked' : 'will', 'on' => $on],
            default => null,
        };
    }
}
