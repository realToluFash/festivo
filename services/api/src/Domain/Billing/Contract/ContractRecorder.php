<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Contract\Exception\InvoiceCancelled;
use App\Domain\Billing\Contract\Exception\InvoiceRefused;
use App\Domain\Billing\Contract\Exception\InvoiceUnread;
use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Domain\Billing\Contract\Model\ContractDetails;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\CatalogueVersion;
use App\Entity\Contract;
use App\Entity\ContractInvoice;
use App\Entity\ContractSave;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Http\IdempotencyKey;
use App\Repository\ContractCardCancelRepository;
use App\Repository\ContractInvoiceRepository;
use App\Repository\ContractRepository;
use App\Repository\ContractSaveRepository;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use RuntimeException;
use Throwable;

/** Staff putting an organisation on Enterprise by contract (sc-613): the provider issues the term's invoice first, and only once it has is anything saved; a save that then fails cancels it (sc-121133), and one whose outcome Soirely never learned is left open for the hourly run to settle (sc-121152). */
final readonly class ContractRecorder
{
    public const string SET_UP = 'organisation.contract_set_up';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
        private ContractInvoiceRepository $contractInvoiceRepository,
        private ContractSaveRepository $contractSaveRepository,
        private Catalogue $catalogue,
        private InvoiceProviderInterface $invoiceProvider,
        private ContractTerms $contractTerms,
        private ContractOffer $contractOffer,
        private CardCancels $cardCancels,
        private ContractCardCancelRepository $contractCardCancelRepository,
        private EnterpriseTrials $enterpriseTrials,
        private Auditor $auditor,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * A save either finishes or leaves nothing (sc-121133): an invoice the provider issued for a save that then failed is cancelled before the failure is told.
     *
     * @throws InvoiceRefused   when the provider will not issue the invoice; nothing is saved
     * @throws InvoiceCancelled when the save failed after the provider issued the invoice, and the provider has cancelled it
     */
    public function record(Organisation $organisation, User $staff, ContractDetails $details, IdempotencyKey $sent): Contract
    {
        if (ContractOffer::REASON === $details->discountReason) {
            ContractRules::checkFounding(
                $this->contractOffer->ineligibleReason($organisation, $details->startsOn, $details->endsOn),
                $details->discountBasisPoints,
            );
        }

        $account = $this->subscriptionRepository->findCurrentOf($organisation->getId())->getBillingAccount();
        $version = $this->entityManager->find(CatalogueVersion::class, $this->catalogue->inForce()->versionId)
            ?? throw new LogicException('The plans version in force is not stored.');
        $before = $this->contractRepository->findCurrentOf($organisation->getId());

        $contract = new Contract(
            $organisation,
            $account,
            $version,
            $details->startsOn,
            $details->endsOn,
            $details->price,
            $account->getCurrency(),
            $details->discountBasisPoints,
            $details->discountReason,
            $details->paymentTerms,
            $details->purchaseOrder,
            $details->billingContacts,
            $staff->getId(),
            $staff->getName(),
            $details->reason,
        );
        $contract->setSaveKey($sent->key);
        $contract->setSaveFingerprint($sent->fingerprint);

        $this->entityManager->persist(new ContractSave($contract, $this->clock->now()));
        $this->entityManager->flush();

        try {
            $issued = $this->invoiceProvider->issue($contract, $details->amount());
        } catch (InvoiceRefused $refused) {
            $this->settled($contract);

            throw $refused;
        } catch (InvoiceUnread $unread) {
            throw $this->kept($unread->ref) ? $unread : $this->undone($contract, $unread->ref, $unread);
        }

        if ($this->kept($issued->ref)) {
            throw new RuntimeException('The provider answered the new contract\'s invoice with ' . $issued->ref . ', which a saved contract already holds.');
        }

        try {
            $issuedOn = ContractCalendar::today($issued->issuedAt, $organisation->getTimezone());
            $this->entityManager->wrapInTransaction(function () use ($contract, $issued, $issuedOn, $before, $staff, $organisation): void {
                $this->entityManager->persist($contract);
                $this->entityManager->persist(new ContractInvoice(
                    $contract,
                    $issued->ref,
                    $issued->total,
                    $contract->getCurrency(),
                    $issued->issuedAt,
                    $issuedOn->modify(Str\format('+%d days', $contract->getPaymentTerms()->days())),
                ));
                $this->invoiceProvider->list($contract, $issued);
                $this->contractSaveRepository->settle($contract->getId(), $this->clock->now());
                $this->enterpriseTrials->replaceBy($contract);
                $this->auditor->record(self::SET_UP, PlanChanger::SUBJECT, $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), self::changes($before, $contract));
            });
        } catch (Throwable $failure) {
            throw $this->undone($contract, $issued->ref, $failure);
        }

        // Saved with its invoice, the save has finished: a term that did not start now starts on the hourly run.
        try {
            if ($contract->getStartsOn() <= ContractCalendar::today($this->clock->now(), $organisation->getTimezone())) {
                $this->contractTerms->start($contract);
            }
        } catch (Throwable $failure) {
            $this->logger->error('A saved contract\'s term did not start, so the next contracts run starts it.', ['exception' => $failure, 'contract' => $contract->getId()->toRfc4122()]);

            return $contract;
        }

        $cancel = $this->contractCardCancelRepository->findOneBy(['contract' => $contract]);

        try {
            if (null !== $cancel) {
                $this->cardCancels->settle($cancel);
            }
        } catch (Throwable $failure) {
            $this->logger->error('The card subscription a contract\'s term took over from was not settled, so the next contracts run settles it.', ['exception' => $failure, 'contract' => $contract->getId()->toRfc4122()]);
        }

        return $contract;
    }

    /** Never cancelled: the same reference on a saved contract is that contract's invoice. */
    private function kept(string $invoiceRef): bool
    {
        return null !== $this->contractInvoiceRepository->findOneBy(['providerRef' => $invoiceRef]);
    }

    /** Cancels the invoice issued for a save that failed; a cancel that fails is thrown as it is, and the save left open for the hourly run (sc-121152). */
    private function undone(Contract $contract, string $invoiceRef, Throwable $failure): InvoiceCancelled
    {
        $this->logger->error('A contract save failed after the provider issued its invoice, so the invoice is being cancelled.', ['exception' => $failure, 'transaction' => $invoiceRef]);
        $this->invoiceProvider->cancel($invoiceRef);
        $this->settled($contract);

        return new InvoiceCancelled($invoiceRef, $failure);
    }

    /** A save that did not keep its contract and left nothing due in the provider; one not marked so is settled by the hourly run all the same. */
    private function settled(Contract $contract): void
    {
        try {
            $this->contractSaveRepository->settle($contract->getId(), $this->clock->now());
        } catch (Throwable $failure) {
            $this->logger->warning('A contract save that left nothing due was not marked settled, so the next contracts run settles it.', ['exception' => $failure, 'save' => $contract->getId()->toRfc4122()]);
        }
    }

    /** @return array<string, array{0: mixed, 1: mixed}> each value of the term, the one it replaces beside it, and the reason */
    private static function changes(?Contract $before, Contract $after): array
    {
        $values = static fn (?Contract $contract): array => null === $contract ? [] : [
            'startsOn' => $contract->getStartsOn()->format('Y-m-d'),
            'endsOn' => $contract->getEndsOn()->format('Y-m-d'),
            'price' => $contract->getPrice(),
            'currency' => $contract->getCurrency(),
            'catalogueVersion' => $contract->getCatalogueVersion()->getName(),
            'discountBasisPoints' => $contract->getDiscountBasisPoints(),
            'discountReason' => $contract->getDiscountReason(),
            'paymentTerms' => $contract->getPaymentTerms()->value,
            'purchaseOrder' => $contract->getPurchaseOrder(),
            'billingContacts' => $contract->getBillingContacts(),
        ];
        $old = $values($before);
        $changes = [];

        foreach ($values($after) as $field => $value) {
            $changes[$field] = [$old[$field] ?? null, $value];
        }

        $changes['reason'] = [null, $after->getReason()];

        return $changes;
    }
}
