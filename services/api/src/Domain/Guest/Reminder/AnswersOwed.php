<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Event\Model\ReplyDeadline;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Domain\Menu\Pick\GuestMenu;
use App\Domain\Messaging\Interfaces\AnswersOwedInterface;
use App\Domain\Messaging\Interfaces\MealsNotChosenInterface;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\AnswerDue;
use App\Enum\AskAgain;
use App\Enum\GuestReply;
use App\Enum\PicksCloseSource;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** What each guest on the list still owes as things stand (sc-3974): the reply, while they have none; the ask, while they are Not sure yet and chose no day of their own or one that went to them on no channel, and on the day they chose until it has gone on every channel it waits for (sc-1363); names, while a place coming with them has none; meals, while a course still open is unanswered for someone in their party. Replies closed early owe nothing for them, and nor does a course whose picks have closed. */
final readonly class AnswersOwed implements AnswersOwedInterface
{
    public function __construct(
        private GuestRepository $guestRepository,
        private MealsNotChosenInterface $mealsNotChosen,
        private GuestMenu $guestMenu,
        private AskAgainSends $askAgainSends,
    ) {
    }

    public function owed(Event $event, DateTimeImmutable $now): array
    {
        $owed = [];
        $open = !(ReplyDeadline::of($event)?->passedAt($now) ?? false);
        $today = AskAgainDates::today($event, $now);
        $sends = $this->askAgainSends->of($event, $now);

        foreach ($this->guestRepository->findOnList($event) as $person) {
            $host = $person->getHost();

            if (null === $host) {
                if ($person->isRemoved() || $person->isErased() || $person->isWalkIn() || !$person->isInvited()) {
                    continue;
                }

                $reply = $person->getReply() ?? GuestReply::NoReply;
                $send = $sends[$person->getId()->toRfc4122()] ?? null;
                $ask = AskAgainSends::notSent($send) ? null : $person->getAskAgain();
                $due = match (true) {
                    GuestReply::Maybe === $reply && AskAgain::On === $ask && self::stillAsking($person, $today, $send) => ($open || null !== $person->getRepliesReopenedAt()) ? AnswerDue::AskAgain : null,
                    !$open => null,
                    GuestReply::NoReply === $reply => AnswerDue::Reply,
                    GuestReply::Maybe === $reply && !Iter\contains([AskAgain::On, AskAgain::Never], $ask) => AnswerDue::NotSure,
                    default => null,
                };

                if (null !== $due) {
                    $owed[$person->getId()->toRfc4122()][] = $due;
                }

                continue;
            }

            if ($open && null === $person->getFullName() && HeadcountCalculator::isComing($person)) {
                $owed[$host->getId()->toRfc4122()][] = AnswerDue::Names;
            }
        }

        foreach ($this->mealsNotChosen->stillOpen($event, $now) as ['person' => $person]) {
            $lead = $person->getHost() ?? $person;

            if (!$lead->isRemoved() && !$lead->isWalkIn()) {
                $owed[$lead->getId()->toRfc4122()][] = AnswerDue::Meals;
            }
        }

        return Dict\map($owed, AnswerDue::ordered(...));
    }

    /**
     * The guest's own day is the only one their Not sure yet is asked on: that day, and after it while one of its channels still waits; a reopened guest may still be asked after Reply by.
     *
     * @param ?array{sent: bool, pending: bool} $send
     */
    private static function stillAsking(Guest $guest, string $today, ?array $send): bool
    {
        return $today === $guest->getAskAgainOn()?->format('Y-m-d') || true === ($send['pending'] ?? false);
    }

    /** @return array<string, DateTimeImmutable> by the id of the guest on the list, when the soonest course still open that their party owes closes */
    public function mealsBy(Event $event, DateTimeImmutable $now): array
    {
        $by = [];

        foreach ($this->mealsNotChosen->stillOpen($event, $now) as $one) {
            $lead = ($one['person']->getHost() ?? $one['person'])->getId()->toRfc4122();
            $by[$lead] = isset($by[$lead]) && $by[$lead] < $one['by'] ? $by[$lead] : $one['by'];
        }

        return $by;
    }

    /** @return array<string, string> by course id, the day each course that asks closes, in the event's zone; a course closing only at the event's start has no date of its own */
    public function picksClose(Event $event): array
    {
        $zone = new DateTimeZone($event->getTimeZone());
        $days = [];

        foreach ($this->guestMenu->menu($event) as $course) {
            if (PicksCloseSource::Start->value !== $course['picksClose']['source']) {
                $days[$course['id']] = new DateTimeImmutable($course['picksClose']['at'])->setTimezone($zone)->format('Y-m-d');
            }
        }

        return $days;
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return list<AnswerDue> what the day asks for as things stand: with the switch off, only the guests' own days (sc-1363)
     */
    public static function asked(Event $event, array $payload): array
    {
        $dues = Vec\map(Type\vec(Type\string())->coerce($payload['dues'] ?? []), AnswerDue::from(...));

        return $event->remindsGuestsToAnswer() ? $dues : Vec\filter($dues, static fn (AnswerDue $due): bool => AnswerDue::AskAgain === $due);
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return list<AnswerDue> what the guest owes now of what the day asks for, a day they chose worded as any Not sure yet ask and only on its own day's send
     */
    public function onDay(Event $event, Guest $guest, array $payload, DateTimeImmutable $now): array
    {
        $asked = self::asked($event, $payload);
        $owed = $this->owed($event, $now)[$guest->getId()->toRfc4122()] ?? [];
        $theirDay = $guest->getAskAgainOn()?->format('Y-m-d') === ($payload['day'] ?? null);

        return AnswerDue::ordered(Vec\map(
            Vec\filter($owed, static fn (AnswerDue $due): bool => Iter\contains($asked, $due) && (AnswerDue::AskAgain !== $due || $theirDay)),
            static fn (AnswerDue $due): AnswerDue => AnswerDue::AskAgain === $due ? AnswerDue::NotSure : $due,
        ));
    }
}
