<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Tax\Exception\TaxIdRejected;
use App\Domain\Billing\Tax\Exception\TaxIdUnchecked;
use App\Entity\Subscription;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Throwable;

/** A billing account's one tax ID (sc-3940): saved only once the provider has checked it, and removed, never edited. */
final readonly class TaxIds
{
    /** The 503's `reason` when the provider could not check the number, apart from one where our side failed. */
    public const string UNCHECKED = 'tax_id_unchecked';

    public function __construct(
        private PaymentProviderInterface $paymentProvider,
        private CountryTable $countryTable,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function add(Subscription $subscription, string $countryCode, string $number): void
    {
        $account = $subscription->getBillingAccount();

        if (!Iter\contains($this->countryTable->offeringTaxId(), $countryCode)) {
            throw ApiException::validation([self::refusal('countryCode', 'billing.tax_id_not_offered')], 'billing.tax_id_not_offered');
        }

        if (null !== $account->getTaxId()) {
            throw new ApiException(ErrorCode::Conflict, 'billing.tax_id_held');
        }

        try {
            $reference = $this->paymentProvider->addTaxId($subscription, $countryCode, $number);
        } catch (TaxIdRejected $exception) {
            throw new ApiException(ErrorCode::ValidationFailed, 'billing.tax_id_rejected', [self::refusal('number', 'billing.tax_id_rejected')], $exception);
        } catch (TaxIdUnchecked $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, 'billing.tax_id_unchecked', previous: $exception, members: ['reason' => self::UNCHECKED]);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        $account->setTaxId($number, $countryCode, $reference);
        $this->entityManager->flush();
    }

    /** One already gone is removed, so a retry after a remove whose answer was lost ends as removed (RFC 9110 §9.2.2). */
    public function remove(Subscription $subscription): void
    {
        $account = $subscription->getBillingAccount();

        if (null === $account->getTaxId()) {
            return;
        }

        try {
            $this->paymentProvider->removeTaxId($subscription);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        $account->setTaxId(null);
        $this->entityManager->flush();
    }

    /** @return array{propertyPath: string, message: string, code: string} */
    private static function refusal(string $field, string $key): array
    {
        return ['propertyPath' => $field, 'message' => $key, 'code' => Str\after($key, 'billing.') ?? $key];
    }
}
