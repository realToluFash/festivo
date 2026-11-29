<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Event\Model\ReplyDeadline;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Domain\Menu\Pick\GuestMenu;
use App\Domain\Messaging\Interfaces\AnswersOwedInterface;
use App\Domain\Messaging\Interfaces\MealsNotChosenInterface;
use App\Entity\Event;
use App\Enum\AnswerDue;
use App\Enum\GuestReply;
use App\Enum\PicksCloseSource;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Vec;

/** What each guest on the list still owes as things stand (sc-3974): the reply, while they have none; the ask, while they are Not sure yet; names, while a place coming with them has none; meals, while a course that asks is unanswered for someone in their party. Replies closed early owe nothing for them. */
final readonly class AnswersOwed implements AnswersOwedInterface
{
    public function __construct(
        private GuestRepository $guestRepository,
        private MealsNotChosenInterface $mealsNotChosen,
        private GuestMenu $guestMenu,
    ) {
    }

    public function owed(Event $event, DateTimeImmutable $now): array
    {
        $owed = [];
        $open = !(ReplyDeadline::of($event)?->passedAt($now) ?? false);

        foreach ($this->guestRepository->findOnList($event) as $person) {
            $host = $person->getHost();

            if (null === $host) {
                if (!$open || $person->isRemoved() || $person->isWalkIn() || !$person->isInvited()) {
                    continue;
                }

                $reply = $person->getReply() ?? GuestReply::NoReply;

                if (GuestReply::NoReply === $reply) {
                    $owed[$person->getId()->toRfc4122()][] = AnswerDue::Reply;
                } elseif (GuestReply::Maybe === $reply) {
                    $owed[$person->getId()->toRfc4122()][] = AnswerDue::NotSure;
                }

                continue;
            }

            if ($open && null === $person->getFullName() && HeadcountCalculator::isComing($person)) {
                $owed[$host->getId()->toRfc4122()][] = AnswerDue::Names;
            }
        }

        foreach ($this->mealsNotChosen->people($event) as $person) {
            $lead = $person->getHost() ?? $person;

            if (!$lead->isRemoved() && !$lead->isWalkIn()) {
                $owed[$lead->getId()->toRfc4122()][] = AnswerDue::Meals;
            }
        }

        return Dict\map($owed, AnswerDue::ordered(...));
    }

    /** @return list<string> each day a course that asks closes, in the event's zone; a course closing only at the event's start has no date of its own */
    public function picksClose(Event $event): array
    {
        $zone = new DateTimeZone($event->getTimeZone());
        $days = [];

        foreach ($this->guestMenu->menu($event) as $course) {
            if (PicksCloseSource::Start->value !== $course['picksClose']['source']) {
                $days[] = new DateTimeImmutable($course['picksClose']['at'])->setTimezone($zone)->format('Y-m-d');
            }
        }

        return Vec\sort(Vec\unique($days));
    }
}
