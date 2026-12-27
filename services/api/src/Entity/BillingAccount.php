<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\PaymentMethodType;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The payer of one or more subscriptions. Card data never reaches it: the provider keeps that, behind `providerCustomerRef` (sc-3933). */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'billing_accounts')]
class BillingAccount
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::STRING, length: 180)]
    private string $contactEmail;

    /** ISO 4217. */
    #[ORM\Column(type: Types::STRING, length: 3)]
    private string $currency;

    /** ISO 3166-1 alpha-2. */
    #[ORM\Column(type: Types::STRING, length: 2)]
    private string $countryCode;

    /** As the provider accepted it; set only once it has checked the number (sc-3940). */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $taxId = null;

    /** ISO 3166-1 alpha-2: the country the tax ID was checked for, which may not be the account's own. */
    #[ORM\Column(type: Types::STRING, length: 2, nullable: true)]
    private ?string $taxIdCountryCode = null;

    /** The provider's record of the business the tax ID belongs to. */
    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $providerTaxRef = null;

    /** Credits pool here, across every organisation the account pays for (sc-3932). */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $creditBalance = 0;

    /** Credits set aside by reservations not yet settled or released (sc-3929); what is free to reserve is the balance less this. */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $creditsHeld = 0;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $providerCustomerRef = null;

    /** As the provider returns it, and never more: no card number, CVC or full expiry is ever stored (sc-3933). */
    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: PaymentMethodType::class)]
    private ?PaymentMethodType $paymentMethodType = null;

    #[ORM\Column(type: Types::STRING, length: 20, nullable: true)]
    private ?string $cardBrand = null;

    #[ORM\Column(type: Types::STRING, length: 4, nullable: true)]
    private ?string $cardLast4 = null;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $cardExpiryMonth = null;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $cardExpiryYear = null;

    /** When it last stopped paying for any organisation, its credits carried to the account the last one joined (sc-3944). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $closedAt = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $contactOwed = false;

    public function __construct(string $contactEmail, string $currency, string $countryCode)
    {
        $this->id = Uuid::v7();
        $this->contactEmail = $contactEmail;
        $this->currency = $currency;
        $this->countryCode = $countryCode;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getContactEmail(): string
    {
        return $this->contactEmail;
    }

    /** The provider still holds the address of somebody who deleted their account (sc-206806). */
    public function setContactOwed(bool $contactOwed): void
    {
        $this->contactOwed = $contactOwed;
    }

    public function isContactOwed(): bool
    {
        return $this->contactOwed;
    }

    public function setContactEmail(string $contactEmail): void
    {
        $this->contactEmail = $contactEmail;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function setCurrency(string $currency): void
    {
        $this->currency = $currency;
    }

    public function getCountryCode(): string
    {
        return $this->countryCode;
    }

    public function setCountryCode(string $countryCode): void
    {
        $this->countryCode = $countryCode;
    }

    public function getTaxId(): ?string
    {
        return $this->taxId;
    }

    public function getTaxIdCountryCode(): ?string
    {
        return $this->taxIdCountryCode;
    }

    public function getProviderTaxRef(): ?string
    {
        return $this->providerTaxRef;
    }

    /** All three together, or all null: a tax ID is never held without the country it was checked for. */
    public function setTaxId(?string $taxId, ?string $countryCode = null, ?string $providerTaxRef = null): void
    {
        $this->taxId = $taxId;
        $this->taxIdCountryCode = null === $taxId ? null : $countryCode;
        $this->providerTaxRef = null === $taxId ? null : $providerTaxRef;
    }

    public function getCreditBalance(): int
    {
        return $this->creditBalance;
    }

    public function setCreditBalance(int $creditBalance): void
    {
        $this->creditBalance = $creditBalance;
    }

    public function getCreditsHeld(): int
    {
        return $this->creditsHeld;
    }

    public function getProviderCustomerRef(): ?string
    {
        return $this->providerCustomerRef;
    }

    public function setProviderCustomerRef(?string $providerCustomerRef): void
    {
        $this->providerCustomerRef = $providerCustomerRef;
    }

    public function getPaymentMethodType(): ?PaymentMethodType
    {
        return $this->paymentMethodType;
    }

    public function getCardBrand(): ?string
    {
        return $this->cardBrand;
    }

    public function getCardLast4(): ?string
    {
        return $this->cardLast4;
    }

    public function getCardExpiryMonth(): ?int
    {
        return $this->cardExpiryMonth;
    }

    public function getCardExpiryYear(): ?int
    {
        return $this->cardExpiryYear;
    }

    /** A wallet or any other method carries no card details, so each is null for it. */
    public function setPaymentMethod(PaymentMethodType $type, ?string $cardBrand = null, ?string $cardLast4 = null, ?int $cardExpiryMonth = null, ?int $cardExpiryYear = null): void
    {
        $this->paymentMethodType = $type;
        $this->cardBrand = $cardBrand;
        $this->cardLast4 = $cardLast4;
        $this->cardExpiryMonth = $cardExpiryMonth;
        $this->cardExpiryYear = $cardExpiryYear;
    }

    public function getClosedAt(): ?DateTimeImmutable
    {
        return $this->closedAt;
    }

    public function close(DateTimeImmutable $at): void
    {
        $this->closedAt = $at;
    }
}
