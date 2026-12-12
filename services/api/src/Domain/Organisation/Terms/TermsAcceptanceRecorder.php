<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms;

use App\Entity\Organisation;
use App\Entity\TermsAcceptance;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** Founding is the acceptance of the Terms in force (sc-150522): while there are any, a press that did not accept them founds nothing and is told which they are (sc-158263). */
final readonly class TermsAcceptanceRecorder
{
    public function __construct(
        private TermsInForce $termsInForce,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Before anything is persisted: a refusal here must leave nothing to flush.
     *
     * @param ?string $termsAccepted the effective date of the Terms the screen showed
     *
     * @return ?DateTimeImmutable the Terms accepted, or null while none are in force
     *
     * @throws ApiException
     */
    public function accepted(?string $termsAccepted): ?DateTimeImmutable
    {
        $effectiveOn = $this->termsInForce->effectiveOn;

        if (null === $effectiveOn) {
            return null;
        }

        $inForce = $effectiveOn->format('Y-m-d');

        if ($termsAccepted !== $inForce) {
            throw new ApiException(ErrorCode::TermsNotAccepted, 'terms.not_accepted', [], null, [], ['termsInForce' => $inForce]);
        }

        return $effectiveOn;
    }

    /** @param DateTimeImmutable $effectiveOn what accepted() returned */
    public function record(Organisation $organisation, User $by, string $name, DateTimeImmutable $effectiveOn): void
    {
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
