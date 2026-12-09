<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Consultation;
use App\Entity\User;
use DateTimeInterface;
use Psr\Clock\ClockInterface;

/** Tells whoever leads a consultation what someone else did to it, and reminds them an hour before it starts (sc-31228). Written through the caller's transaction. */
final readonly class ConsultationNotices
{
    public const string REMINDER_AHEAD = '-60 minutes';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private ClockInterface $clock,
    ) {
    }

    public function given(Consultation $consultation, User $by): void
    {
        $this->tell($consultation, $by, ConsultationNotice::GIVEN);
    }

    public function moved(Consultation $consultation, User $by): void
    {
        $this->tell($consultation, $by, ConsultationNotice::MOVED);
    }

    public function cancelled(Consultation $consultation, User $by): void
    {
        $this->tell($consultation, $by, ConsultationNotice::CANCELLED);
    }

    /** Puts its one reminder at its start as it now is, for whoever now leads it; none when it is cancelled, led by nobody, or starts within the hour. */
    public function remind(Consultation $consultation): void
    {
        $key = ConsultationReminder::key($consultation);
        $leader = $consultation->getLedBy()?->getUser();
        $dueAt = $consultation->getStartsAt()->modify(self::REMINDER_AHEAD);

        if (null === $leader || $consultation->isCancelled() || $dueAt <= $this->clock->now()) {
            $this->notificationScheduler->cancel($key);

            return;
        }

        $this->notificationScheduler->schedule(
            ConsultationReminder::NAME,
            $key,
            $consultation->getId()->toRfc4122(),
            Trigger::at($dueAt),
            Audience::members($consultation->getEnquiry()->getOrganisation()->getId(), [$leader->getId()]),
            ConsultationReminder::payload($consultation, $leader),
        );
    }

    private function tell(Consultation $consultation, User $by, string $kind): void
    {
        $leader = $consultation->getLedBy()?->getUser();

        if (null === $leader || $leader->getId()->equals($by->getId())) {
            return;
        }

        $now = $this->clock->now();
        $source = $consultation->getId()->toRfc4122();
        $this->notificationScheduler->schedule(
            ConsultationNotice::NAME,
            ConsultationNotice::NAME . ':' . $kind . ':' . $source . ':' . $now->format(DateTimeInterface::RFC3339_EXTENDED),
            $source,
            Trigger::at($now),
            Audience::members($consultation->getEnquiry()->getOrganisation()->getId(), [$leader->getId()]),
            ConsultationNotice::payload($consultation, $kind, $by, $leader),
        );
    }
}
