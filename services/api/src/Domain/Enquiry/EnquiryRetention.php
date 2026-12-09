<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Audit\Auditor;
use App\Entity\Enquiry;
use App\Entity\EnquiryNote;
use App\Enum\Actor;
use App\Enum\EnquiryStatus;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Clock\ClockInterface;

/** GDPR Art. 5(1)(e) on an enquiry (sc-31235): a Lost or an Open one unchanged for 12 months loses its client's details, on every plan. A Won one is its event's to keep. */
final readonly class EnquiryRetention
{
    public const string ERASED = 'enquiry.erased';
    public const string ACTOR = 'Retention: 12 months';

    private const string KEPT_FOR = '+12 months';
    private const string WARNED_FOR = '-30 days';
    private const int BATCH = 200;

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
                $enquiry->erase($now);
                $this->auditor->record(self::ERASED, 'Enquiry', $enquiry->getId(), Actor::System, null, self::ACTOR, occurredAt: $now);
            }

            $this->entityManager->flush();
            $erased += \count($due);
        } while (self::BATCH === \count($due));

        return $erased;
    }

    /** The day an Open enquiry's details go, from 30 days before it; null for any other, and before then. */
    public function warnsOf(Enquiry $enquiry, DateTimeZone $zone): ?DateTimeImmutable
    {
        if (EnquiryStatus::Open !== $enquiry->getStatus() || null !== $enquiry->getErasedAt()) {
            return null;
        }

        $erasesAt = $enquiry->getChangedAt()->modify(self::KEPT_FOR);

        return $this->clock->now() >= $erasesAt->modify(self::WARNED_FOR) ? $erasesAt->setTimezone($zone) : null;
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
                ->setParameter('statuses', [EnquiryStatus::Open->value, EnquiryStatus::Lost->value])
                ->setParameter('before', $now->modify('-12 months'), Types::DATETIME_IMMUTABLE)
                ->orderBy('e.changedAt')
                ->addOrderBy('e.id')
                ->setMaxResults(self::BATCH)
                ->getQuery()
                ->getResult(),
        );
    }
}
