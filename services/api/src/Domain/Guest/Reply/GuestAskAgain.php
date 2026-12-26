<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reply;

use App\Audit\Auditor;
use App\Domain\Guest\GuestListPublisher;
use App\Domain\Guest\Reminder\AnswerReminders;
use App\Domain\Guest\Reminder\AskAgainDates;
use App\Domain\Guest\Reminder\AskAgainSends;
use App\Entity\Guest;
use App\Enum\AskAgain;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Http\Exception\ApiException;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** When a Not sure yet guest is asked again (sc-1363): chosen once on their page, sent by Reminders to answer on that day, and changed only by answering. */
final readonly class GuestAskAgain
{
    public const string CHOSEN = 'guest.ask_again_chosen';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private GuestRepository $guestRepository,
        private GuestAnswers $guestAnswers,
        private AnswerReminders $answerReminders,
        private GuestListPublisher $guestListPublisher,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** Refused 409 by the event's phase, 409 `reply_changed` once the reply is no longer Not sure yet, and 422 for an option not offered now or whose day has moved since the page showed `$on`; the last save is the one ask, audited as the guest's answer is when it changes the choice. */
    public function choose(Guest $guest, string $key, ?string $on): void
    {
        $this->entityManager->wrapInTransaction(function () use ($guest, $key, $on): void {
            $this->guestRepository->holdEventOf($guest->getId());
            $this->entityManager->refresh($guest, LockMode::PESSIMISTIC_WRITE);
            $this->guestAnswers->refuseByPhase($guest);

            if (GuestReply::Maybe !== $guest->getReply()) {
                throw new ApiException(ErrorCode::ReplyChanged, 'guest.reply_changed');
            }

            $now = $this->clock->now();
            $option = $this->choosable($guest, $now) ? AskAgainDates::offered($guest, $key, $now) : null;

            if (null === $option || $option['on'] !== $on) {
                throw ApiException::validation([[
                    'propertyPath' => 'when',
                    'message' => $this->translator->trans('validation.guest_ask_again_unoffered'),
                    'code' => ErrorCode::ValidationFailed->value,
                ]]);
            }

            $before = self::choice($guest);
            $guest->askAgain(null === $option['on'] ? null : new DateTimeImmutable($option['on']));
            $after = self::choice($guest);

            if ($before !== $after) {
                $this->auditor->record(self::CHOSEN, 'Guest', $guest->getId(), changes: ['askAgain' => [$before, $after]]);
            }

            $this->entityManager->flush();
            $this->answerReminders->plan($guest->getEvent());
        });

        $this->guestListPublisher->publish($guest->getEvent());
    }

    private static function choice(Guest $guest): ?string
    {
        return match ($guest->getAskAgain()) {
            null => null,
            AskAgain::Never => AskAgain::Never->value,
            AskAgain::On, AskAgain::TooLate => $guest->getAskAgainOn()?->format('Y-m-d'),
        };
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

    /**
     * The host's line follows the send, never the clock alone: asked once it went on any channel, will be asked until then, and as without the ask once it went on none or a date move ruled it out.
     *
     * @param ?array{sent: bool, pending: bool} $send its day's send, once that day's 10:00 has come
     *
     * @return ?array{kind: string, on?: string}
     */
    public static function host(Guest $guest, ?array $send): ?array
    {
        $on = $guest->getAskAgainOn()?->format('Y-m-d');

        return match (true) {
            GuestReply::Maybe !== $guest->getReply() => null,
            AskAgain::Never === $guest->getAskAgain() => ['kind' => 'wont'],
            AskAgain::On === $guest->getAskAgain() && null !== $on && !AskAgainSends::notSent($send) => ['kind' => true === ($send['sent'] ?? false) ? 'asked' : 'will', 'on' => $on],
            default => null,
        };
    }
}
