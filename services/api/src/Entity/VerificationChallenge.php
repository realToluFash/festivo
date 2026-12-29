<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\PhoneCodeRoute;
use App\Enum\VerificationChannel;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'verification_challenges')]
#[ORM\Index(name: 'idx_verification_challenge_email', columns: ['email_address_id'])]
#[ORM\Index(name: 'idx_verification_challenge_phone', columns: ['phone_number_id'])]
#[ORM\UniqueConstraint(name: 'uniq_live_challenge_per_email', columns: ['email_address_id'], options: ['where' => '(revoked_at IS NULL)'])]
#[ORM\UniqueConstraint(name: 'uniq_live_challenge_per_phone', columns: ['phone_number_id'], options: ['where' => '(revoked_at IS NULL)'])]
#[ORM\Index(name: 'idx_verification_challenge_phone_sign_in', columns: ['phone_sign_in_id'])]
#[ORM\UniqueConstraint(name: 'uniq_live_challenge_per_phone_sign_in', columns: ['phone_sign_in_id'], options: ['where' => '(revoked_at IS NULL)'])]
#[ORM\Index(name: 'idx_verification_challenge_cue_text_number', columns: ['cue_text_number_id'])]
#[ORM\UniqueConstraint(name: 'uniq_live_challenge_per_cue_text_number', columns: ['cue_text_number_id'], options: ['where' => '(revoked_at IS NULL)'])]
class VerificationChallenge
{
    use Timestampable;

    public const int CODE_LENGTH = 6;
    public const int LIFETIME_MINUTES = 15;
    public const int MAXIMUM_ATTEMPTS = 5;
    public const int RESEND_COOLDOWN_SECONDS = 60;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: VerificationChannel::class)]
    private VerificationChannel $channel;

    #[ORM\ManyToOne(targetEntity: EmailAddress::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?EmailAddress $emailAddress = null;

    #[ORM\ManyToOne(targetEntity: PhoneNumber::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?PhoneNumber $phoneNumber = null;

    #[ORM\ManyToOne(targetEntity: PhoneSignIn::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?PhoneSignIn $phoneSignIn = null;

    #[ORM\ManyToOne(targetEntity: CueTextNumber::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?CueTextNumber $cueTextNumber = null;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $codeHash;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $expiresAt;

    #[ORM\Column(type: Types::INTEGER)]
    private int $attempts = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $revokedAt = null;

    /** How a phone's code went; null for an email, and for a phone's code from before sc-750. */
    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: PhoneCodeRoute::class)]
    private ?PhoneCodeRoute $route = null;

    #[ORM\Column(type: Types::STRING, length: 128, nullable: true)]
    private ?string $whatsAppMessageId = null;

    /** The code itself, sealed, while it is live on WhatsApp alone: a text may follow, or be asked for. */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $sealedCode = null;

    /** Meta said it reached the WhatsApp account, which stops the fallback but not the person asking for a text. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $whatsAppDelivered = false;

    /** WhatsApp said it could not deliver this code, and no text has taken its place (sc-201615). */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $whatsAppFailed = false;

    public function __construct(
        EmailAddress|TextableContact $subject,
        string $codeHash,
        DateTimeImmutable $expiresAt,
    ) {
        $this->id = Uuid::v7();
        $this->codeHash = $codeHash;
        $this->expiresAt = $expiresAt;

        if ($subject instanceof EmailAddress) {
            $this->channel = VerificationChannel::Email;
            $this->emailAddress = $subject;
        } elseif ($subject instanceof PhoneNumber) {
            $this->channel = VerificationChannel::Phone;
            $this->phoneNumber = $subject;
        } elseif ($subject instanceof CueTextNumber) {
            $this->channel = VerificationChannel::Phone;
            $this->cueTextNumber = $subject;
        } else {
            $this->channel = VerificationChannel::Phone;
            $this->phoneSignIn = Type\instance_of(PhoneSignIn::class)->assert($subject);
        }
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getChannel(): VerificationChannel
    {
        return $this->channel;
    }

    public function getEmailAddress(): ?EmailAddress
    {
        return $this->emailAddress;
    }

    public function getPhoneNumber(): ?PhoneNumber
    {
        return $this->phoneNumber;
    }

    public function getPhoneSignIn(): ?PhoneSignIn
    {
        return $this->phoneSignIn;
    }

    /** Where a phone's code goes, whichever of the two it hangs on. */
    public function getTextable(): ?TextableContact
    {
        return $this->phoneNumber ?? $this->phoneSignIn ?? $this->cueTextNumber;
    }

    public function getCodeHash(): string
    {
        return $this->codeHash;
    }

    public function getExpiresAt(): DateTimeImmutable
    {
        return $this->expiresAt;
    }

    public function getAttempts(): int
    {
        return $this->attempts;
    }

    public function getRevokedAt(): ?DateTimeImmutable
    {
        return $this->revokedAt;
    }

    /** Used or replaced: the code can no longer be texted, so it is no longer kept. */
    public function setRevokedAt(?DateTimeImmutable $revokedAt): void
    {
        $this->revokedAt = $revokedAt;
        $this->sealedCode = null === $revokedAt ? $this->sealedCode : null;
    }

    public function isLive(): bool
    {
        return null === $this->revokedAt && !$this->isExpired() && !$this->isExhausted();
    }

    public function isExhausted(): bool
    {
        return $this->attempts >= self::MAXIMUM_ATTEMPTS;
    }

    public function isExpired(): bool
    {
        return $this->expiresAt <= new DateTimeImmutable();
    }

    public function getRoute(): ?PhoneCodeRoute
    {
        return $this->route;
    }

    public function getWhatsAppMessageId(): ?string
    {
        return $this->whatsAppMessageId;
    }

    public function getSealedCode(): ?string
    {
        return $this->sealedCode;
    }

    public function sentByWhatsApp(string $messageId, string $sealedCode): void
    {
        $this->route = PhoneCodeRoute::WhatsApp;
        $this->whatsAppMessageId = $messageId;
        $this->sealedCode = $sealedCode;
    }

    /** Refused as it was sent: the code is on WhatsApp's route with no message behind it, until a text or a new code. */
    public function refusedByWhatsApp(string $sealedCode): void
    {
        $this->route = PhoneCodeRoute::WhatsApp;
        $this->sealedCode = $sealedCode;
        $this->whatsAppFailed = true;
    }

    public function failedOnWhatsApp(): void
    {
        $this->whatsAppFailed = !$this->whatsAppDelivered;
    }

    public function isWhatsAppFailed(): bool
    {
        return $this->whatsAppFailed;
    }

    /** By text, for good: the sealed code is no longer needed. */
    public function texted(PhoneCodeRoute $route): void
    {
        $this->route = $route;
        $this->sealedCode = null;
    }

    /** The provider refused its text for good: the code stays valid and on WhatsApp, and is never texted. */
    public function textRefused(): void
    {
        $this->sealedCode = null;
    }

    public function deliveredByWhatsApp(): void
    {
        $this->whatsAppDelivered = true;
        $this->whatsAppFailed = false;
    }

    /** "Text it to me instead" works for the whole life of a code that is on WhatsApp alone. */
    public function mayBeTexted(): bool
    {
        return PhoneCodeRoute::WhatsApp === $this->route && null !== $this->sealedCode && $this->isLive();
    }

    /** The fallback, by contrast, stops once Meta says it arrived. */
    public function fallbackDue(bool $failed, DateTimeImmutable $silentSince): bool
    {
        return $this->mayBeTexted() && !$this->whatsAppDelivered && ($failed || $this->whatsAppFailed || $this->getCreatedAt() <= $silentSince);
    }
}
