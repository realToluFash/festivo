<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Entity\Consultation;
use App\Entity\ConsultationTelling;
use App\Entity\Enquiry;
use App\Enum\ConsultationTellWay;
use App\Enum\ConsultationTold;
use App\Http\Exception\ApiException;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** Counts the presses of Tell {client}'s ways (sc-37133). Whoever sees the consultation may press, a read-only leader too, and the enquiry is left as it was: no change time, no audit. */
final readonly class ConsultationTellings
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    public function record(Enquiry $enquiry, Consultation $consultation, ConsultationTellWay $way, ConsultationTold $told): void
    {
        $now = $this->clock->now();

        if (null !== $enquiry->getErasedAt() || null === $consultation->toldAs($now)) {
            throw ApiException::conflict('consultations.not_told');
        }

        $this->entityManager->persist(new ConsultationTelling($consultation, $way, $told, $now));
        $this->entityManager->flush();
    }
}
