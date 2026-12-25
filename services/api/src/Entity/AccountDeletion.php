<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\AppleRevocation;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/**
 * An accepted request to delete an account (sc-206806), one per account and gone with it.
 *
 * @phpstan-type RosterEntry array{event: string, id: string, name: string}
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'account_deletions')]
class AccountDeletion
{
    use Timestampable;

    /** What the receipt promises. */
    public const string PROMISED_WITHIN = 'P30D';

    /** What Soirely holds itself to, two days inside the promise. */
    public const string REMOVED_WITHIN = 'P28D';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\OneToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $user;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $acceptedAt;

    /** The proof it was accepted with, so the same request sent twice gets the same receipt. */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $proofHash;

    #[ORM\Column(type: Types::STRING, length: 12, enumType: AppleRevocation::class)]
    private AppleRevocation $apple = AppleRevocation::NotLinked;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $appleClientId = null;

    /** Sealed, and held only until it is revoked or the account is removed. */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $appleToken = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $appleTriedAt = null;

    /** @var list<RosterEntry> as acceptance found them: it unlinks them, and removal still has to know them */
    #[ORM\Column(type: Types::JSON)]
    private array $roster = [];

    public function __construct(User $user, DateTimeImmutable $acceptedAt, ?string $proofHash)
    {
        $this->id = Uuid::v7();
        $this->user = $user;
        $this->acceptedAt = $acceptedAt;
        $this->proofHash = $proofHash;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getUser(): User
    {
        return $this->user;
    }

    public function getAcceptedAt(): DateTimeImmutable
    {
        return $this->acceptedAt;
    }

    public function getProofHash(): ?string
    {
        return $this->proofHash;
    }

    public function getApple(): AppleRevocation
    {
        return $this->apple;
    }

    /** The token goes with every state but Waiting. */
    public function setApple(AppleRevocation $apple, ?string $clientId = null, #[SensitiveParameter] ?string $sealedToken = null): void
    {
        $this->apple = $apple;
        $this->appleClientId = AppleRevocation::Waiting === $apple ? $clientId : null;
        $this->appleToken = AppleRevocation::Waiting === $apple ? $sealedToken : null;
    }

    public function getAppleClientId(): ?string
    {
        return $this->appleClientId;
    }

    public function getAppleToken(): ?string
    {
        return $this->appleToken;
    }

    /** @return list<RosterEntry> */
    public function getRoster(): array
    {
        return $this->roster;
    }

    /** @param list<RosterEntry> $roster */
    public function setRoster(array $roster): void
    {
        $this->roster = $roster;
    }

    public function setAppleTriedAt(DateTimeImmutable $appleTriedAt): void
    {
        $this->appleTriedAt = $appleTriedAt;
    }

    public function getAppleTriedAt(): ?DateTimeImmutable
    {
        return $this->appleTriedAt;
    }
}
