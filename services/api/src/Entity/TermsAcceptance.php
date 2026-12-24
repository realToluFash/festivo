<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** Ids, never associations: no foreign key may delete or empty this when the account or the organisation goes (sc-154600). */
#[ORM\Entity]
#[ORM\Table(name: 'terms_acceptances')]
#[ORM\UniqueConstraint(name: 'uniq_terms_acceptance_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_terms_acceptance_email', columns: ['email_address'])]
#[ORM\Index(name: 'idx_terms_acceptance_phone', columns: ['phone_number'])]
class TermsAcceptance
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: 'uuid')]
    private Uuid $organisationId;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $acceptedAt;

    /** The effective date of the Terms accepted. */
    #[ORM\Column(type: Types::DATE_IMMUTABLE)]
    private DateTimeImmutable $effectiveOn;

    /** Null, as are the name and contact, only where the account was gone before this record was made. */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $accountId;

    #[ORM\Column(type: Types::STRING, length: 720, nullable: true)]
    private ?string $name;

    #[ORM\Column(type: Types::STRING, length: 180, nullable: true)]
    private ?string $emailAddress;

    /** E.164, and only for an account with no email address. */
    #[ORM\Column(type: Types::STRING, length: 32, nullable: true)]
    private ?string $phoneNumber;

    /** When the name and contact were taken: later than the acceptance for one made before sc-154600. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $takenAt;

    /** Written at the purge, as `purgedAt` is; until then the organisation has its own. */
    #[ORM\Column(type: Types::STRING, length: 400, nullable: true)]
    private ?string $organisationName = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $purgedAt = null;

    public function __construct(
        Uuid $organisationId,
        DateTimeImmutable $acceptedAt,
        DateTimeImmutable $effectiveOn,
        Uuid $accountId,
        string $name,
        ?string $emailAddress,
        ?string $phoneNumber,
    ) {
        $this->id = Uuid::v7();
        $this->organisationId = $organisationId;
        $this->acceptedAt = $acceptedAt;
        $this->effectiveOn = $effectiveOn;
        $this->accountId = $accountId;
        $this->name = $name;
        $this->emailAddress = $emailAddress;
        $this->phoneNumber = $phoneNumber;
        $this->takenAt = $acceptedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisationId(): Uuid
    {
        return $this->organisationId;
    }

    public function getAcceptedAt(): DateTimeImmutable
    {
        return $this->acceptedAt;
    }

    public function getEffectiveOn(): DateTimeImmutable
    {
        return $this->effectiveOn;
    }

    public function getAccountId(): ?Uuid
    {
        return $this->accountId;
    }

    public function getName(): ?string
    {
        return $this->name;
    }

    public function getEmailAddress(): ?string
    {
        return $this->emailAddress;
    }

    public function getPhoneNumber(): ?string
    {
        return $this->phoneNumber;
    }

    public function getTakenAt(): ?DateTimeImmutable
    {
        return $this->takenAt;
    }

    public function getOrganisationName(): ?string
    {
        return $this->organisationName;
    }

    public function getPurgedAt(): ?DateTimeImmutable
    {
        return $this->purgedAt;
    }
}
