<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund;

use App\Audit\Auditor;
use App\Domain\Billing\Cancellation\CancellationRefunds;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Refund\Exception\RefundRefused;
use App\Domain\Billing\Refund\Interfaces\EuroRatesInterface;
use App\Domain\Billing\Refund\Mail\RefundApprovalMailer;
use App\Domain\Billing\Refund\Model\EuroRates;
use App\Entity\AuditEntry;
use App\Entity\BillingAccount;
use App\Entity\Contract;
use App\Entity\Invoice;
use App\Entity\Organisation;
use App\Entity\PaymentRefund;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\InvoiceStatus;
use App\Enum\PaymentRefundStatus;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Locale\Money;
use App\Repository\PaymentRefundRepository;
use App\Repository\SubscriptionRepository;
use Closure;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Exception;
use MessageFormatter;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Every step holds the payment's row, so two agents never both ask for the same money, and a refund is kept before Paddle is asked for it, so an answer lost never leads to a second (sc-166197). */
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
        private CancellationRefunds $cancellationRefunds,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * What a card paid for days a contract's term covers, asked of Paddle once with no second agent: the amount follows from the dates (sc-170199). Nothing is asked while another refund of the payment is in flight, and the next run tries again.
     *
     * @param Closure(Invoice): int                $share   what to refund of the payment as it stands, in its currency's minor unit
     * @param Closure(PaymentRefund, string): void $refused told Paddle's words when it turns the refund down, which is then not made and not asked again
     */
    public function forTerm(Contract $contract, Invoice $invoice, string $subscriptionRef, Closure $share, Closure $refused): void
    {
        $account = $invoice->getBillingAccount();
        $key = \hash('sha256', 'contract-term:' . $invoice->getId()->toRfc4122());

        $asked = $this->holdingPayment($account, $invoice->getId()->toRfc4122(), fn (): ?array => $this->entityManager->wrapInTransaction(function () use ($contract, $invoice, $subscriptionRef, $share, $account, $key): ?array {
            $this->entityManager->getConnection()->fetchOne('SELECT id FROM invoices WHERE id = :id FOR UPDATE', ['id' => $invoice->getId()->toRfc4122()]);
            $this->entityManager->refresh($invoice);
            $left = $invoice->getTotal() - $invoice->getRefunded();
            $cents = $share($invoice);

            if (
                InvoiceStatus::Paid !== $invoice->getStatus()
                || $cents <= 0
                || $cents > $left
                || null !== $this->paymentRefundRepository->findOneBy(['invoice' => $invoice, 'askKey' => $key])
                || null !== $this->paymentRefundRepository->findInFlightOf($invoice)
            ) {
                return null;
            }

            $now = $this->now();
            $agent = $this->entityManager->find(User::class, $contract->getAgentId());
            $reason = Str\format('Enterprise contract from %s: the card\'s days from then are paid by its invoice.', $contract->getStartsOn()->format('Y-m-d'));
            $refund = new PaymentRefund($account, $invoice, $contract->getOrganisation()->getId(), $cents, $invoice->getCurrency(), $cents === $left, null, null, $reason, $agent, $contract->getAgentName(), $now);
            $refund->setAskedWith($key, PaymentRefund::FOR_TERM);
            $refund->requested(null, $now);
            $this->entityManager->persist($refund);
            $entry = $this->auditor->record(self::REQUESTED, 'Organisation', $contract->getOrganisation()->getId(), Actor::Agent, null, $contract->getAgentName(), [
                'refund' => [null, self::written($refund)],
                'invoice' => [null, $invoice->getNumber()],
                'reason' => [null, $reason],
                'contract' => [null, $contract->getId()->toRfc4122()],
                'subscription' => [null, $subscriptionRef],
                'askedBy' => [null, $contract->getAgentName()],
            ]);
            $this->entityManager->flush();

            return [$refund, $entry];
        }));

        if (null === $asked) {
            return;
        }

        [$refund, $entry] = $asked;

        try {
            $this->askPaddle($refund);
        } catch (RefundRefused $refusal) {
            $this->entityManager->wrapInTransaction(function () use ($refund, $entry, $refused, $refusal, $contract, $subscriptionRef): void {
                $refund->unmade($this->now());
                $this->forget($entry);
                $this->auditRefused($refund, null, $contract->getAgentName(), $refusal->getMessage(), [
                    'contract' => [null, $contract->getId()->toRfc4122()],
                    'subscription' => [null, $subscriptionRef],
                ]);
                $refused($refund, $refusal->getMessage());
                $this->entityManager->flush();
            });
        }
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

    /** @param false|string|null $for the cancellation it is for, null for something else, false when the agent was not asked (sc-202823) */
    public function ask(Organisation $organisation, BillingAccount $account, User $staff, string $invoiceId, bool $full, string $amount, string $reason, ?IdempotencyKey $sent = null, false|string|null $for = false): PaymentRefund
    {
        $reason = Str\trim($reason);
        $typed = Str\trim($amount);
        $plain = Str\trim_right(Str\starts_with($typed, '.') ? '0' . $typed : $typed, '.');
        $key = null === $sent ? null : \hash('sha256', $sent->key);

        return $this->holdingPayment($account, $invoiceId, function () use ($organisation, $account, $staff, $invoiceId, $full, $typed, $plain, $reason, $key, $sent, $for): PaymentRefund {
            try {
                [$refund, $entry] = $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $invoiceId, $full, $typed, $plain, $reason, $key, $sent, $for): array {
                    $invoice = $this->lockPayment($account, $invoiceId);
                    $earlier = null === $key || null === $sent ? null : $this->paymentRefundRepository->findAskedWith($staff, $key);

                    if (null !== $key && null !== $sent && null !== $earlier && $earlier->isAskedWith($key, $sent->fingerprint)) {
                        return [$earlier, null];
                    }

                    $this->noneInFlight($invoice);
                    $left = $invoice->getTotal() - $invoice->getRefunded();

                    if ($left <= 0) {
                        throw ApiException::conflict('refund.nothing_left');
                    }

                    $cents = $full ? $left : Money::minorOf($plain, $invoice->getCurrency());
                    $violations = [];
                    $cancellation = $this->cancellationRefunds->caseFor($invoice);

                    // Asked again when the case the form named has moved or settled since it opened.
                    if (null === $cancellation ? \is_string($for) : false === $for || (null !== $for && $for !== $cancellation->getId()->toRfc4122())) {
                        $violations[] = self::violation('what', 'validation.refund_what_blank');
                    }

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

                    if (null !== $key && null !== $sent && null === $earlier) {
                        $refund->setAskedWith($key, $sent->fingerprint);
                    }

                    if (\is_string($for)) {
                        $refund->setCancellation($cancellation);
                    }

                    $this->entityManager->persist($refund);

                    if (null === $limit || $cents > $limit) {
                        $this->audit($organisation, $refund, self::ASKED, $staff);
                        $this->entityManager->flush();
                        $this->refundApprovalMailer->send($refund, $organisation, $staff);

                        return [$refund, null];
                    }

                    $refund->requested(null, $now);
                    $entry = $this->audit($organisation, $refund, self::REQUESTED, $staff);
                    $this->entityManager->flush();

                    return [$refund, $entry];
                });
            } catch (UniqueConstraintViolationException) {
                throw self::inFlight();
            }

            if (null === $entry) {
                return $refund;
            }

            try {
                $this->askPaddle($refund);
            } catch (RefundRefused $refusal) {
                $this->entityManager->wrapInTransaction(function () use ($refund, $entry): void {
                    $this->entityManager->remove($refund);
                    $this->forget($entry);
                    $this->entityManager->flush();
                });

                $this->turnedDown($refund, $staff, false, $refusal->getMessage());
            }

            return $refund;
        });
    }

    public function approve(Organisation $organisation, BillingAccount $account, User $staff, string $refundId): PaymentRefund
    {
        $found = $this->ofAccount($account, $refundId);

        return $this->holdingPayment($account, $found->getInvoice()->getId()->toRfc4122(), function () use ($organisation, $account, $staff, $refundId): PaymentRefund {
            [$refund, $entry] = $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $refundId): array {
                $refund = $this->locked($account, $refundId);

                if ($refund->isDecidedBy($staff) && null !== $refund->getRequestedAt()) {
                    return [$refund, null];
                }

                self::stillAwaiting($refund);

                if ($refund->isAskedBy($staff)) {
                    throw ApiException::forbidden('refund.own_request');
                }

                $refund->requested($staff, $this->now());
                $entry = $this->audit($this->madeFrom($account, $refund, $organisation), $refund, self::APPROVED, $staff, ['decidedBy' => [null, $staff->getName()]]);
                $this->entityManager->flush();

                return [$refund, $entry];
            });

            if (null === $entry) {
                return $refund;
            }

            try {
                $this->askPaddle($refund);
            } catch (RefundRefused $refusal) {
                $this->entityManager->wrapInTransaction(function () use ($refund, $entry): void {
                    $refund->awaitingAgain();
                    $this->forget($entry);
                    $this->entityManager->flush();
                });

                $this->turnedDown($refund, $staff, true, $refusal->getMessage());
            }

            return $refund;
        });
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

    /** The most refunded at once, in the currency's minor unit: the USD line itself, or the most a day's rates keep within it, rounded to the cent. */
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
        $refund = $this->locked($account, $refundId);
        self::stillAwaiting($refund);

        return $refund;
    }

    private function ofAccount(BillingAccount $account, string $refundId): PaymentRefund
    {
        $found = Uuid::isValid($refundId) ? $this->entityManager->find(PaymentRefund::class, $refundId) : null;

        if (null === $found || !$found->getBillingAccount()->getId()->equals($account->getId())) {
            throw ApiException::notFound('access.not_found');
        }

        return $found;
    }

    private function locked(BillingAccount $account, string $refundId): PaymentRefund
    {
        $found = $this->ofAccount($account, $refundId);
        $this->lockPayment($account, $found->getInvoice()->getId()->toRfc4122());
        $this->entityManager->refresh($found);

        return $found;
    }

    private static function stillAwaiting(PaymentRefund $refund): void
    {
        if (PaymentRefundStatus::Awaiting !== $refund->getStatus()) {
            throw new ApiException(ErrorCode::Conflict, 'refund.decided', members: ['refund' => $refund->getStatus()->value]);
        }
    }

    /**
     * Held as Paddle's webhook and the settling run hold it, so neither reads a refund between Paddle's answer and its save (sc-166197).
     *
     * @template T
     *
     * @param callable(): T $work
     *
     * @return T
     */
    private function holdingPayment(BillingAccount $account, string $invoiceId, callable $work): mixed
    {
        $connection = $this->entityManager->getConnection();
        $transaction = Uuid::isValid($invoiceId) ? $connection->fetchOne('SELECT provider_ref FROM invoices WHERE id = :id AND billing_account_id = :account', ['id' => $invoiceId, 'account' => $account->getId()->toRfc4122()]) : false;

        if (!\is_string($transaction)) {
            return $work();
        }

        $connection->executeQuery('SELECT pg_advisory_lock(hashtext(:ref))', ['ref' => $transaction]);

        try {
            return $work();
        } finally {
            $connection->executeQuery('SELECT pg_advisory_unlock(hashtext(:ref))', ['ref' => $transaction]);
        }
    }

    /** An answer lost leaves the refund kept and unheard, for the settling run (sc-166197). */
    private function askPaddle(PaymentRefund $refund): void
    {
        $invoice = $refund->getInvoice();

        try {
            $adjustment = $this->paymentProvider->refund($invoice, self::asWhole($refund, $invoice), $refund->getReason());
        } catch (RefundRefused $refusal) {
            throw $refusal;
        } catch (Exception $lost) {
            $this->logger->warning(Str\format('Billing: Paddle did not answer the refund of %s on invoice %s; it stays Refund requested until the settling run reads Paddle.', self::written($refund), $invoice->getNumber()), ['exception' => $lost, 'refund' => $refund->getId()->toRfc4122()]);

            return;
        }

        $this->entityManager->wrapInTransaction(function () use ($refund, $adjustment): void {
            $refund->heard($adjustment);
            $this->entityManager->flush();
        });
    }

    private function forget(AuditEntry $entry): void
    {
        $this->entityManager->remove($entry);
    }

    private function madeFrom(BillingAccount $account, PaymentRefund $refund, Organisation $fallback): Organisation
    {
        $id = $refund->getOrganisationId();
        $paying = null === $id ? null : $this->subscriptionRepository->findOneBy(['organisation' => $id, 'billingAccount' => $account]);

        return $paying?->getOrganisation() ?? $fallback;
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function audit(Organisation $organisation, PaymentRefund $refund, string $action, User $staff, array $changes = []): AuditEntry
    {
        return $this->auditor->record($action, 'Organisation', $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), [
            'refund' => [null, self::written($refund)],
            'invoice' => [null, $refund->getInvoice()->getNumber()],
            'reason' => [null, $refund->getReason()],
            ...$changes,
            'askedBy' => [null, $refund->getAskedByName()],
        ]);
    }

    private function turnedDown(PaymentRefund $refund, User $agent, bool $approving, string $words): never
    {
        $this->auditRefused($refund, $agent->getId(), $agent->getName(), $words, $approving ? ['decidedBy' => [null, $agent->getName()]] : []);
        $this->entityManager->flush();

        throw new ApiException(ErrorCode::Conflict, 'refund.refused', members: ['paddle' => $words], parameters: ['paddle' => $words]);
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function auditRefused(PaymentRefund $refund, ?Uuid $agentId, string $agentName, string $words, array $changes): void
    {
        $this->auditor->record(self::REFUSED, 'Invoice', $refund->getInvoice()->getId(), Actor::Agent, $agentId, $agentName, [
            'refund' => [null, self::written($refund)],
            'invoice' => [null, $refund->getInvoice()->getNumber()],
            'reason' => [null, $refund->getReason()],
            'paddleReason' => [null, $words],
            'askedBy' => [null, $refund->getAskedByName()],
            ...$changes,
        ]);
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
