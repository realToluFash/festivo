<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Consultation;
use App\Entity\User;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Tells whoever leads a consultation what someone else did to it, and reminds them an hour before it starts (sc-31228). Written through the caller's transaction. */
final readonly class ConsultationNotices
{
    public const string REMINDER_AHEAD = '-60 minutes';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private Connection $connection,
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

    /** Puts its one reminder at its start as it now is, for whoever now leads it; none when it is cancelled, led by nobody, or starts within the hour. Its source names the start, so a reminder already sent for an earlier start does not stop this one. */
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
            $consultation->getId()->toRfc4122() . '@' . $consultation->getStartsAt()->getTimestamp(),
            Trigger::at($dueAt),
            Audience::members($consultation->getOrganisation()->getId(), [$leader->getId()]),
            ConsultationReminder::payload($consultation, $leader),
        );
    }

    /**
     * Their enquiry is being deleted (sc-152344): every bell item about them goes from every bell, read or not, rather than keeping the client's name for the bell's 90 days. A push or email already sent stays where it went.
     *
     * @param list<Consultation> $consultations
     */
    public function takeFromBells(array $consultations): void
    {
        if ([] === $consultations) {
            return;
        }

        $this->connection->executeStatement(
            <<<'SQL'
                DELETE FROM notification_items i
                USING notification_deliveries d, scheduled_notifications s
                WHERE i.id = d.id
                  AND s.id = d.scheduled_notification_id
                  AND s.organisation_id = :organisation
                  AND s.type IN (:types)
                  AND s.payload ->> 'consultationId' IN (:consultations)
                SQL,
            [
                'organisation' => $consultations[0]->getOrganisation()->getId()->toRfc4122(),
                'types' => [ConsultationNotice::NAME, ConsultationReminder::NAME],
                'consultations' => Vec\map($consultations, static fn (Consultation $consultation): string => $consultation->getId()->toRfc4122()),
            ],
            ['types' => ArrayParameterType::STRING, 'consultations' => ArrayParameterType::STRING],
        );
    }

    /** Each notice is its own source, one per change: deliveries are unique per source, so one shared with the consultation would drop every notice after the first. */
    private function tell(Consultation $consultation, User $by, string $kind): void
    {
        $leader = $consultation->getLedBy()?->getUser();

        if (null === $leader || $leader->getId()->equals($by->getId())) {
            return;
        }

        $source = $consultation->getId()->toRfc4122() . ':' . $kind . ':' . $consultation->getSequence();
        $this->notificationScheduler->schedule(
            ConsultationNotice::NAME,
            ConsultationNotice::NAME . ':' . $source,
            $source,
            Trigger::at($this->clock->now()),
            Audience::members($consultation->getOrganisation()->getId(), [$leader->getId()]),
            ConsultationNotice::payload($consultation, $kind, $by, $leader),
        );
    }
}
