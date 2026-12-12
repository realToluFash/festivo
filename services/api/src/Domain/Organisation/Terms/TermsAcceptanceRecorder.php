<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms;

use App\Entity\Organisation;
use App\Entity\TermsAcceptance;
use App\Entity\User;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** Founding is the acceptance of the Terms the screen showed, while they are still those in force; a screen that showed none, or older ones, records nothing (sc-150522). */
final readonly class TermsAcceptanceRecorder
{
    public function __construct(
        private TermsInForce $termsInForce,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @param ?string $termsAccepted the effective date of the Terms the screen showed */
    public function record(Organisation $organisation, User $by, string $name, ?string $termsAccepted): void
    {
        $effectiveOn = $this->termsInForce->effectiveOn;

        if (null === $effectiveOn || $termsAccepted !== $effectiveOn->format('Y-m-d')) {
            return;
        }

        $emailAddress = $by->getPrimaryEmailAddress()?->getAddress();

        $this->entityManager->persist(new TermsAcceptance(
            $organisation->getId(),
            $this->clock->now()->setTimezone(new DateTimeZone('UTC')),
            $effectiveOn,
            $by->getId(),
            $name,
            $emailAddress,
            null === $emailAddress ? $by->getPrimaryPhoneNumber()?->getNumber() : null,
        ));
    }
}
