<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Audit\Auditor;
use App\Entity\Consultation;
use App\Entity\Enquiry;
use App\Entity\EnquiryNote;
use App\Enum\Actor;
use App\Enum\EnquiryStatus;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psr\Clock\ClockInterface;

/** GDPR Art. 5(1)(e) on an enquiry (sc-31235): a Lost or an Open one unchanged for 12 months, and with no consultation started in them or still to come (sc-31228), loses its client's details, on every plan. A Won one is its event's to keep. */
final readonly class EnquiryRetention
{
    public const string ERASED = 'enquiry.erased';
    public const string ACTOR = 'Retention: 12 months';

    private const string KEPT_FOR = '+12 months';
    private const string WARNED_FOR = '-30 days';
    private const int BATCH = 200;
    /** config/crontab runs the job at this time, UTC; the day an enquiry is promised is the first run at or after it falls due. */
    private const string RUNS_AT = '03:54';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** @return int how many were erased; safe to run again, since an erased enquiry is never picked twice */
    public function eraseDue(): int
    {
        $now = $this->clock->now();
        $erased = 0;

        do {
            $due = $this->due($now);

            foreach ($due as $enquiry) {
                $this->entityManager->createQueryBuilder()
                    ->delete(EnquiryNote::class, 'n')
                    ->where('n.enquiry = :enquiry')
                    ->setParameter('enquiry', $enquiry)
                    ->getQuery()
                    ->execute();
                $this->entityManager->createQueryBuilder()
                    ->update(Consultation::class, 'c')
                    ->set('c.where', 'NULL')
                    ->set('c.link', 'NULL')
                    ->set('c.bookedWhere', 'NULL')
                    ->set('c.bookedLink', 'NULL')
                    ->set('c.changedAt', ':now')
                    ->set('c.sequence', 'c.sequence + 1')
                    ->where('c.enquiry = :enquiry')
                    ->andWhere('c.where IS NOT NULL OR c.link IS NOT NULL OR c.bookedWhere IS NOT NULL OR c.bookedLink IS NOT NULL')
                    ->setParameter('enquiry', $enquiry)
                    ->setParameter('now', $now, Types::DATETIME_IMMUTABLE)
                    ->getQuery()
                    ->execute();
                $enquiry->erase($now);
                $this->auditor->record(self::ERASED, 'Enquiry', $enquiry->getId(), Actor::System, null, self::ACTOR, occurredAt: $now);
            }

            $this->entityManager->flush();
            $erased += Iter\count($due);
        } while (self::BATCH === Iter\count($due));

        return $erased;
    }

    /** The day an Open enquiry's details go, from 30 days before it; null for any other, and before then. */
    public function warnsOf(Enquiry $enquiry, DateTimeZone $zone): ?DateTimeImmutable
    {
        if (EnquiryStatus::Open !== $enquiry->getStatus() || null !== $enquiry->getErasedAt()) {
            return null;
        }

        $changedAt = $enquiry->getChangedAt();
        $consultedAt = $enquiry->getLastConsultationAt();
        $from = null !== $consultedAt && $consultedAt > $changedAt ? $consultedAt : $changedAt;
        $dueAt = $from->setTimezone(new DateTimeZone('UTC'))->modify(self::KEPT_FOR);
        if ($this->clock->now() < $dueAt->modify(self::WARNED_FOR)) {
            return null;
        }

        $runAt = $dueAt->modify(self::RUNS_AT);

        return ($runAt < $dueAt ? $runAt->modify('+1 day') : $runAt)->setTimezone($zone);
    }

    /** @return list<Enquiry> */
    private function due(DateTimeImmutable $now): array
    {
        return Type\vec(Type\instance_of(Enquiry::class))->coerce(
            $this->entityManager->createQueryBuilder()
                ->select('e')
                ->from(Enquiry::class, 'e')
                ->where('e.erasedAt IS NULL')
                ->andWhere('e.status IN (:statuses)')
                ->andWhere('e.changedAt <= :before')
                ->andWhere('e.lastConsultationAt IS NULL OR e.lastConsultationAt <= :before')
                ->setParameter('statuses', [EnquiryStatus::Open->value, EnquiryStatus::Lost->value])
                ->setParameter('before', $now->modify('-12 months'), Types::DATETIME_IMMUTABLE)
                ->orderBy('e.changedAt')
                ->setMaxResults(self::BATCH)
                ->getQuery()
                ->getResult(),
        );
    }
}
