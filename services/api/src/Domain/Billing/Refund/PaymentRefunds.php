<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Refund\Exception\RefundRefused;
use App\Domain\Billing\Refund\Interfaces\EuroRatesInterface;
use App\Domain\Billing\Refund\Mail\RefundApprovalMailer;
use App\Domain\Billing\Refund\Model\EuroRates;
use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Entity\Organisation;
use App\Entity\PaymentRefund;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\InvoiceStatus;
use App\Enum\PaymentRefundStatus;
use App\Http\Exception\ApiException;
use App\Locale\Money;
use App\Repository\PaymentRefundRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use MessageFormatter;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Every step holds the payment's row, so two agents never both ask for the same money. */
final readonly class PaymentRefunds
{
    public const string REQUESTED = 'organisation.refund_requested';
    public const string ASKED = 'organisation.refund_asked';
    public const string APPROVED = 'organisation.refund_approved';
    public const string DECLINED = 'organisation.refund_declined';
    public const string WITHDRAWN = 'organisation.refund_withdrawn';
    /** Its subject is the payment, which no organisation's log reads: nothing changed for the organisation. */
    public const string REFUSED = 'support.refund_refused';

    private const string NUMBER = '/^-?(\d+(\.\d*)?|\.\d+)$/';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private PaymentRefundRepository $paymentRefundRepository,
        private SubscriptionRepository $subscriptionRepository,
        private PaymentProviderInterface $paymentProvider,
        private EuroRatesInterface $euroRates,
        private Catalogue $catalogue,
        private Auditor $auditor,
        private RefundApprovalMailer $refundApprovalMailer,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** In the currency's minor unit; null when every refund in it waits, for want of a threshold or a rate. */
    public function atOnceUpTo(string $currency): ?int
    {
        return $this->limitIn($currency, 'USD' === $currency ? null : $this->euroRates->latest());
    }

    public function approvalAboveUsdCents(): ?int
    {
        return $this->catalogue->unitCosts()->refundApprovalAboveUsdCents;
    }

    public function ask(Organisation $organisation, BillingAccount $account, User $staff, string $invoiceId, bool $full, string $amount, string $reason): PaymentRefund
    {
        $reason = Str\trim($reason);
        $typed = Str\trim($amount);
        $plain = Str\trim_right(Str\starts_with($typed, '.') ? '0' . $typed : $typed, '.');

        try {
            [$refund, $refused] = $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $invoiceId, $full, $typed, $plain, $reason): array {
                $invoice = $this->lockPayment($account, $invoiceId);
                $this->noneInFlight($invoice);
                $left = $invoice->getTotal() - $invoice->getRefunded();

                if ($left <= 0) {
                    throw ApiException::conflict('refund.nothing_left');
                }

                $cents = $full ? $left : Money::minorOf($plain, $invoice->getCurrency());
                $violations = [];

                if (!$full) {
                    $violation = match (true) {
                        '' === $typed => 'validation.refund_amount_blank',
                        !Regex\matches($typed, self::NUMBER) => 'validation.refund_amount_like',
                        Str\starts_with($typed, '-') || !Regex\matches($typed, '/[1-9]/') => 'validation.refund_amount_more',
                        null === $cents => 'validation.refund_amount_like',
                        $cents > $left => 'validation.refund_amount_left',
                        default => null,
                    };

                    if (null !== $violation) {
                        $violations[] = self::violation('amount', $violation, ['remaining' => $this->cash($left, $invoice->getCurrency())]);
                    }
                }

                if ('' === $reason) {
                    $violations[] = self::violation('reason', 'validation.refund_reason_blank');
                }

                if ([] !== $violations || null === $cents) {
                    throw ApiException::validation($violations);
                }

                $dollars = 'USD' === $invoice->getCurrency();
                $rates = $dollars ? null : $this->euroRates->latest();
                $usd = $dollars ? $cents : $rates?->usdCents($cents, $invoice->getCurrency());
                $limit = $this->limitIn($invoice->getCurrency(), $rates);
                $now = $this->now();
                $refund = new PaymentRefund($account, $invoice, $organisation->getId(), $cents, $invoice->getCurrency(), $cents === $left, $usd, $rates?->day, $reason, $staff, $staff->getName(), $now);

                if (null === $limit || $cents > $limit) {
                    $this->entityManager->persist($refund);
                    $this->audit($organisation, $refund, self::ASKED, $staff);
                    $this->entityManager->flush();
                    $this->refundApprovalMailer->send($refund, $organisation, $staff);

                    return [$refund, null];
                }

                try {
                    $adjustment = $this->paymentProvider->refund($invoice, self::asWhole($refund, $invoice), $reason);
                } catch (RefundRefused $refusal) {
                    return [$refund, $refusal->getMessage()];
                }

                $refund->requested($adjustment, null, $now);
                $this->entityManager->persist($refund);
                $this->audit($organisation, $refund, self::REQUESTED, $staff);
                $this->entityManager->flush();

                return [$refund, null];
            });
        } catch (UniqueConstraintViolationException) {
            throw self::inFlight();
        }

        if (null !== $refused) {
            $this->turnedDown($refund, $staff, false, $refused);
        }

        return $refund;
    }

    public function approve(Organisation $organisation, BillingAccount $account, User $staff, string $refundId): PaymentRefund
    {
        [$refund, $refused] = $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $refundId): array {
            $refund = $this->awaiting($account, $refundId);

            if ($refund->isAskedBy($staff)) {
                throw ApiException::forbidden('refund.own_request');
            }

            $invoice = $refund->getInvoice();

            try {
                $adjustment = $this->paymentProvider->refund($invoice, self::asWhole($refund, $invoice), $refund->getReason());
            } catch (RefundRefused $refusal) {
                return [$refund, $refusal->getMessage()];
            }

            $refund->requested($adjustment, $staff, $this->now());
            $this->audit($this->madeFrom($account, $refund, $organisation), $refund, self::APPROVED, $staff, ['decidedBy' => [null, $staff->getName()]]);
            $this->entityManager->flush();

            return [$refund, null];
        });

        if (null !== $refused) {
            $this->turnedDown($refund, $staff, true, $refused);
        }

        return $refund;
    }

    public function decline(Organisation $organisation, BillingAccount $account, User $staff, string $refundId, string $reason): PaymentRefund
    {
        $because = Str\trim($reason);

        if ('' === $because) {
            throw ApiException::validation([self::violation('reason', 'validation.refund_reason_blank')]);
        }

        return $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $refundId, $because): PaymentRefund {
            $refund = $this->awaiting($account, $refundId);

            if ($refund->isAskedBy($staff)) {
                throw ApiException::forbidden('refund.own_request');
            }

            $refund->declined($staff, $because, $this->now());
            $this->audit($this->madeFrom($account, $refund, $organisation), $refund, self::DECLINED, $staff, [
                'declinedBecause' => [null, $because],
                'decidedBy' => [null, $staff->getName()],
            ]);
            $this->entityManager->flush();

            return $refund;
        });
    }

    public function withdraw(Organisation $organisation, BillingAccount $account, User $staff, string $refundId): PaymentRefund
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $refundId): PaymentRefund {
            $refund = $this->awaiting($account, $refundId);

            if (!$refund->isAskedBy($staff)) {
                throw ApiException::forbidden('refund.not_yours');
            }

            $refund->withdrawn($this->now());
            $this->audit($this->madeFrom($account, $refund, $organisation), $refund, self::WITHDRAWN, $staff);
            $this->entityManager->flush();

            return $refund;
        });
    }

    /** The most refunded at once, in the currency's minor unit: the USD line itself, or the most a day's rates keep within it, unrounded. */
    private function limitIn(string $currency, ?EuroRates $rates): ?int
    {
        $above = $this->catalogue->unitCosts()->refundApprovalAboveUsdCents;

        return match (true) {
            null === $above, 'USD' === $currency => $above,
            default => $rates?->upTo($above, $currency),
        };
    }

    private static function asWhole(PaymentRefund $refund, Invoice $invoice): ?int
    {
        return $refund->isFullRefund() && $refund->getAmount() === $invoice->getTotal() && 0 === $invoice->getRefunded() ? null : $refund->getAmount();
    }

    private function lockPayment(BillingAccount $account, string $invoiceId): Invoice
    {
        $id = Uuid::isValid($invoiceId) ? $this->entityManager->getConnection()->fetchOne(
            'SELECT id FROM invoices WHERE id = :id AND billing_account_id = :account FOR UPDATE',
            ['id' => $invoiceId, 'account' => $account->getId()->toRfc4122()],
        ) : false;
        $invoice = false === $id ? null : $this->entityManager->find(Invoice::class, $id);

        if (null === $invoice) {
            throw ApiException::notFound('access.not_found');
        }

        $this->entityManager->refresh($invoice);

        // Only what Paddle took: a payment due or failed has nothing to give back.
        if (!Iter\contains([InvoiceStatus::Paid, InvoiceStatus::Refunded], $invoice->getStatus())) {
            throw ApiException::conflict('refund.nothing_taken');
        }

        return $invoice;
    }

    private function noneInFlight(Invoice $invoice): void
    {
        if (null !== $this->paymentRefundRepository->findInFlightOf($invoice)) {
            throw self::inFlight();
        }
    }

    private function awaiting(BillingAccount $account, string $refundId): PaymentRefund
    {
        $found = Uuid::isValid($refundId) ? $this->entityManager->find(PaymentRefund::class, $refundId) : null;

        if (null === $found || !$found->getBillingAccount()->getId()->equals($account->getId())) {
            throw ApiException::notFound('access.not_found');
        }

        $this->lockPayment($account, $found->getInvoice()->getId()->toRfc4122());
        $this->entityManager->refresh($found);

        if (PaymentRefundStatus::Awaiting !== $found->getStatus()) {
            throw ApiException::conflict('refund.decided');
        }

        return $found;
    }

    private function madeFrom(BillingAccount $account, PaymentRefund $refund, Organisation $fallback): Organisation
    {
        $id = $refund->getOrganisationId();
        $paying = null === $id ? null : $this->subscriptionRepository->findOneBy(['organisation' => $id, 'billingAccount' => $account]);

        return $paying?->getOrganisation() ?? $fallback;
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function audit(Organisation $organisation, PaymentRefund $refund, string $action, User $staff, array $changes = []): void
    {
        $this->auditor->record($action, 'Organisation', $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), [
            'refund' => [null, self::written($refund)],
            'invoice' => [null, $refund->getInvoice()->getNumber()],
            'reason' => [null, $refund->getReason()],
            ...$changes,
            'askedBy' => [null, $refund->getAskedByName()],
        ]);
    }

    private function turnedDown(PaymentRefund $refund, User $agent, bool $approving, string $words): never
    {
        $this->auditor->record(self::REFUSED, 'Invoice', $refund->getInvoice()->getId(), Actor::Agent, $agent->getId(), $agent->getName(), [
            'refund' => [null, self::written($refund)],
            'invoice' => [null, $refund->getInvoice()->getNumber()],
            'reason' => [null, $refund->getReason()],
            'paddleReason' => [null, $words],
            'askedBy' => [null, $refund->getAskedByName()],
            ...($approving ? ['decidedBy' => [null, $agent->getName()]] : []),
        ]);
        $this->entityManager->flush();

        throw new ApiException(ErrorCode::Conflict, 'refund.refused', members: ['paddle' => $words], parameters: ['paddle' => $words]);
    }

    private static function written(PaymentRefund $refund): string
    {
        return Money::written($refund->getAmount(), $refund->getCurrency()) . ' ' . $refund->getCurrency();
    }

    private static function inFlight(): ApiException
    {
        return new ApiException(ErrorCode::Conflict, 'refund.in_flight', members: ['refund' => 'in_flight']);
    }

    private function cash(int $minor, string $currency): string
    {
        return (string) MessageFormatter::formatMessage($this->translator->getLocale(), '{0,number,::currency/' . $currency . ' precision-currency-standard}', [$minor / 10 ** Money::minorDigits($currency)]);
    }

    private function now(): DateTimeImmutable
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));

        return $now->setTime((int) $now->format('G'), (int) $now->format('i'), (int) $now->format('s'));
    }

    /**
     * @param array<string, int|string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}
     */
    private static function violation(string $path, string $key, array $parameters = []): array
    {
        return ['propertyPath' => $path, 'message' => $key, 'code' => ErrorCode::ValidationFailed->value, 'parameters' => $parameters];
    }
}
